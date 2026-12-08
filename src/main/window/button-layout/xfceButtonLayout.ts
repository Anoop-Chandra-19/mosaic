import {
  placeWindowButtons,
  type WindowButton,
  type WindowButtonLayout,
} from '@shared/window/windowButtonLayout';

/*
 * Xfce's window manager, xfwm4, stores the title bar's buttons in its `/general/button_layout`
 * setting. Each button is one letter, and `|` marks the position of the title. The default
 * is `O|HMC`. `H` is minimise ("hide"), `M` is maximise and `C` is close. The other letters
 * are the menu, shade and stick buttons, which Mosaic does not draw.
 */

/** This is xfwm4's default layout. Mosaic uses it when the setting is missing. */
const XFCE_DEFAULT_LAYOUT = 'O|HMC';

const XFCE_TITLE_LETTER = '|';

const XFCE_BUTTON_LETTERS: Record<string, WindowButton> = {
  H: 'minimize',
  M: 'maximize',
  C: 'close',
};

/**
 * Returns the window buttons that an xfwm4 layout sets. Letters before the title go on the
 * left, and letters after the title go on the right. When a layout has no title, every
 * button goes on the left, which matches how GNOME's format works.
 */
export function parseXfceButtonLayout(layoutText: string | undefined): WindowButtonLayout {
  const letters = layoutText?.trim() || XFCE_DEFAULT_LAYOUT;
  const [leftLetters, rightLetters = ''] = letters.split(XFCE_TITLE_LETTER);
  return placeWindowButtons({
    left: nameXfceButtons(leftLetters),
    right: nameXfceButtons(rightLetters),
  });
}

/**
 * Returns the button name for each of xfwm4's letters. A letter for a button that Mosaic does
 * not draw stays unchanged, and `placeWindowButtons` then ignores it.
 */
function nameXfceButtons(letters: string): string[] {
  return [...letters].map((letter) => XFCE_BUTTON_LETTERS[letter] ?? letter);
}
