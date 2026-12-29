#!/usr/bin/env node
/**
 * Installs Emil Kowalski's paid skills (aiforui.dev) into this checkout, for
 * the person who bought them. Without them the free rules in the `ui-emil`
 * skill apply, and that skill switches to the paid set as soon as it is here.
 *
 * The skills land in `<agents dir>/skills/emil-*`, which git ignores: they are
 * licensed to a person, so they are never committed, and each member of a team
 * runs this with a token of their own. The token is asked for in the terminal
 * without being shown, and is never written to a file or printed. The answer may
 * also be the whole install command the publisher gives, and the token is read
 * out of it. That command is never run: the pinned installer below is.
 * The publisher's installer accepts it only as a command argument, so other
 * programs on the machine can see it in the process list while the download
 * runs.
 *
 * The installer runs in a throwaway directory with a throwaway home, and only
 * the skill directories are copied out. It therefore cannot touch the
 * project's other files, the user's own skills, or another agent's folder, and
 * a failed download leaves an existing install as it was.
 *
 * Usage:
 *   node .agents/scripts/emil-skills.mts            install, asking for the token
 *   node .agents/scripts/emil-skills.mts --status   which set this checkout uses
 *   node .agents/scripts/emil-skills.mts --update   fetch the current versions
 *   node .agents/scripts/emil-skills.mts --remove   go back to the free rules
 *   node .agents/scripts/emil-skills.mts --from <checkout>
 *       copy them from the same person's other checkout, with no token
 *   --root <dir> names the project.
 */
import { spawn } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { parseArgs } from "node:util";
import {
  findFiles,
  isPaidSkill,
  isRecord,
  loadProject,
  resolveLayout,
} from "./agents-layout.mts";

/** Pinned, because it is handed a token. Read a new version before raising it. */
const INSTALLER = "@aiforui/install@0.1.8";

/** The router skill. Its presence is what `ui-emil` checks for. */
export const MARKER_SKILL = "emil-ask-emil";

const IGNORE_RULE = "emil-*";

/** Where a new set is copied before it takes the place of the old one. */
const STAGING_DIRECTORY = ".emil-staging";

/** Covered by this tree's `writing-style`. */
const DUPLICATE_SKILLS = ["emil-unslop-writing"];

/** Of use only in a React Native project. */
const NATIVE_SKILLS = ["emil-animate-expo"];

/** The paid skills in a skills directory, linked ones included, sorted. */
export function listPaidSkills(skillsDir: string): string[] {
  if (!existsSync(skillsDir)) return [];

  return readdirSync(skillsDir)
    .filter(
      (name) =>
        isPaidSkill(name) &&
        (statSync(join(skillsDir, name), {
          throwIfNoEntry: false,
        })?.isDirectory() ??
          false)
    )
    .sort();
}

/** The downloaded skills this project keeps. */
export function selectSkills({
  available,
  usesNative,
}: {
  available: string[];
  usesNative: boolean;
}): string[] {
  return available.filter((name) => {
    if (DUPLICATE_SKILLS.includes(name)) return false;

    return usesNative || !NATIVE_SKILLS.includes(name);
  });
}

/** Whether a parsed `package.json` depends on React Native or Expo. */
export function dependsOnNative(manifest: unknown): boolean {
  if (!isRecord(manifest)) return false;

  return [manifest.dependencies, manifest.devDependencies].some(
    (group) => isRecord(group) && ("react-native" in group || "expo" in group)
  );
}

/**
 * The token in what was typed at the prompt: a bare token, or the publisher's
 * install command (`npx @aiforui/install@latest --token=...`). Empty when
 * nothing was typed, and null when the text holds no token.
 */
