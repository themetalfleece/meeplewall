# Meeplewall product plan

The goals and the look the app is built toward. How each part works lives in the owning workspace's `AGENTS.md`; this file holds what no single package owns.

## Goals

- A tactile 3D presentation of each game box that evokes the physical object: front cover, spine, side panels and real depth.
- Box proportions from real dimensions, so a collection reads as authentic. This is the single most important visual detail. The method is in the `boardgamegeek` skill.
- Smooth 60 fps scrolling on desktop and graceful degradation on mobile.
- Fast first paint, with the 3D loading progressively.

## Non-goals

- No borrowing or lending workflow and no inventory management.
- No e-commerce.

## The look

C1 Meeple Soft, in light and dark (`docs/brand.md`). Boxes, not books: board games are near-cubes, flat squares and tuck boxes, so the primitive is a rectangular box with six textured faces. Some games ship in tins, tubes or bags instead; BGG's container families say which (`docs/specs/box.md` 3).

## Performance targets

- Interactive in under 2.5 s on desktop, and Lighthouse performance of at least 90.
- Textures capped at 1024 px and served as WebP. Load them as boxes near the viewport, mount only nearby boxes and share geometry.
- Pause the render loop when the tab is hidden or nothing animates.

## Decided

Sides are generated and de-projection waits, there is no photo QA page until then, and the shelf view is the spine view. Behaviour lives in `docs/specs/`, which wins where it and this plan differ.

## Risks

- **Missing or low-resolution cover art** makes boxes look flat. Keep a fallback that never looks broken.
- **Unknown box dimensions** make a collection look uniform. Use category-based estimates, flag them as estimated, and allow a manual override.
- **3D on low-end mobile**: virtualise, and keep the 2D fallback.
