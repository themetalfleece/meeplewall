---
name: planning-docs
description: >-
  Map of the design and planning docs: the product plan and the box art
  pipeline. Read before working on game data, BoardGameGeek
  enrichment, covers, box textures, package shapes, the 3D box renderer or
  gallery, or before adding a box face the renderer does not draw yet.
---

# Planning docs

Each design doc lives with the workspace that owns it. Read the one for your area rather than rediscovering it from the code.

| Doc                                                | Read it for                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `docs/specs/`                                      | What the product must do, criterion by criterion; wins over every doc below                 |
| `docs/PLAN.md`                                     | Goals, where the look is recorded, performance targets                                  |
| `packages/image-pipeline/docs/box-art-pipeline.md` | The six-face box: orientation, BGG face photos, de-projection, matching, generated faces    |
| `.agents/skills/boardgamegeek/`                    | The BGG endpoints, their quirks and rate limit, the XMLAPI2 collection, the box-size method |

## Reading them

- **"The legacy app" is an earlier app of this project whose code is not in this repository.** The docs name it only to say where a design or a number came from. Each doc stands alone, so build from the doc.
- **The workspace's `AGENTS.md` wins.** Where a doc and the package's rules disagree, the rules describe the code as it is.
- **BGG facts in these docs are dated.** Where they disagree with `.agents/skills/boardgamegeek/`, the skill wins.
- **The front cover is the reference and is never renormalised.** Every other face is matched to it. This principle runs through the texture work.

## Editing them

They are in the Biome format gate and follow `writing-style`. When code changes what one of them describes, update the passage in the same change.