export function parseToken(answer: string): string | null {
  const text = answer.trim();
  const flag = /(?:^|\s)--token(?:=|\s+)(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(
    text
  );

  if (flag !== null) return flag[1] || flag[2] || flag[3] || null;

  // A command cut short must not be sent as if it were a token.
  return /\s|^--|@aiforui\//.test(text) ? null : text;
}

/** Text with every appearance of the token replaced, encoded forms included. */
export function redact({
  text,
  token,
}: {
  text: string;
  token: string;
}): string {
  return text
    .replaceAll(token, "[token]")
    .replaceAll(encodeURIComponent(token), "[token]");
}

/** Makes sure git ignores the paid skills, for a tree copied without the rule. */
export function ensureIgnoreRule(skillsDir: string): void {
  const file = join(skillsDir, ".gitignore");
  const current = existsSync(file) ? readFileSync(file, "utf8") : "";

  if (current.split("\n").some((line) => line.trim() === IGNORE_RULE)) return;

  const separator = current === "" || current.endsWith("\n") ? "" : "\n";
  appendFileSync(file, `${separator}${IGNORE_RULE}\n`);
}

/** Deletes the paid skills from a skills directory and returns their names. */
export function removePaidSkills(skillsDir: string): string[] {
  const names = listPaidSkills(skillsDir);

  for (const name of names) {
    rmSync(join(skillsDir, name), { recursive: true, force: true });
  }

  return names;
}

/**
 * Replaces the paid skills in `target` with the named ones from `source`. The
 * new set is copied in full beside the old one first, so a failed copy changes
 * nothing. The marker skill moves last: an interrupted run then reads as the
 * free set, not as a complete paid one.
 */
export function replacePaidSkills({
  source,
  target,
  names,
}: {
  source: string;
  target: string;
  names: string[];
}): void {
  if (realpathSync(source) === realpathSync(target)) return;

  const staging = join(target, STAGING_DIRECTORY);

  ensureIgnoreRule(target);
  rmSync(staging, { recursive: true, force: true });

  try {
    for (const name of names) {
      cpSync(realpathSync(join(source, name)), join(staging, name), {
        recursive: true,
        verbatimSymlinks: true,
      });
    }

    removePaidSkills(target);

    const markerLast = [
      ...names.filter((name) => name !== MARKER_SKILL),
      ...names.filter((name) => name === MARKER_SKILL),
    ];

    for (const name of markerLast) {
      renameSync(join(staging, name), join(target, name));
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

function usesNative({
  repoRoot,
  ignoreDirs,
}: {
  repoRoot: string;
  ignoreDirs: string[];
}): boolean {
  return findFiles({
    root: repoRoot,
    ignoreDirs,
    matches: (name) => name === "package.json",
  }).some((file) => {
    try {
      return dependsOnNative(JSON.parse(readFileSync(file, "utf8")));
    } catch {
      return false;
    }
  });
}

/** Asks for the token without echoing it. Returns the answer as typed, empty when the user skips. */
function askToken(): Promise<string> {
  const muted = new Writable({
    write(_chunk, _encoding, done) {
      done();
    },
  });
  const prompt = createInterface({
    input: process.stdin,
    output: muted,
    terminal: true,
  });

  process.stdout.write(
    "Emil's paid skills are licensed per person, so use your own token, not a teammate's.\nPaste the token, or the whole install command (npx @aiforui/install@latest --token=...): the token is read out of it.\nToken or command (hidden, Enter to keep the free rules): "
  );

  return new Promise((done) => {
    // Ctrl+C and Ctrl+D close the prompt with no answer, which is a skip.
    prompt.once("close", () => {
      process.stdout.write("\n");
      done("");
    });
    prompt.question("", (answer) => {
      done(answer.trim());
      prompt.close();
    });
  });
}

/**
 * Runs the publisher's installer in `stage`. It runs beside this process and
 * not in place of it, so Ctrl+C is handled here and the stage is removed.
 */
async function download({
  stage,
  token,
}: {
  stage: string;
  token: string;
}): Promise<{ skillsDir: string; output: string; isComplete: boolean }> {
  const home = join(stage, "home");
  const project = join(stage, "project");

  // The installer writes for each agent whose folder it finds in the home.
  mkdirSync(join(home, ".claude"), { recursive: true });
  mkdirSync(join(project, ".claude"), { recursive: true });

  const child = spawn(
    "npx",
    ["-y", INSTALLER, `--token=${token}`, "-y", "--project"],
    {
      cwd: project,
      env: {
        ...process.env,
        HOME: home,
        USERPROFILE: home,
        // npm logs the command line, token included, unless told to keep none.
        npm_config_logs_max: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  const stop = () => {
    child.kill();
  };
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  const chunks: string[] = [];

  child.stdout.on("data", (chunk) => chunks.push(String(chunk)));
  child.stderr.on("data", (chunk) => chunks.push(String(chunk)));

  for (const signal of signals) process.on(signal, stop);

  const status = await new Promise<number | null>((done) => {
    child.once("error", (error) => {
      chunks.push(error.message);
      done(null);
    });
    child.once("close", done);
  });

  for (const signal of signals) process.off(signal, stop);

  return {
    skillsDir: join(project, ".claude", "skills"),
    output: redact({ text: chunks.join(""), token }).trim(),
    isComplete: status === 0,
  };
}

function fail(message: string): void {
  console.error(message);
  process.exitCode = 1;
}

function printStatus(skillsDir: string): void {
  const names = listPaidSkills(skillsDir);

  if (names.includes(MARKER_SKILL)) {
    console.log(`paid: ${names.length} of Emil's skills are installed here.`);
    return;
  }

  console.log("free: the rules in the ui-emil skill apply.");
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      status: { type: "boolean" },
      update: { type: "boolean" },
      remove: { type: "boolean" },
      from: { type: "string" },
      root: { type: "string" },
    },
  });
  const { layout, config } = loadProject({
    root: values.root,
    scriptUrl: import.meta.url,
  });
  const skillsDir = join(layout.agentsDir, "skills");

  if (values.status) {
    printStatus(skillsDir);
    return;
  }

  if (values.remove) {
    console.log(`Removed ${removePaidSkills(skillsDir).length} paid skills.`);
    printStatus(skillsDir);
    return;
  }

  if (layout.mode === "standalone") {
    fail(
      "This is the skills repository itself. Run this from a project that carries the tree at .agents/."
    );
    return;
  }

  if (values.from !== undefined) {
    const other = resolveLayout(resolve(values.from));

    if (other === null) {
      fail(`${values.from} holds no agents tree.`);
      return;
    }

    const source = join(other.agentsDir, "skills");
    const names = listPaidSkills(source);

    // A source without the marker holds an interrupted install, or none.
    if (names.includes(MARKER_SKILL)) {
      replacePaidSkills({ source, target: skillsDir, names });
    }

    printStatus(skillsDir);
    return;
  }

  if (listPaidSkills(skillsDir).includes(MARKER_SKILL) && !values.update) {
    printStatus(skillsDir);
    console.log("Pass --update to fetch the current versions.");
    return;
  }

  if (!process.stdin.isTTY) {
    fail(
      "The token is asked for in a terminal. Run this command there yourself."
    );
    return;
  }

  const answer = await askToken();
  const token = parseToken(answer);

  if (token === null) {
    fail(
      "No token found in what you pasted, and nothing was changed. Paste the token alone, or the whole command with --token=<your token>."
    );
    return;
  }

  if (token === "") {
    console.log("Nothing installed.");
    printStatus(skillsDir);
    return;
  }

  if (token !== answer) console.log("Found the token in the pasted command.");
  console.log("Downloading...");
  const stage = mkdtempSync(join(tmpdir(), "emil-skills-"));

  try {
    const {
      skillsDir: source,
      output,
      isComplete,
    } = await download({ stage, token });
    const available = listPaidSkills(source);

    if (!isComplete || !available.includes(MARKER_SKILL)) {
      fail(`The download failed, and nothing was changed.\n${output}`);
      return;
    }

    const names = selectSkills({
      available,
      usesNative: usesNative({
        repoRoot: layout.repoRoot,
        ignoreDirs: config.ignoreDirs,
      }),
    });

    replacePaidSkills({ source, target: skillsDir, names });
    printStatus(skillsDir);
    console.log("Start a new session so the agent sees them.");
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
