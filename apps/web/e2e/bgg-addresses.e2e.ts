import { expect, test } from "./browser";
import { SEED_USERNAME } from "./fixtures";

// BGG's own addresses with the site's name in place of BGG's: only the router can tell that a
// path reaches the route that redirects it.

for (const path of [
  `/collection/user/${SEED_USERNAME}?own=1`,
  `/profile/${SEED_USERNAME}`,
  `/profile/${SEED_USERNAME}/games`,
  `/profile/${SEED_USERNAME}/games/owned?page=2`,
  `/user/${SEED_USERNAME}`,
]) {
  test(`sends BGG's ${path} on to the collection`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });

    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(`/u/${SEED_USERNAME}`);
  });
}
