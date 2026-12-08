import { describe, expect, it } from 'vitest';
import { parseCosmicButtonLayout } from '../cosmicButtonLayout';

describe('parseCosmicButtonLayout', () => {
  it('shows all three buttons on the right when neither setting file exists', () => {
    expect(
      parseCosmicButtonLayout({ showMinimizeText: undefined, showMaximizeText: undefined })
    ).toEqual({ left: [], right: ['minimize', 'maximize', 'close'] });
  });

  it('hides a button when its setting file contains false', () => {
    expect(
      parseCosmicButtonLayout({ showMinimizeText: 'false', showMaximizeText: 'true' })
    ).toEqual({ left: [], right: ['maximize', 'close'] });
  });

  it('shows only the close button when both settings are false', () => {
    expect(
      parseCosmicButtonLayout({ showMinimizeText: 'false\n', showMaximizeText: 'false' })
    ).toEqual({ left: [], right: ['close'] });
  });
});
