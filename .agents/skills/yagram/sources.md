# Sources

A part of the yagram skill, installed with [SKILL.md](SKILL.md) and overwritten with it.

A source finds the things of one kind. The package has these:

| Import from `yagram/sources/` | Finds                                                                                                                                                                                                                  |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workspaces`: `npmWorkspaces` | Every folder with a `package.json` but the root, and which others each imports, by its manifest or its code. A development dependency counts where a module or a stylesheet imports it, and not for a config or a test |
| `cargo`: `cargoWorkspaces`    | Every crate, and which others it depends on, by its `Cargo.toml`: also by a feature, for one system only, or as the workspace says. What only its tests need does not count                                            |
| `go`: `goModules`             | Every module, and which others its code imports. It is described by the comment above `module` in its `go.mod`, or by that of its package                                                                              |
| `go`: `goFolders`             | Things with a folder each in Go, such as the packages under `internal`, and which of the others each imports. Nothing has to be installed                                                                              |
| `calls`: `namedCalls`         | What a function defines from an object that opens with a literal name: jobs, events, commands. Give `key` when another property than `name` names them: `key: "id"`                                                    |
| `folders`: `codeFolders`      | Things with a folder each in JavaScript or TypeScript, such as components, and what each imports, through an alias of `tsconfig.json` or `package.json` too                                                            |
| `indexed`: `indexedFolders`   | Things with a folder each in any language, and which of the others each uses, by the file that `yagram index` writes. In Rust, Python and others where a file is a module, those beside the folders count too          |
| `documents`: `numberedItems`  | The numbered items under a `##` heading of each Markdown file: `numberedItems({ folder: "docs/specs", heading: "Rules" })`. Use it in `told`, once for each heading                                                    |
| `documents`: `documents`      | The Markdown files of a folder, by the ending `.md`. Use it in `told`                                                                                                                                                  |

For the connections of a language other than JavaScript, TypeScript and Go, and inside a crate of Rust, use `indexedFolders`, and not a reader of imports of your own. Run the SCIP indexer of the language, such as `rust-analyzer scip .` or `scip-python`, after asking the user where it has to be installed, then `yagram index --scip index.scip`. Run `scip-python` in the project's own environment with everything installed, such as `uv sync --all-packages` and then `uv run npx @sourcegraph/scip-python …`: it leaves out what it cannot import, without a word, so look whether an import you know is in `connections.txt`. Read what `yagram index` lists as left out: where one of those is an arrow the map needs, add it in a source of your own. Have git ignore the index and commit `connections.txt`. When code changed which file uses which, run both again before the check.

Each thing has a `name`, and can have a `label`, a `description`, a `text` (its code, which `due` and `diff` compare), `uses` (the others it uses: the arrows of a catalog shown as a diagram) and `rows` (such as a table's columns, which that diagram lists).

None of them knows a framework or a library, such as a router or an ORM. For those, write one in the map's folder, for what this repository has and no more. It works for any language, since it is given the names of all files and reads the ones it wants. Read the plainest place that lists the things: a schema snapshot, an OpenAPI file, the folders a router takes its addresses from. This one finds the addresses of a Rust server:

```ts
import type { Source } from "yagram";

export const ROUTES: Source = {
  find: ({ files, read }) =>
    files
      .filter((file) => file.endsWith(".rs"))
      .flatMap((file) => {
        const code = read(file);
        if (/\.nest\(|web::scope\(/.test(code)) {
          throw new Error(`${file}: the prefix of its routes is not read yet.`);
        }
        return [
          ...code.matchAll(/\.route\(([^,]*),(?:(?!\.route\(|\n\})[^;])*/g),
        ].map(([text, address = ""]) => {
          const name = /^\s*"([^"]+)"$/.exec(address)?.[1];
          if (name === undefined) {
            throw new Error(`${file}: a route has no literal address.`);
          }
          return { name, text };
        });
      }),
};
```

- **A source that finds a thing it cannot name must throw**, as this one does, so the map never drops one in silence. So must one that would name it wrongly, such as an address without the prefix of the router it is nested in: where this repository has prefixes, read them too.
- **Give each thing its `text`**: the code that decides what it does, such as a route's line and its handler, or a job from its first line to its last, without the comments above the next. `yagram diff` names the flows to read again by what changed in it, and without it says nothing of that kind of thing.
- **Workspaces of another build tool**, such as Maven's modules or .NET's projects, are a `WorkspaceSource`: it returns each one's `path`, `description`, `imports` (the paths of others), `libraries` (outside packages, by name) and `manifest` (the file that describes it).
- **Tables that only SQL files know** need a source over the files that create them. With no such file, tell them in the database box's `details`.
- A source may return a `description` too, where the code already holds a good one, such as a docstring. Then the thing needs none in the map's files, and has only one.
