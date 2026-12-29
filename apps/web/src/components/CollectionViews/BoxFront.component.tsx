import { TitleCard } from "@/components/TitleCard/TitleCard.component";
import styles from "./CollectionViews.module.css";
import type { BoxFrontProps } from "./CollectionViews.types";

/**
 * What a box's front shows in a 2D view: the processed cover, the placeholder while it waits, or
 * the title card, which also stands in for an image that fails to load and for a cover still
 * pending once the wait is over. It fills the sized front
 * around it, and is hidden from assistive technology: the game's link beside or around it names
 * the game.
 */
export function BoxFront({
  name,
  year,
  front,
  frontImage,
  tokens,
  sizes,
  isEager,
}: BoxFrontProps) {
  const { image, imageRef, handleError, handleLoad } = frontImage;
  if (image === null) {
    return (
      <TitleCard
        name={name}
        year={year}
        tokens={tokens}
        label={null}
        fit="reader"
      />
    );
  }

  return (
    // biome-ignore lint/performance/noImgElement: covers are already sized WebP on R2, and the placeholder a 4 px PNG, so the image optimiser would only re-encode them.
    <img
      ref={imageRef}
      className={front.kind === "pending" ? styles.placeholder : styles.cover}
      src={image.src}
      srcSet={image.srcSet}
      sizes={image.srcSet === undefined ? undefined : sizes}
      alt=""
      loading={isEager ? "eager" : "lazy"}
      fetchPriority={isEager ? "high" : undefined}
      decoding="async"
      // The 3D box loads the same cover as a CORS texture, so the flat one asks the same way and
      // the browser fetches and caches it once. The placeholder is on the page's origin.
      crossOrigin={front.kind === "pending" ? undefined : "anonymous"}
      onError={handleError}
      onLoad={handleLoad}
    />
  );
}
