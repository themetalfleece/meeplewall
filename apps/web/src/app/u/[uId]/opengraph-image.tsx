import { loadSocialImageFonts } from "@meeplewall/ui/Theme/social-image-fonts";
import { OG_IMAGE_SIZE } from "@/components/OgImage/OgImage.constants";
import {
  parseUsername,
  type UserRouteProps,
} from "@/lib/navigation/route-params";

export const alt = "A BoardGameGeek collection, as a row of box covers";
export const size = OG_IMAGE_SIZE;
export const contentType = "image/png";

/** The collection owner's name over a few covers. Reads only, so sharing never starts a sync. */
export default async function CollectionOpenGraphImage({
  params,
}: UserRouteProps) {
  const username = parseUsername((await params).uId);
  const [{ ImageResponse }, { CollectionOgImage }, { loadCollectionSummary }] =
    await Promise.all([
      import("next/og"),
      import("@/components/OgImage/CollectionOgImage.component"),
      import("@/lib/collection/collections"),
    ]);
  const summary =
    username === null ? null : await loadCollectionSummary({ username });

  return new ImageResponse(
    <CollectionOgImage summary={summary} username={username} />,
    { ...size, fonts: await loadSocialImageFonts() }
  );
}
