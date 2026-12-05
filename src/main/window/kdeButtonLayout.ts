import {
  placeWindowButtons,
  type WindowButton,
  type WindowButtonLayout,
} from '@shared/window/windowButtonLayout';

/*
 * KDE keeps the title bar's buttons in `kwinrc`, group `[org.kde.kdecoration2]`, as one letter
 * per button: `ButtonsOnLeft=MS` and `ButtonsOnRight=HIAX` by default. `I` is minimise, `A`
 * maximise and `X` close; the other letters (menu, help, keep above, spacer) are buttons
 * Mosaic doesn't draw.
 */

const KDE_DECORATION_GROUP = '[org.kde.kdecoration2]';

/** These are KDE's own defaults. Mosaic uses them for a side the file doesn't set. */
const KDE_DEFAULT_SIDES = { left: 'MS', right: 'HIAX' };

const KDE_BUTTON_LETTERS: Record<string, WindowButton> = {
  I: 'minimize',
  A: 'maximize',
  X: 'close',
};

/** Returns the window buttons a `kwinrc` file sets, with KDE's defaults where it sets none. */
export function parseKdeButtonLayout(kwinrcText: string): WindowButtonLayout {
  const keys = readDecorationKeys(kwinrcText);
  return placeWindowButtons({
    left: nameKdeButtons(keys.get('ButtonsOnLeft') ?? KDE_DEFAULT_SIDES.left),
    right: nameKdeButtons(keys.get('ButtonsOnRight') ?? KDE_DEFAULT_SIDES.right),
  });
}

/**
 * Returns the button name for each of KDE's letters. A letter Mosaic doesn't draw is kept as
 * it is, and `placeWindowButtons` then skips it.
 */
function nameKdeButtons(letters: string): string[] {
  return [...letters].map((letter) => KDE_BUTTON_LETTERS[letter] ?? letter);
}

/** Returns the `key=value` lines of the decoration group, by key. */
function readDecorationKeys(kwinrcText: string): Map<string, string> {
  const keys = new Map<string, string>();
  let isInGroup = false;
  for (const rawLine of kwinrcText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('[')) {
      isInGroup = line === KDE_DECORATION_GROUP;
      continue;
    }
    const equalsAt = line.indexOf('=');
    if (!isInGroup || equalsAt < 0) continue;
    keys.set(line.slice(0, equalsAt).trim(), line.slice(equalsAt + 1).trim());
  }
  return keys;
}
