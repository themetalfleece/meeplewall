/** The page's buttons, fields and cards: the site's own, from `packages/ui`. */

import { Surface } from "@meeplewall/ui/atoms/Surface";
import { Button } from "@meeplewall/ui/molecules/Button";
import { TextInput } from "@meeplewall/ui/molecules/TextInput";
import type { MapComponents } from "yagram";

export const components: Partial<MapComponents> = {
  Button,
  Surface,
  TextInput,
};
