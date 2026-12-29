#!/usr/bin/env node
/**
 * Answers one question: does turbo select any of these tasks between two
 * commits? Writes `affected=true` or `affected=false` to the step output.
 *
 * With `futureFlags.affectedUsingTaskInputs`, a task is selected only when a
 * changed file matches its `inputs` in that package's turbo.json, or when a
 * task it depends on is selected, so the inputs and the task graph are the one
 * place that says what a workflow depends on.
 *
 * Fails when turbo reports an error, such as a base commit the checkout does
 * not hold, rather than reading it as "not affected".
 *
 * Usage:
 *   node scripts/turbo-affected.mts --base <ref> --head <ref> [--package <name>] <task>...
 * Without `--package` a task counts in any package that has the script.
 */
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";

/**
 * The `turbo query` text asking which of the given tasks are affected between
 * two commits, in every package. `command` tells a real script from a task
 * turbo lists for a package without one.
 */
export function buildAffectedQuery({
  base,
  head,
  tasks,
}: {
  base: string;
  head: string;
  tasks: string[];
}): string {
  // JSON string and array literals are valid GraphQL ones.
  return `query { affectedTasks(base: ${JSON.stringify(base)}, head: ${JSON.stringify(head)}, tasks: ${JSON.stringify(tasks)}) { items { name fullName command package { name } } } }`;
}

/**
 * The affected task ids, such as `@scope/web#build`, that are one of the
 * given tasks, belong to the given package when there is one, and have a script
 * to run. Turbo also lists the tasks an affected one depends on, and a
 * requested name in packages without that script (`command` is `null` for
 * those), so neither counts. Throws when the output carries an error or no
 * task list.
 */
export function affectedTaskIds({
  queryOutput,
  tasks,
  packageName,
}: {
  queryOutput: string;
  tasks: string[];
  packageName: string | undefined;
}): string[] {
  const report = JSON.parse(queryOutput) as {
    data?: { affectedTasks?: { items?: unknown } } | null;
    errors?: { message?: string }[];
  };
  const items = report.data?.affectedTasks?.items;

  if (report.errors?.length) {
    throw new Error(
      `turbo query failed: ${report.errors.map((error) => error.message).join("; ")}`
    );
  }

  if (!Array.isArray(items)) {
    throw new Error("turbo query has no affected task list");
  }

  const affected = items as {
    name: string;
    fullName: string;
    command: string | null;
    package: { name: string };
  }[];

  return affected
    .filter((task) => task.command !== null)
    .filter((task) => tasks.includes(task.name))
    .filter(
      (task) => packageName === undefined || task.package.name === packageName
    )
    .map((task) => task.fullName);
}

/** One question a workflow asks: is any of these tasks affected, in this package? */
export type WorkflowQuestion = { packageName?: string; tasks: string[] };

/** This script's file name, which is how a workflow line is recognised. */
const SCRIPT_NAME = "turbo-affected.mts";

/** A word of a command line. A `${{ ... }}` expression stays whole, spaces included. */
const COMMAND_WORD = /(?:\$\{\{.*?\}\}|\S)+/g;

/** A word that ends the command: a redirect, a pipe, a list or a line continuation. */
const SHELL_OPERATOR = /^(\d*>.*|<.*|\|\|?|&&?|;|\\)$/;

/**
 * The questions a workflow file asks, read from each line that runs this
 * script. The workflows are the one place that lists them, so a test can check
 * every package and task they name against the real task graph, and a rename
 * fails there rather than skipping work in CI.
 *
 * A line is split on whitespace, which is enough for package and task names;
 * the `--base` and `--head` values are skipped, whatever they are quoted with.
 * A `${{ ... }}` expression counts as one word, spaces included, and reading
 * stops at the first shell operator, so a redirect or a second command is not
 * taken for a task.
 */
export function workflowQuestions(workflow: string): WorkflowQuestion[] {
  const questions: WorkflowQuestion[] = [];

  for (const line of workflow.split("\n")) {
    const at = line.indexOf(SCRIPT_NAME);

    if (at === -1 || line.trimStart().startsWith("#")) continue;

    const spoken =
      line.slice(at + SCRIPT_NAME.length).match(COMMAND_WORD) ?? [];
    const operatorAt = spoken.findIndex((word) => SHELL_OPERATOR.test(word));
    const words = (operatorAt === -1 ? spoken : spoken.slice(0, operatorAt))
      .map((word) => word.replace(/^["']|["']$/g, ""))
      .filter(Boolean);
    const tasks: string[] = [];
    let packageName: string | undefined;

    for (let index = 0; index < words.length; index += 1) {
      const word = words[index];

      if (word === "--base" || word === "--head") {
        index += 1;
      } else if (word === "--package") {
        index += 1;
        packageName = words[index];
      } else if (!word.startsWith("--")) {
        tasks.push(word);
      }
    }

    if (tasks.length === 0) continue;

    questions.push(
      packageName === undefined ? { tasks } : { packageName, tasks }
    );
  }

  return questions;
}

function main() {
  const { values, positionals: tasks } = parseArgs({
    options: {
      base: { type: "string" },
      head: { type: "string" },
      package: { type: "string" },
    },
    allowPositionals: true,
  });

  if (!values.base || !values.head || tasks.length === 0) {
    throw new Error(
      "Usage: node scripts/turbo-affected.mts --base <ref> --head <ref> [--package <name>] <task>..."
    );
  }

  const query = buildAffectedQuery({
    base: values.base,
    head: values.head,
    tasks,
  });

  // Turbo prints its JSON on stdout for a failed query too, so the output is
  // read whatever the exit status and `affectedTaskIds` reports the error.
  const result = spawnSync("pnpm", ["exec", "turbo", "query", query], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });

  if (result.error) throw result.error;

  if (result.stdout.trim() === "") {
    throw new Error(
      `turbo exited with ${result.status ?? result.signal} and printed no report`
    );
  }

  const affected = affectedTaskIds({
    queryOutput: result.stdout,
    tasks,
    packageName: values.package,
  });
  const output = `affected=${affected.length > 0}\n`;
  const outputPath = process.env.GITHUB_OUTPUT;

  console.log(
    `turbo selected ${affected.length} task(s) between ${values.base} and ${values.head}: ${affected.join(", ") || "none"}`
  );

  if (outputPath) appendFileSync(outputPath, output);

  console.log(output.trim());
}

if (import.meta.main) main();
