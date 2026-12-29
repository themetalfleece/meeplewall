import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const LINT_DIRECTORY = dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIRECTORY = join(LINT_DIRECTORY, "plugins");
const BIOME = join(LINT_DIRECTORY, "..", "node_modules", ".bin", "biome");

/** What every description has, in this order. */
const SECTIONS = [
  "## Why",
  "## Not allowed",
  "## Allowed",
  "## How to fix",
  "## Limits",
];

const reportSchema = z.object({
  diagnostics: z.array(
    z.object({
      category: z.string(),
      location: z.object({ path: z.string() }),
    })
  ),
});

interface Cases {
  /** Sources the plugin reports. */
  flagged: string[];
  /** Sources it leaves alone. */
  allowed: string[];
}

/** An SDK's plugin reports its name in an import, a dynamic import and a mock, and no other name. */
function vendorCases({ sdk, other }: { sdk: string; other: string }): Cases {
  return {
    flagged: [
      `import * as sdk from "${sdk}";`,
      `const sdk = await import("${sdk}");`,
      `vi.mock("${sdk}", () => ({}));`,
    ],
    allowed: [`import * as own from "${other}";`],
  };
}

const CASES: Record<string, Cases> = {
  "no-switch": {
    flagged: [
      "switch (kind) { default: run(); }",
      'switch (kind) { case "a": run(); }',
    ],
    allowed: ['if (kind === "a") { run(); }'],
  },
  "no-conditional-spread": {
    flagged: [
      "const a = { id, ...(isSized ? { width } : {}) };",
      "const a = { ...(isSized && { width }), id };",
    ],
    allowed: [
      "const a = { ...defaults, id };",
      "const a = { id, width: isSized ? width : undefined };",
    ],
  },
  "no-chained-nullish": {
    flagged: ["const a = b ?? c ?? d;"],
    allowed: ["const a = b ?? c;"],
  },
  "no-underscore-members": {
    flagged: [
      "class A { _a = 1; }",
      "class A { private _a() {} }",
      "class A { constructor(private readonly _a: string) {} }",
    ],
    allowed: ["class A { #a = 1; _id = 1; }", "const _a = 1;"],
  },
  "object-params": {
    flagged: [
      "function a(isOn: boolean) {}",
      "function a(b: string, c: string) {}",
      "const a = (b: number, c: number) => b;",
    ],
    allowed: [
      "function a(b: string, c: number) {}",
      "function a({ b, c }: { b: number; c: number }) {}",
    ],
  },
  "types-in-types-file": {
    flagged: ["type A = string;", "export interface A { b: string }"],
    allowed: ["function a({ b }: { b: string }) {}"],
  },
  "no-type-assertion": {
    flagged: ["const a = b as string;", "const a = b as unknown as string;"],
    allowed: [
      'const a = ["b"] as const;',
      "const a = {} satisfies object;",
      'import { b as c } from "d";',
    ],
  },
  "no-layout-props": {
    flagged: [
      'const a = <Box display="flex" />;',
      'const a = <Stack direction="row">b</Stack>;',
      "const a = <Row gap={2} />;",
    ],
    allowed: [
      'const a = <svg direction="ltr" />;',
      'const a = <Row displayName="b" />;',
      'const a = <Link href="/b" data-direction="next" />;',
    ],
  },
  "no-icon-color-prop": {
    flagged: [
      'const a = <CheckIcon color="muted" />;',
      'const a = <XIcon size={2} color="red">b</XIcon>;',
    ],
    allowed: [
      'const a = <CheckIcon className="muted" />;',
      'const a = <Badge color="muted" />;',
      'const a = <CheckIcon data-color="muted" />;',
    ],
  },
  "no-bgg-in-web": {
    flagged: [
      'import { a } from "@meeplewall/boardgamegeek/thing";',
      'const a = await import("@meeplewall/collection-sync/collection-sync-service");',
    ],
    allowed: [
      'import { a } from "@meeplewall/collection-sync/request-sync";',
      'import { a } from "@meeplewall/db/database";',
    ],
  },
  "vendor-aws": vendorCases({
    sdk: "@aws-sdk/client-s3",
    other: "@meeplewall/storage/storage",
  }),
  "vendor-graphile": vendorCases({
    sdk: "graphile-worker",
    other: "@meeplewall/jobs/queue",
  }),
  "vendor-lucide": vendorCases({
    sdk: "lucide-react",
    other: "@meeplewall/ui/Icon",
  }),
  "vendor-pg": vendorCases({ sdk: "pg", other: "pg-format" }),
  "vendor-sentry": vendorCases({
    sdk: "@sentry/browser",
    other: "@meeplewall/error-report/scrub",
  }),
  "vendor-sharp": vendorCases({ sdk: "sharp", other: "sharpen" }),
  "vendor-three": vendorCases({
    sdk: "three",
    other: "@meeplewall/renderer/GameBox",
  }),
  "vendor-xml": vendorCases({ sdk: "fast-xml-parser", other: "xml" }),
};

function namesOf(extension: ".grit" | ".md"): string[] {
  return readdirSync(PLUGIN_DIRECTORY)
    .filter((file) => file.endsWith(extension))
    .map((file) => basename(file, extension))
    .toSorted();
}

/** The sources `plugin` reports when it alone runs, each in a file of its own. */
function reported({
  plugin,
  sources,
}: {
  plugin: string;
  sources: string[];
}): string[] {
  const directory = mkdtempSync(join(tmpdir(), "meeplewall-lint-"));

  try {
    writeFileSync(
      join(directory, "biome.json"),
      JSON.stringify({
        root: true,
        linter: { rules: { preset: "none" } },
        plugins: [join(PLUGIN_DIRECTORY, `${plugin}.grit`)],
      })
    );
    for (const [index, source] of sources.entries()) {
      writeFileSync(join(directory, `case-${index}.tsx`), source);
    }
    const { stdout } = spawnSync(
      BIOME,
      ["lint", ".", "--reporter=json", "--max-diagnostics=none"],
      { cwd: directory, encoding: "utf8" }
    );
    const paths = reportSchema
      .parse(JSON.parse(stdout))
      .diagnostics.filter(({ category }) => category === "plugin")
      .map(({ location }) => basename(location.path));

    return sources.filter((_, index) => paths.includes(`case-${index}.tsx`));
  } finally {
    rmSync(directory, { recursive: true });
  }
}

describe("the lint plugins", () => {
  it("each have a description and cases here", () => {
    expect(namesOf(".md")).toEqual(namesOf(".grit"));
    expect(Object.keys(CASES).toSorted()).toEqual(namesOf(".grit"));
  });

  it("are each switched on in biome.jsonc", () => {
    const config = readFileSync(
      join(LINT_DIRECTORY, "..", "biome.jsonc"),
      "utf8"
    );

    expect(
      namesOf(".grit").filter(
        (name) => !config.includes(`./lint/plugins/${name}.grit`)
      )
    ).toEqual([]);
  });

  it.each(namesOf(".md"))("%s is described in full", (name) => {
    const text = readFileSync(join(PLUGIN_DIRECTORY, `${name}.md`), "utf8");

    expect(text.startsWith(`# \`${name}\`\n`)).toBe(true);
    expect(text.split("\n").filter((line) => line.startsWith("## "))).toEqual(
      SECTIONS
    );
  });

  it.each(Object.entries(CASES))(
    "%s reports what it bans and nothing else",
    (plugin, { flagged, allowed }) => {
      expect(reported({ plugin, sources: [...flagged, ...allowed] })).toEqual(
        flagged
      );
    }
  );
});
