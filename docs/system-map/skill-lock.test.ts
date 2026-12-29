import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { expect, it } from "vitest";
import { z } from "zod";

const AGENTS = join(import.meta.dirname, "../../.agents");

const lockSchema = z.object({
  skills: z.object({
    yagram: z.object({ sha256: z.string(), sourceRef: z.string() }),
  }),
});

const manifestSchema = z.object({ version: z.string() });

it("locks the map's skill to the installed package's version and text", () => {
  const lock = lockSchema.parse(
    JSON.parse(readFileSync(join(AGENTS, "skill-lock.json"), "utf8"))
  );
  const { version } = manifestSchema.parse(
    createRequire(import.meta.url)("yagram/package.json")
  );
  const skill = readFileSync(join(AGENTS, "skills/yagram/SKILL.md"));

  const { yagram } = lock.skills;
  expect(yagram).toEqual({
    sourceRef: `v${version}`,
    sha256: createHash("sha256").update(skill).digest("hex"),
  });
});
