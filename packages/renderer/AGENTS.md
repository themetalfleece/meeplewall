# packages/renderer

`@meeplewall/renderer`: the framework-agnostic Three.js game box. `mountGameBox` and `<GameBox>` draw one box, `mountBoxWall` a view's boxes on one canvas. `GameBoxInput.shape` picks the package: `box` (the default, optionally with a hang tab), `rect-tin`, `round-tin`, `tube`, `foil-bag` or `pouch`. `covers.front` is a cover URL or a title card (`{ name, year, background, ink }`) the renderer draws.

It swings, turns by drag and keyboard, and reports failure instead of throwing: the skill's "Motion and failure".

## Rules

- **The look is checked against itself.** For any change to lighting, material, shader or antialiasing, run `pnpm --filter @meeplewall/renderer dev` and take a screenshot of every shape on `dev.html` at rest, before and after. The two are identical, or you say what differs and why. The query parameters are in the skill's "Checking a change by eye".
- **A sample draws its faces in code** (`src/dev/faces.ts`). No publisher's art, outline or game name goes in: the repository is public.
- **A new shape touches every exhaustive dispatch.** Add it to `PackageShape` in `types.ts`, then, in `src/model/`, `layoutPackage`, `packageHalfHeight`, `packageFootprintRadius`, `artworkUrls` and `frontFaceAspect` in `packageLayout.ts` and `createPackageModel`; the `never` tails fail the build until all do. Geometry builders go in `packageGeometry.ts` (the pouch's mesher in `pouchGeometry.ts`) as pure functions with tests.
- **Textures belong to `ArtworkLoader` (a title card's to `TitleCardTexture`), not to a model.** A model is rebuilt on each layout change and re-shown every texture, so it frees only its geometry and materials. It never clones one, which uploads it again; a crop goes in the UVs.
- **Never replace a face uniform object; set its `.value`.** The compiled program keeps the object `onBeforeCompile` handed it, so a new object is never seen.
- **Every shader chunk the patch targets must exist.** `patchShader` in `shaderPatch.ts` throws when one is missing, and `boxShader.test.ts` and `seamShader.test.ts` run each patch against the installed `ShaderLib.physical`, so a three.js upgrade that renames a chunk fails the tests. Never use a silent `String.replace`.
- **The loop draws on demand.** `RenderLoopGate` stops it when the tab is hidden, the box is off screen, or nothing has moved for 3 seconds. Anything outside `BoxMotion` that changes the picture (a texture, a resize, a game update, a card redraw, input) calls the scene's `#wake()`, or the change waits for the next input. Motion follows elapsed time, never a per-frame step.
- **`GameBoxOptions` are mount-time.** `update` takes only the game. The React wrapper reads options once; a caller remounts with a new `key` to change them.
- **Relative imports end in `.js`.** The package resolves as `NodeNext`.

Read `.agents/skills/renderer/SKILL.md`, with its traps, before changing lighting, a shader or a package shape.
