import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Client code must not import the server's env module or the server logger, which reads it: the
// bundler would ship `env.ts` to every browser, its variable names and server-only checks with it.
// Client code reads `env.client.ts` and logs through `logger.client.ts`. This walks the imports
// from every `"use client"` file, through `@/` and relative paths, and fails on a path that
// reaches either module. A type-only import is left out, since the compiler erases it.

const SOURCE_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** The modules no client file may reach, relative to `src`. */
const SERVER_ONLY_MODULES: ReadonlySet<string> = new Set([
  "lib/config/env.ts",
  "lib/errors/logger.ts",
]);

/** The browser's instrumentation file, relative to `src`, which Next loads before the page hydrates. */
const BROWSER_INSTRUMENTATION = "instrumentation-client.ts";

const RESOLVED_EXTENSIONS = [".ts", ".tsx", "/index.ts", "/index.tsx"];

// `import x from "y"`, `export { x } from "y"`, `import "y"`; the second group marks `import type`.
const STATIC_IMPORT =
  /\b(?:import|export)\s+(type\s+)?(?:[\w*{}\s,$]*?\bfrom\s+)?["']([^"']+)["']/g;
const DYNAMIC_IMPORT = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
// The directive is the file's first statement, after any comments.
const USE_CLIENT =
  /^(?:\s*\/\/[^\n]*\n|\s*\/\*[\s\S]*?\*\/)*\s*["']use client["']/;

/** Every specifier a source imports at runtime: type-only imports left out. */
function runtimeSpecifiersOf(source: string): string[] {
  const statics = [...source.matchAll(STATIC_IMPORT)].flatMap((match) =>
    match[1] === undefined && match[2] !== undefined ? [match[2]] : []
  );
  const dynamics = [...source.matchAll(DYNAMIC_IMPORT)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]]
  );

  return [...statics, ...dynamics];
}

/**
 * The import chains from `entries` that reach a module in `forbidden`, one per forbidden module
 * reached, each listing the files from its entry to the module. `importsOf` gives a file's
 * resolved runtime imports.
 */
function forbiddenChains({
  entries,
  forbidden,
  importsOf,
}: {
  entries: readonly string[];
  forbidden: ReadonlySet<string>;
  importsOf: (file: string) => readonly string[];
}): string[][] {
  const parentOf = new Map<string, string | null>();
  const queue: string[] = [];
  for (const entry of entries) {
    if (!parentOf.has(entry)) {
      parentOf.set(entry, null);
      queue.push(entry);
    }
  }

  const reached: string[] = [];
  for (let index = 0; index < queue.length; index += 1) {
    const file = queue[index];
    if (file === undefined) {
      continue;
    }
    if (forbidden.has(file)) {
      reached.push(file);
      continue;
    }
    for (const imported of importsOf(file)) {
      if (!parentOf.has(imported)) {
        parentOf.set(imported, file);
        queue.push(imported);
      }
    }
  }

  return reached.map((file) => chainTo({ file, parentOf }));
}

function chainTo({
  file,
  parentOf,
}: {
  file: string;
  parentOf: ReadonlyMap<string, string | null>;
}): string[] {
  const chain = [file];
  let parent = parentOf.get(file) ?? null;
  while (parent !== null) {
    chain.unshift(parent);
    parent = parentOf.get(parent) ?? null;
  }

  return chain;
}

function isFile(candidate: string): boolean {
  return existsSync(candidate) && statSync(candidate).isFile();
}

