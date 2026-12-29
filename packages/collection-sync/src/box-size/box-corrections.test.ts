import { readFile } from "node:fs/promises";
import path from "node:path";
import { hasBoxEstimateRun } from "@meeplewall/db/repositories/box-estimate-runs";
import { getGame, upsertGame } from "@meeplewall/db/repositories/games";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import { listQueuedJobs } from "@meeplewall/jobs/queue";
import { defineTask, runJobsOnce } from "@meeplewall/jobs/runner";
import { describe, expect, it } from "vitest";
import { toGameInput } from "../games/game-input.ts";
import {
  bggThing,
  RecordingLogger,
  RecordingRevalidate,
} from "../testing/bgg-fakes.ts";
import { BOX_ESTIMATE_VERSION, estimateBoxSize } from "./box-estimate.ts";
import {
  RECOMPUTE_BOX_SIZES_JOB,
  runBoxSizeRecompute,
} from "./recompute-box-sizes.ts";

// Runs the SQL blocks of docs/ops/box-corrections.md as an operator would in psql, so the runbook
// cannot drift from the schema or from the guard that keeps a hand edit.

const serverUrl = await resolveTestServerUrl();

const RUNBOOK = path.join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "..",
  "docs",
  "ops",
  "box-corrections.md"
);

/** The runbook's SQL blocks, in order. */
async function runbookBlocks(): Promise<string[]> {
  const runbook = await readFile(RUNBOOK, "utf8");

  return [...runbook.matchAll(/```sql\n([\s\S]*?)```/g)].map((match) => {
    const block = match[1];
    if (block === undefined) {
      throw new Error("An empty sql block");
    }
    return block;
  });
}

const SET_LINE = /^\\set (\w+) (.*)$/;

/**
 * One block as psql runs it: each `\set` read, with `overrides` replacing its value, then
 * `:'name'` filled in as a quoted literal and `:name` as the raw value.
 */
async function blockSql({
  index,
  overrides = {},
}: {
  index: number;
  overrides?: Record<string, string>;
}): Promise<string> {
  const block = (await runbookBlocks())[index];
  if (block === undefined) {
    throw new Error(`docs/ops/box-corrections.md has no sql block ${index}`);
  }
  const variables = new Map<string, string>();
  const statements: string[] = [];
  for (const line of block.split("\n")) {
    const set = SET_LINE.exec(line);
    if (set === null) {
      statements.push(line);
      continue;
    }
    const [, name = "", raw = ""] = set;
    variables.set(name, raw.replace(/^'(.*)'$/, "$1"));
  }
  for (const [name, value] of Object.entries(overrides)) {
    variables.set(name, value);
  }

  let text = statements.join("\n");
  for (const [name, value] of variables) {
    text = text
      .replaceAll(`:'${name}'`, `'${value.replaceAll("'", "''")}'`)
      .replace(new RegExp(`(?<!:):${name}\\b`, "g"), value);
  }

  return text;
}

const SET_SHAPE = 0;
const SET_SIZE = 1;
const HAND_BACK = 2;

const TIN = bggThing({
  bggId: 63_268,
  name: "Dobble",
  families: [{ id: 900_001, name: "Containers: Tins" }],
});

