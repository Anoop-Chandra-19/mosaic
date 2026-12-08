import { describe, expect, it } from 'vitest';
import { parseXfceButtonLayout } from '../xfceButtonLayout';

describe('parseXfceButtonLayout', () => {
  it('uses xfwm4’s default when the setting is missing', () => {
    expect(parseXfceButtonLayout(undefined)).toEqual({
      left: [],
      right: ['minimize', 'maximize', 'close'],
    });
  });

  it('places letters before the title on the left and ignores buttons Mosaic does not draw', () => {
    expect(parseXfceButtonLayout('CHM|SO\n')).toEqual({
      left: ['close', 'minimize', 'maximize'],
      right: [],
    });
  });

  it('puts every button on the left when the layout has no title', () => {
    expect(parseXfceButtonLayout('OC')).toEqual({ left: ['close'], right: [] });
  });
});