/** `specifier` as a path relative to `src`, or null for a package or an asset. */
function resolveInSource({
  specifier,
  from,
}: {
  specifier: string;
  from: string;
}): string | null {
  let base: string | null = null;
  if (specifier.startsWith("@/")) {
    base = path.join(SOURCE_ROOT, specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = path.join(SOURCE_ROOT, path.dirname(from), specifier);
  }
  if (base === null) {
    return null;
  }

  const candidates = [
    base,
    ...RESOLVED_EXTENSIONS.map((ending) => base + ending),
  ];
  const found = candidates.find(
    (candidate) => /\.tsx?$/.test(candidate) && isFile(candidate)
  );

  return found === undefined ? null : path.relative(SOURCE_ROOT, found);
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(full);
    }
    if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) {
      return [];
    }

    return [path.relative(SOURCE_ROOT, full)];
  });
}

function readSource(file: string): string {
  return readFileSync(path.join(SOURCE_ROOT, file), "utf8");
}

describe("runtimeSpecifiersOf", () => {
  it("finds static, re-exported, side-effect and dynamic imports, and leaves type-only ones out", () => {
    const source = [
      'import { a, type B } from "@/lib/a";',
      'import type { C } from "@/lib/c";',
      "import {",
      "  d,",
      "  e as f,",
      '} from "./d";',
      'export { g } from "../g";',
      'export type { H } from "./h";',
      'import "./side-effect.css";',
      'const module = await import("@/lib/lazy");',
    ].join("\n");

    expect(runtimeSpecifiersOf(source)).toEqual([
      "@/lib/a",
      "./d",
      "../g",
      "./side-effect.css",
      "@/lib/lazy",
    ]);
  });
});

describe("forbiddenChains", () => {
  const graph: Record<string, string[]> = {
    "components/A.component.tsx": ["components/A.hooks.ts"],
    "components/A.hooks.ts": [
      "lib/display/format.ts",
      "lib/errors/logger.client.ts",
    ],
    "lib/display/format.ts": [],
    "lib/errors/logger.client.ts": [],
    "lib/errors/logger.ts": ["lib/config/env.ts"],
    "lib/config/env.ts": [],
  };
  function importsOf(file: string): string[] {
    return graph[file] ?? [];
  }

  it("finds nothing when no client path reaches a server module", () => {
    expect(
      forbiddenChains({
        entries: ["components/A.component.tsx"],
        forbidden: SERVER_ONLY_MODULES,
        importsOf,
      })
    ).toEqual([]);
  });

  it("names the chain to an import planted deep below a client file", () => {
    const planted: Record<string, string[]> = {
      ...graph,
      "lib/display/format.ts": ["lib/errors/logger.ts"],
    };

    expect(
      forbiddenChains({
        entries: ["components/A.component.tsx"],
        forbidden: SERVER_ONLY_MODULES,
        importsOf: (file) => planted[file] ?? [],
      })
    ).toEqual([
      [
        "components/A.component.tsx",
        "components/A.hooks.ts",
        "lib/display/format.ts",
        "lib/errors/logger.ts",
      ],
    ]);
  });
});

describe("the client boundary", () => {
  it("lets no client file import the server's env module or the server logger", () => {
    const files = sourceFiles(SOURCE_ROOT);
    // Next runs `instrumentation-client.ts` in the browser too, with no directive.
    const entries = [
      ...files.filter((file) => USE_CLIENT.test(readSource(file))),
      BROWSER_INSTRUMENTATION,
    ];
    const importsOf = (file: string): string[] =>
      runtimeSpecifiersOf(readSource(file)).flatMap((specifier) => {
        const resolved = resolveInSource({ specifier, from: file });
        return resolved === null ? [] : [resolved];
      });

    expect(entries.length).toBeGreaterThan(20);
    // The walk itself must work: client code does reach the browser logger, through `@/` and
    // relative imports, so a resolver that found nothing fails here rather than passing.
    expect(
      forbiddenChains({
        entries,
        forbidden: new Set(["lib/errors/logger.client.ts"]),
        importsOf,
      })
    ).toHaveLength(1);
    expect(
      forbiddenChains({
        entries,
        forbidden: SERVER_ONLY_MODULES,
        importsOf,
      }).map((chain) => chain.join(" -> "))
    ).toEqual([]);
  });
});
