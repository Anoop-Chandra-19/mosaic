/*
 * On Linux, Mosaic draws its own window buttons in the top bar. This file describes which
 * buttons go on each side, listed from left to right. Main reads this from the desktop's
 * settings and passes it to the page as text, in the same format GNOME uses for its
 * `button-layout` setting.
 */
export const WINDOW_BUTTONS = ['minimize', 'maximize', 'close'] as const;
export type WindowButton = (typeof WINDOW_BUTTONS)[number];

export interface WindowButtonLayout {
  left: WindowButton[];
  right: WindowButton[];
}

/** All three buttons on the right. Mosaic uses this when the desktop has no layout. */
export const DEFAULT_WINDOW_BUTTON_LAYOUT: WindowButtonLayout = {
  left: [],
  right: ['minimize', 'maximize', 'close'],
};

/**
 * Turns the names a desktop lists for each side into a layout.
 * - Names Mosaic doesn't draw, such as `appmenu`, `icon` and `spacer`, are skipped.
 * - If a button is listed twice, only the first one counts.
 * - If no minimise, maximise or close button is listed, the default layout is used, so the
 *   window always has a close button.
 */
export function placeWindowButtons(names: {
  left: readonly string[];
  right: readonly string[];
}): WindowButtonLayout {
  const placed = new Set<WindowButton>();
  const pickButtons = (sideNames: readonly string[]): WindowButton[] => {
    const buttons: WindowButton[] = [];
    for (const name of sideNames) {
      const button = WINDOW_BUTTONS.find((known) => known === name.trim());
      if (!button || placed.has(button)) continue;
      placed.add(button);
      buttons.push(button);
    }
    return buttons;
  };
  const layout = { left: pickButtons(names.left), right: pickButtons(names.right) };
  return placed.size === 0 ? DEFAULT_WINDOW_BUTTON_LAYOUT : layout;
}

/**
 * Reads a layout written as text, such as `appmenu:close` or `close,minimize,maximize:`.
 * The names before the colon go on the left and the names after it go on the right. Text
 * with no colon puts every button on the left, as GNOME does.
 */
export function parseWindowButtonLayout(text: string): WindowButtonLayout {
  const [leftText, rightText = ''] = text.split(':');
  return placeWindowButtons({ left: leftText.split(','), right: rightText.split(',') });
}

/** Writes a layout as text that `parseWindowButtonLayout` can read back. */
export function formatWindowButtonLayout(layout: WindowButtonLayout): string {
  return `${layout.left.join(',')}:${layout.right.join(',')}`;
}
