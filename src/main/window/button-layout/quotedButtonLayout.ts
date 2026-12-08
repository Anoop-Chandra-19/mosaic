import {
  parseWindowButtonLayout,
  type WindowButtonLayout,
} from '@shared/window/windowButtonLayout';

/*
 * `gdbus` and `gsettings` both print a button layout in GNOME's format, inside single quotes.
 * For a read from the Settings portal, `gdbus` prints the layout inside two D-Bus variants,
 * such as `(<<'appmenu:close'>>,)`. `gsettings` prints only the quoted layout, such as
 * `'menu:minimize,maximize,close'`.
 */

const QUOTED_LAYOUT = /'([^']*)'/;

/**
 * Returns the layout from a command's output. Throws when the output contains no quoted text.
 * The error message uses `sourceName` to name where the output came from.
 */
export function parseQuotedButtonLayout(
  commandOutput: string,
  sourceName: string
): WindowButtonLayout {
  const match = QUOTED_LAYOUT.exec(commandOutput);
  if (!match) {
    throw new Error(
      `Expected a quoted button layout from ${sourceName}, received "${commandOutput.trim()}"`
    );
  }
  return parseWindowButtonLayout(match[1]);
}
