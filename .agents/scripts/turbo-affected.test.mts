import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { WorkflowQuestion } from "./turbo-affected.mts";
import {
  affectedTaskIds,
  buildAffectedQuery,
  workflowQuestions,
} from "./turbo-affected.mts";

/**
 * The workflow templates the agents tree ships, which the parser must read as
 * written: at the root of the skills repo, under `.agents/` once installed.
 */
const TEMPLATE_WORKFLOWS = [
  "templates/github/workflows",
  ".agents/templates/github/workflows",
].find((directory) => existsSync(directory));

/**
 * Every question the project's own workflows ask the detector, read from
 * `.github/workflows`. Empty where there are none, as on a repo that only ships
 * the templates.
 */
function projectQuestions(): WorkflowQuestion[] {
  const directory = ".github/workflows";

  if (!existsSync(directory) || !existsSync("turbo.json")) return [];

  return readdirSync(directory)
    .filter((name) => /\.ya?ml$/.test(name))
    .flatMap((name) =>
      workflowQuestions(readFileSync(join(directory, name), "utf8"))
    );
}

type ReportedTask = {
  name: string;
  packageName: string;
  command: string | null;
};

/** A `turbo query` report listing the given affected tasks. */
const report = (tasks: ReportedTask[]) =>
  JSON.stringify({
    data: {
      affectedTasks: {
        items: tasks.map((task) => ({
          name: task.name,
          fullName: `${task.packageName}#${task.name}`,
          command: task.command,
          package: { name: task.packageName },
        })),
      },
    },
  });

describe("buildAffectedQuery", () => {
  it("asks for the tasks between the two commits", () => {
    expect(
      buildAffectedQuery({
        base: "HEAD^1",
        head: "HEAD",
        tasks: ["lint", "test"],
      })
    ).toBe(
      'query { affectedTasks(base: "HEAD^1", head: "HEAD", tasks: ["lint","test"]) { items { name fullName command package { name } } } }'
    );
  });

  it("escapes a ref so it cannot end the string", () => {
    expect(
      buildAffectedQuery({ base: 'a"b', head: "HEAD", tasks: ["lint"] })
    ).toContain('base: "a\\"b"');
  });
});

describe("affectedTaskIds", () => {
  const queryOutput = report([
    { name: "lint", packageName: "@scope/ui", command: "biome lint ." },
    { name: "build", packageName: "@scope/web", command: "next build" },
    { name: "build", packageName: "@scope/docs", command: "next build" },
    { name: "test", packageName: "@scope/dev", command: null },
    { name: "transit", packageName: "@scope/ui", command: null },
  ]);

  it("matches a task in any package without a package name", () => {
    expect(
      affectedTaskIds({ queryOutput, tasks: ["build"], packageName: undefined })
    ).toEqual(["@scope/web#build", "@scope/docs#build"]);
  });

  it("matches only the named package with one", () => {
    expect(
      affectedTaskIds({
        queryOutput,
        tasks: ["build"],
        packageName: "@scope/web",
      })
    ).toEqual(["@scope/web#build"]);
  });

  it("skips a task the package has no script for and a dependency nobody asked for", () => {
    expect(
      affectedTaskIds({
        queryOutput,
        tasks: ["test", "transit"],
        packageName: undefined,
      })
    ).toEqual([]);
  });

  it("returns none for an empty selection", () => {
    expect(
      affectedTaskIds({
        queryOutput: report([]),
        tasks: ["build"],
        packageName: undefined,
      })
    ).toEqual([]);
  });

  it("throws on a turbo error instead of reading it as not affected", () => {
    const failed = JSON.stringify({
      data: null,
      errors: [{ message: "Unable to query SCM" }],
    });

    expect(() =>
      affectedTaskIds({
        queryOutput: failed,
        tasks: ["build"],
        packageName: undefined,
      })
    ).toThrow("turbo query failed: Unable to query SCM");
  });

  it("throws on output without a task list instead of reading it as not affected", () => {
    expect(() =>
      affectedTaskIds({
        queryOutput: JSON.stringify({ data: { packages: [] } }),
        tasks: ["build"],
        packageName: undefined,
      })
    ).toThrow("turbo query has no affected task list");
  });
});

