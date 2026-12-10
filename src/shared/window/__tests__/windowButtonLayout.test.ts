import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WINDOW_BUTTON_LAYOUT,
  formatWindowButtonLayout,
  NO_WINDOW_BUTTONS,
  parseWindowButtonLayout,
  readFormattedWindowButtonLayout,
} from '../windowButtonLayout';

describe('parseWindowButtonLayout', () => {
  it.each([
    [':minimize,maximize,close', { left: [], right: ['minimize', 'maximize', 'close'] }],
    ['appmenu:close', { left: [], right: ['close'] }],
    ['close,minimize,maximize:', { left: ['close', 'minimize', 'maximize'], right: [] }],
    ['close:minimize,maximize', { left: ['close'], right: ['minimize', 'maximize'] }],
    ['icon,close:appmenu', { left: ['close'], right: [] }],
  ])('reads %s', (text, layout) => {
    expect(parseWindowButtonLayout(text)).toEqual(layout);
  });

  it('puts every button on the left when there is no colon', () => {
    expect(parseWindowButtonLayout('close,minimize')).toEqual({
      left: ['close', 'minimize'],
      right: [],
    });
  });

  it('keeps a button named twice where it first appears', () => {
    expect(parseWindowButtonLayout('close:minimize,close')).toEqual({
      left: ['close'],
      right: ['minimize'],
    });
  });

  it('ignores spaces around names', () => {
    expect(parseWindowButtonLayout(' : minimize , close ')).toEqual({
      left: [],
      right: ['minimize', 'close'],
    });
  });

  it('falls back to the default when no button Mosaic draws is named', () => {
    expect(parseWindowButtonLayout('appmenu:')).toEqual(DEFAULT_WINDOW_BUTTON_LAYOUT);
    expect(parseWindowButtonLayout('')).toEqual(DEFAULT_WINDOW_BUTTON_LAYOUT);
  });
});

describe('formatWindowButtonLayout', () => {
  it('writes a layout that reads back to itself', () => {
    const layout = { left: ['close' as const], right: ['minimize' as const, 'maximize' as const] };
    expect(formatWindowButtonLayout(layout)).toBe('close:minimize,maximize');
    expect(readFormattedWindowButtonLayout(formatWindowButtonLayout(layout))).toEqual(layout);
  });

  it('keeps a layout with no buttons when it reads it back', () => {
    const text = formatWindowButtonLayout(NO_WINDOW_BUTTONS);
    expect(readFormattedWindowButtonLayout(text)).toEqual(NO_WINDOW_BUTTONS);
  });
});
