import { describe, expect, it } from 'vitest';
import { parseQuotedButtonLayout } from '../quotedButtonLayout';

describe('parseQuotedButtonLayout', () => {
  it('reads the layout from the Settings portal output that gdbus prints', () => {
    expect(
      parseQuotedButtonLayout("(<<'close,minimize,maximize:appmenu'>>,)\n", 'the portal')
    ).toEqual({ left: ['close', 'minimize', 'maximize'], right: [] });
  });

  it('reads the layout that gsettings prints', () => {
    expect(parseQuotedButtonLayout("'menu:minimize,maximize,close'\n", 'gsettings')).toEqual({
      left: [],
      right: ['minimize', 'maximize', 'close'],
    });
  });

  it('names the source in the error when the output contains no quoted layout', () => {
    expect(() => parseQuotedButtonLayout('()', 'the Settings portal')).toThrow(
      'Expected a quoted button layout from the Settings portal, received "()"'
    );
  });
});
