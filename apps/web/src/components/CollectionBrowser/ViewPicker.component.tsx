import { Button } from "@meeplewall/ui/molecules/Button";
import { shownView } from "@/lib/collection/collection-state";
import { routes } from "@/lib/navigation/route-params";
import { VIEW_OPTIONS } from "./CollectionBrowser.constants";
import { useViewLink } from "./CollectionBrowser.hooks";
import styles from "./CollectionBrowser.module.css";
import type { ViewLinkProps, ViewPickerProps } from "./CollectionBrowser.types";

function ViewLink({ view, label, href, isCurrent, onPick }: ViewLinkProps) {
  const handleClick = useViewLink({ view, onPick });

  return (
    <Button
      href={href}
      appearance="secondary"
      size="sm"
      aria-current={isCurrent ? "true" : undefined}
      onClick={handleClick}
    >
      {label}
    </Button>
  );
}

/**
 * The column, grid and spine views as a row of links in a nav named "View", the one shown marked
 * as current. Each is the address of the same state naming that view, the column included, so it
 * opens in a new tab on a modified click; a plain click redraws the view in place.
 */
export function ViewPicker({ username, query, onPick }: ViewPickerProps) {
  return (
    <nav className={styles.viewPicker} aria-label="View">
      {VIEW_OPTIONS.map((option) =>
        username === null ? (
          <Button
            key={option.view}
            appearance="secondary"
            size="sm"
            aria-current={shownView(query) === option.view ? "true" : undefined}
          >
            {option.label}
          </Button>
        ) : (
          <ViewLink
            key={option.view}
            view={option.view}
            label={option.label}
            href={routes.collectionState({
              username,
              query: { ...query, view: option.view },
            })}
            isCurrent={shownView(query) === option.view}
            onPick={onPick}
          />
        )
      )}
    </nav>
  );
}