describe.skipIf(serverUrl === undefined)("the box corrections runbook", () => {
  const database = useTestDatabase(serverUrl);

  async function storeTin() {
    await upsertGame(database(), { game: toGameInput({ thing: TIN }) });
  }

  it("sets a shape and its params by hand, and a resync keeps them", async () => {
    await storeTin();

    await database().$client.query(await blockSql({ index: SET_SHAPE }));
    await upsertGame(database(), { game: toGameInput({ thing: TIN }) });

    expect(await getGame(database(), { bggId: TIN.bggId })).toMatchObject({
      packageShape: "round-tin",
      packageShapeParams: { diameter: 130, height: 45 },
      packageShapeSource: "manual",
    });
  });

  it.each([
    ["tube", '{"diameter": 90, "height": 150}'],
    ["rect-tin", '{"cornerRadius": 0.155}'],
    [
      "box",
      '{"hangTab": {"url": "/textures/tab.webp", "heightFraction": 0.2}}',
    ],
    [
      "pouch",
      '{"cutout": "/textures/cutout.webp", "outline": {"aspect": 1.8, "points": [[0.1, 0.0], [0.9, 0.0], [1.0, 1.0], [0.0, 1.0]]}}',
    ],
  ])("stores the %s params the table shows as valid", async (shape, params) => {
    await storeTin();

    await database().$client.query(
      await blockSql({ index: SET_SHAPE, overrides: { shape, params } })
    );

    expect(await getGame(database(), { bggId: TIN.bggId })).toMatchObject({
      packageShape: shape,
      packageShapeParams: JSON.parse(params),
    });
  });

  it("stores no params when they are left empty", async () => {
    await storeTin();

    await database().$client.query(
      await blockSql({
        index: SET_SHAPE,
        overrides: { shape: "foil-bag", params: "" },
      })
    );

    const result = await database().$client.query(
      "select package_shape_params is null as empty from bgg_games where id = $1",
      [TIN.bggId]
    );
    expect(result.rows[0]).toEqual({ empty: true });
  });

  it("refuses a misspelt shape", async () => {
    await storeTin();

    await expect(
      database().$client.query(
        await blockSql({ index: SET_SHAPE, overrides: { shape: "roundtin" } })
      )
    ).rejects.toThrow(/bgg_games_package_shape_check/);
  });

  it("sets a size by hand, and neither a resync nor the recompute changes it", async () => {
    await storeTin();

    await database().$client.query(await blockSql({ index: SET_SIZE }));
    await upsertGame(database(), { game: toGameInput({ thing: TIN }) });
    await runBoxSizeRecompute(database(), {
      revalidate: new RecordingRevalidate().revalidate,
      logger: new RecordingLogger(),
    });

    expect(await getGame(database(), { bggId: TIN.bggId })).toMatchObject({
      boxWidthMm: 130,
      boxHeightMm: 130,
      boxDepthMm: 50,
      boxSizeSource: "manual",
    });
  });

  it("hands both back to BGG: the queued recompute estimates the size and re-renders the page, and the next fetch rewrites the shape", async () => {
    await storeTin();
    await database().$client.query(await blockSql({ index: SET_SHAPE }));
    await database().$client.query(await blockSql({ index: SET_SIZE }));

    await database().$client.query(await blockSql({ index: HAND_BACK }));
    const stale = await getGame(database(), { bggId: TIN.bggId });
    expect(
      await listQueuedJobs(database(), { task: RECOMPUTE_BOX_SIZES_JOB.name })
    ).toEqual([
      {
        key: RECOMPUTE_BOX_SIZES_JOB.name,
        priority: expect.any(Number),
        running: false,
      },
    ]);
    const web = new RecordingRevalidate();
    await runJobsOnce({
      pgPool: database().$client,
      tasks: [
        defineTask(RECOMPUTE_BOX_SIZES_JOB, () =>
          runBoxSizeRecompute(database(), {
            revalidate: web.revalidate,
            logger: new RecordingLogger(),
          }).then(() => undefined)
        ),
      ],
    });

    expect(stale?.updatedAt.getTime()).toBeLessThan(
      Date.now() - 30 * 24 * 60 * 60 * 1000
    );
    expect(web.bggGameIds).toEqual([TIN.bggId]);
    const input = toGameInput({ thing: TIN });
    const estimate = estimateBoxSize({
      categories: input.categories ?? [],
      weight: input.weight ?? null,
    });
    expect(await getGame(database(), { bggId: TIN.bggId })).toMatchObject({
      boxWidthMm: estimate.widthMm,
      boxHeightMm: estimate.heightMm,
      boxDepthMm: estimate.depthMm,
      boxSizeSource: "estimated",
    });

    await upsertGame(database(), { game: toGameInput({ thing: TIN }) });

    expect(await getGame(database(), { bggId: TIN.bggId })).toMatchObject({
      packageShape: "rect-tin",
      packageShapeParams: null,
      packageShapeSource: "bgg",
      boxSizeSource: "estimated",
    });
  });
  it("hands a size back after the estimate table's version is recorded, and the queued recompute still estimates it and re-renders the page", async () => {
    await storeTin();
    await database().$client.query(await blockSql({ index: SET_SIZE }));
    await runBoxSizeRecompute(database(), {
      revalidate: new RecordingRevalidate().revalidate,
      logger: new RecordingLogger(),
    });
    expect(
      await hasBoxEstimateRun(database(), { version: BOX_ESTIMATE_VERSION })
    ).toBe(true);

    await database().$client.query(await blockSql({ index: HAND_BACK }));
    const web = new RecordingRevalidate();
    await runJobsOnce({
      pgPool: database().$client,
      tasks: [
        defineTask(RECOMPUTE_BOX_SIZES_JOB, () =>
          runBoxSizeRecompute(database(), {
            revalidate: web.revalidate,
            logger: new RecordingLogger(),
          }).then(() => undefined)
        ),
      ],
    });

    expect(web.bggGameIds).toEqual([TIN.bggId]);
    const input = toGameInput({ thing: TIN });
    const estimate = estimateBoxSize({
      categories: input.categories ?? [],
      weight: input.weight ?? null,
    });
    expect(await getGame(database(), { bggId: TIN.bggId })).toMatchObject({
      boxWidthMm: estimate.widthMm,
      boxHeightMm: estimate.heightMm,
      boxDepthMm: estimate.depthMm,
      boxSizeSource: "estimated",
    });
  });
});
