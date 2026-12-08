import { describe, expect, it } from 'vitest';
import { parseKdeButtonLayout } from '../kdeButtonLayout';

describe('parseKdeButtonLayout', () => {
  it('uses KDE’s defaults when the file sets no buttons', () => {
    expect(parseKdeButtonLayout('')).toEqual({
      left: [],
      right: ['minimize', 'maximize', 'close'],
    });
  });

  it('reads the buttons from the decoration group only', () => {
    const kwinrc = [
      '[Windows]',
      'ButtonsOnLeft=X',
      '',
      '[org.kde.kdecoration2]',
      'BorderSize=Normal',
      'ButtonsOnLeft=XIA',
      'ButtonsOnRight=HS',
      '',
      '[Compositing]',
      'ButtonsOnRight=X',
    ].join('\n');
    expect(parseKdeButtonLayout(kwinrc)).toEqual({
      left: ['close', 'minimize', 'maximize'],
      right: [],
    });
  });

  it('keeps KDE’s default for a side the file leaves out', () => {
    const kwinrc = '[org.kde.kdecoration2]\r\nButtonsOnLeft=MX\r\n';
    expect(parseKdeButtonLayout(kwinrc)).toEqual({
      left: ['close'],
      right: ['minimize', 'maximize'],
    });
  });
});
