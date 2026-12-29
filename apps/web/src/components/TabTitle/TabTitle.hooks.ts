import { useEffect, useLayoutEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { silenceRouterAnnouncer } from "./TabTitle.data";
import type { TitleAnnouncement } from "./TabTitle.types";
import { TitleKeeper } from "./TitleKeeper";

/**
 * Keeps a title in the tab while the next page's is on its way (`TitleKeeper`), and returns the
 * latest page's own title once it has come, to announce in place of the router.
 */
export function useTabTitle(): TitleAnnouncement {
  const pathname = usePathname();
  const [announcement, setAnnouncement] = useState<TitleAnnouncement>({
    title: "",
    key: 0,
  });
  const [keeper] = useState(
    () =>
      new TitleKeeper({
        pathname,
        onTitle: (title) => {
          // Again, since the router may make its announcer after the first page's effects.
          silenceRouterAnnouncer();
          setAnnouncement((previous) => ({ title, key: previous.key + 1 }));
        },
      })
  );

  // In the commit that changes the page: before the router's announcer speaks, in an effect.
  useLayoutEffect(() => {
    silenceRouterAnnouncer();
    keeper.moveTo(pathname);
  }, [keeper, pathname]);

  useEffect(() => keeper.watch(), [keeper]);

  return announcement;
}