describe("workflowQuestions", () => {
  it("reads the package and the tasks off each line that runs the script", () => {
    const workflow = [
      "      - name: Is the app build affected?",
      "        run: node scripts/turbo-affected.mts --base HEAD^1 --head HEAD --package @scope/web build",
      "      - name: Is any package's check affected?",
      "        run: node scripts/turbo-affected.mts --base HEAD^1 --head HEAD lint typecheck test",
    ].join("\n");

    expect(workflowQuestions(workflow)).toEqual([
      { packageName: "@scope/web", tasks: ["build"] },
      { tasks: ["lint", "typecheck", "test"] },
    ]);
  });

  it("skips quoted refs and unquotes a quoted package", () => {
    const workflow =
      '        run: node scripts/turbo-affected.mts --base "$BASE" --head "$GITHUB_SHA" --package "@scope/web" build';

    expect(workflowQuestions(workflow)).toEqual([
      { packageName: "@scope/web", tasks: ["build"] },
    ]);
  });

  it("reads an expression as one ref and stops at a shell operator", () => {
    const workflow = [
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a GitHub Actions expression, quoted on purpose.
      "        run: node scripts/turbo-affected.mts --base ${{ github.event.before }} --head ${{ github.sha }} --package @scope/web build >> detect.log 2>&1",
      "        run: node scripts/turbo-affected.mts --base HEAD^1 --head HEAD lint test || echo failed",
    ].join("\n");

    expect(workflowQuestions(workflow)).toEqual([
      { packageName: "@scope/web", tasks: ["build"] },
      { tasks: ["lint", "test"] },
    ]);
  });

  it("ignores a comment and a mention that asks nothing", () => {
    const workflow = [
      "# node scripts/turbo-affected.mts --base a --head b lint",
      '    "scripts/turbo-affected.mts"',
    ].join("\n");

    expect(workflowQuestions(workflow)).toEqual([]);
  });

  it.skipIf(TEMPLATE_WORKFLOWS === undefined)(
    "reads the questions the workflow templates ask",
    () => {
      const questions = ["ci.yml"].flatMap((name) =>
        workflowQuestions(
          readFileSync(join(TEMPLATE_WORKFLOWS ?? "", name), "utf8")
        )
      );

      expect(questions).toEqual([
        { packageName: "@scope/web", tasks: ["build"] },
        { tasks: ["lint", "typecheck", "test"] },
      ]);
    }
  );
});

// Asks the real turbo for every package's tasks, so renaming a task or a
// package a workflow names fails here rather than skipping work in CI. Skipped
// where the repo has no workflows that ask or no turbo.json.
const questions = projectQuestions();

describe.skipIf(questions.length === 0)(
  "the questions the workflows ask",
  () => {
    /** Every script turbo knows, read once: the query needs the whole graph. */
    function readScripts(): { packageName: string; task: string }[] {
      const result = spawnSync(
        "pnpm",
        [
          "exec",
          "turbo",
          "query",
          "query { packages { items { name tasks { items { name command } } } } }",
        ],
        { encoding: "utf8" }
      );
      const packages = (
        JSON.parse(result.stdout) as {
          data: {
            packages: {
              items: {
                name: string;
                tasks: { items: { name: string; command: string | null }[] };
              }[];
            };
          };
        }
      ).data.packages.items;

      return packages.flatMap((workspacePackage) =>
        workspacePackage.tasks.items
          .filter((task) => task.command !== null)
          .map((task) => ({
            packageName: workspacePackage.name,
            task: task.name,
          }))
      );
    }

    const scripts = questions.length === 0 ? [] : readScripts();

    it.each(questions)(
      "$tasks is a script in $packageName",
      ({ packageName, tasks }) => {
        for (const task of tasks) {
          const owners = scripts
            .filter((script) => script.task === task)
            .map((script) => script.packageName);

          if (packageName === undefined) expect(owners, task).not.toEqual([]);
          else expect(owners, task).toContain(packageName);
        }
      }
    );

    // The working tree decides what is affected here, so this checks only that
    // turbo accepts the query and answers with scripts it knows.
    it.each(questions)(
      "the real query for $tasks succeeds",
      ({ packageName, tasks }) => {
        const query = buildAffectedQuery({ base: "HEAD", head: "HEAD", tasks });
        const affected = spawnSync("pnpm", ["exec", "turbo", "query", query], {
          encoding: "utf8",
        });
        const selected = affectedTaskIds({
          queryOutput: affected.stdout,
          tasks,
          packageName,
        });
        const known = scripts.map(
          (script) => `${script.packageName}#${script.task}`
        );

        expect(known).toEqual(expect.arrayContaining(selected));
      },
      60_000
    );
  }
);
