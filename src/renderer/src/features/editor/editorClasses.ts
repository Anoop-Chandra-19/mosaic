// Class strings several editor components share. Each is written out whole: Tailwind only
// generates classes it finds spelled out in the source.

/**
 * This hides controls that add or edit. Reading an older version shows it in the editor,
 * made inert (`data-reading` on the editor's wrapper), so these controls are hidden instead
 * of sitting there unusable. Controls that only show the version's state, such as an eye or
 * a line's alignment, stay.
 */
export const HIDDEN_WHILE_READING = 'in-data-reading:hidden';

/** This keeps the space of a row's ⋯ button while the row is at rest and it isn't mounted. */
export const MENU_BUTTON_SPACE = 'block size-[1.625rem] shrink-0 in-data-reading:hidden';

// Hovering a row reveals its controls, except while the editor scrolls (`data-scrolling`,
// from `lib/scrollingMark.ts`), when Chromium's hover lags behind the pointer. Focus reveals
// them only while the user moves by keyboard (`data-keyboard`, from
// `useKeyboardNavigationMark`), so focus restored after a click can't keep them open. A
// focused text field also reveals them, and each row keeps its controls visible while its
// menu is open. Focus-within stays so that Tab moves reliably between the controls.
export const EDITOR_CONTROL_REVEAL_CLASSES = {
  bullet:
    'invisible in-data-keyboard:group-focus-within/bullet:visible group-has-[input:focus,textarea:focus]/bullet:visible group-hover/bullet:visible',
  entry:
    'invisible in-data-keyboard:group-focus-within/entry:visible group-has-[input:focus,textarea:focus]/entry:visible group-hover/entry:visible',
  section:
    'invisible in-data-keyboard:group-focus-within/section:visible group-has-[input:focus,textarea:focus]/section:visible group-hover/section:visible',
};
