import { ExternalLinkIcon } from "@meeplewall/ui/Icon";
import { Button } from "@meeplewall/ui/molecules/Button";
import type { ViewOnBggProps } from "./CollectionBrowser.types";

/**
 * The way from a collection to the same one on BoardGameGeek, beside its title. In the skeleton,
 * which does not know whose collection it stands for, it holds its room and links nowhere.
 */
export function ViewOnBgg({ href }: ViewOnBggProps) {
  const label = (
    <>
      <ExternalLinkIcon size={16} />
      View on BoardGameGeek
    </>
  );
  if (href === null) {
    return (
      <Button appearance="secondary" size="sm">
        {label}
      </Button>
    );
  }

  return (
    <Button href={href} appearance="secondary" size="sm">
      {label}
    </Button>
  );
}
