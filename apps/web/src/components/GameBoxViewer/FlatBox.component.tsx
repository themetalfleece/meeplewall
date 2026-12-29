import { TitleCard } from "@/components/TitleCard/TitleCard.component";
import { FRONT_LONG_SIDE, FRONT_MARGIN_PX } from "./GameBoxViewer.constants";
import {
  boxCoverName,
  flatFrontSize,
  flatFrontSizes,
} from "./GameBoxViewer.data";
import { useFlatImage } from "./GameBoxViewer.hooks";
import styles from "./GameBoxViewer.module.css";
import type { FlatBoxProps } from "./GameBoxViewer.types";

/**
 * The box's front laid flat, at the box's proportions: the processed cover, the placeholder while
 * it waits, a pouch's cutout stretched over the outline's bounds as the 3D pouch draws it, or the
 * title card as real text, which also stands in for an image that fails to load.
 * The server renders it, so it is in the page's HTML for crawlers, and the 3D box takes its place
 * in the same square. The game's section streams in hidden behind its skeleton, which a script
 * swaps out, so a visitor without JavaScript sees the skeleton, not this. The title card is one
 * image named like the cover, its text hidden from assistive technology, so a screen reader does
 * not hear the game's name just before the page's heading says it again.
 */
export function FlatBox({
  name,
  year,
  front,
  aspect,
  cardTokens,
  covered,
}: FlatBoxProps) {
  const size = flatFrontSize({
    aspect,
    longSide: FRONT_LONG_SIDE,
    margin: FRONT_MARGIN_PX,
  });
  const { image, imageRef, handleError } = useFlatImage({ front, name });

  return (
    <div
      className={styles.flat}
      style={size}
      aria-hidden={covered}
      // `BOX_FRONT_ATTRIBUTE`, which a travelling box waits on.
      data-box-front=""
    >
      {image === null ? (
        <TitleCard
          name={name}
          year={year}
          tokens={cardTokens}
          label={boxCoverName(name)}
          // As a travelling copy of an entry's front lands, at any stage size.
          fit="front"
        />
      ) : (
        // biome-ignore lint/performance/noImgElement: the cover is already a sized WebP on R2, and the placeholder a 4 px PNG, so the image optimiser would only re-encode them.
        <img
          ref={imageRef}
          className={front.kind === "cutout" ? styles.cutout : styles.cover}
          src={image.src}
          srcSet={image.srcSet}
          sizes={
            image.srcSet === undefined
              ? undefined
              : flatFrontSizes({ aspect, longSide: FRONT_LONG_SIDE })
          }
          alt={image.alt}
          // The front is the page's largest image, so it is fetched first.
          fetchPriority="high"
          // The 3D box loads the cover's full size, or the same cutout, as a CORS texture, so the
          // flat one asks the same way, and where both are one file the browser fetches and caches
          // it once. The placeholder is on the page's origin.
          crossOrigin={front.kind === "placeholder" ? undefined : "anonymous"}
          onError={handleError}
        />
      )}
    </div>
  );
}
