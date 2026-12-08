import {
  placeWindowButtons,
  type WindowButton,
  type WindowButtonLayout,
} from '@shared/window/windowButtonLayout';

/*
 * KDE stores the title bar's buttons in the `[org.kde.kdecoration2]` group of `kwinrc`. Each
 * button is one letter, and the defaults are `ButtonsOnLeft=MS` and `ButtonsOnRight=HIAX`.
 * `I` is minimise, `A` is maximise and `X` is close. The other letters are the menu, help,
 * keep-above and spacer buttons, which Mosaic does not draw.
 */

const KDE_DECORATION_GROUP = '[org.kde.kdecoration2]';

/** These are KDE's defaults. Mosaic uses them for each side that the file does not set. */
const KDE_DEFAULT_SIDES = { left: 'MS', right: 'HIAX' };

const KDE_BUTTON_LETTERS: Record<string, WindowButton> = {
  I: 'minimize',
  A: 'maximize',
  X: 'close',
};

/** Returns the window buttons that a `kwinrc` file sets, with KDE's defaults for missing sides. */
export function parseKdeButtonLayout(kwinrcText: string): WindowButtonLayout {
  const keys = readDecorationKeys(kwinrcText);
  return placeWindowButtons({
    left: nameKdeButtons(keys.get('ButtonsOnLeft') ?? KDE_DEFAULT_SIDES.left),
    right: nameKdeButtons(keys.get('ButtonsOnRight') ?? KDE_DEFAULT_SIDES.right),
  });
}

/**
 * Returns the button name for each of KDE's letters. A letter for a button that Mosaic does
 * not draw stays unchanged, and `placeWindowButtons` then ignores it.
 */
function nameKdeButtons(letters: string): string[] {
  return [...letters].map((letter) => KDE_BUTTON_LETTERS[letter] ?? letter);
}

/** Returns each `key=value` line in the decoration group as a map from key to value. */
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
