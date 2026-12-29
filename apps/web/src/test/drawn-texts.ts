import { readFileSync } from "node:fs";

/**
 * The words a CSS module's stylesheet draws in `::before` for each of its classes, keyed by the
 * class name the module gives it, with the stylesheet's escapes read back. For tests of unseen
 * text the stylesheet draws instead of the page; each rule is read in the formatter's shape,
 * `.<class>::before {` then one `content: "...";` line.
 */
export function drawnTextsOf({
  cssPath,
  styles,
}: {
  /** The stylesheet's absolute path, joined from the test's directory. */
  cssPath: string;
  /** The module's class names, as the test imports them. */
  styles: Readonly<Record<string, string>>;
}): Map<string | undefined, string> {
  const css = readFileSync(cssPath, "utf8");

  return new Map(
    [...css.matchAll(/\n\.(\w+)::before \{\n {2}content: "([^"]*)";\n\}/g)].map(
      ([, name = "", content = ""]) => [
        styles[name],
        content.replaceAll(/\\([0-9a-fA-F]{1,6}) ?/g, (_escape, hex: string) =>
          String.fromCodePoint(Number.parseInt(hex, 16))
        ),
      ]
    )
  );
}
