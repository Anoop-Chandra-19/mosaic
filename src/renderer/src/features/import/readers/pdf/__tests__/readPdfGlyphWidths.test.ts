import { describe, expect, it } from 'vitest';
import { readPdfGlyphWidths } from '../readPdfGlyphWidths';

const OPS = {
  save: 1,
  restore: 2,
  paintFormXObjectBegin: 3,
  paintFormXObjectEnd: 4,
  setFont: 5,
  setGState: 6,
  showText: 7,
};

const glyph = (unicode: string, width: number) => ({ unicode, width });

/** An operator list as pdf.js gives it, from one `[op, args]` pair for each operator. */
const operatorsOf = (...operators: [number, unknown[] | null][]) => ({
  fnArray: operators.map(([op]) => op),
  argsArray: operators.map(([, args]) => args),
});

describe('readPdfGlyphWidths', () => {
  it('reads the width of each drawn glyph and skips the numbers between them', () => {
    const operators = operatorsOf(
      [OPS.setFont, ['f1', 11]],
      [OPS.showText, [[glyph('a', 556), -278, glyph('i', 222), null, glyph('', 0)]]]
    );
    expect(readPdfGlyphWidths(operators, OPS)).toEqual(
      new Map([
        [
          'f1',
          new Map([
            ['a', 556],
            ['i', 222],
          ]),
        ],
      ])
    );
  });

  it('goes back to the earlier font when a saved state is restored', () => {
    const operators = operatorsOf(
      [OPS.setFont, ['f1', 11]],
      [OPS.save, null],
      [OPS.setFont, ['f2', 11]],
      [OPS.showText, [[glyph('a', 600)]]],
      [OPS.restore, null],
      [OPS.paintFormXObjectBegin, [null, null]],
      [OPS.setGState, [[['Font', ['f3', 11]]]]],
      [OPS.showText, [[glyph('a', 700)]]],
      [OPS.paintFormXObjectEnd, []],
      [OPS.showText, [[glyph('a', 500)]]]
    );
    const widths = readPdfGlyphWidths(operators, OPS);
    expect([...widths].map(([font, glyphs]) => [font, glyphs.get('a')])).toEqual([
      ['f2', 600],
      ['f3', 700],
      ['f1', 500],
    ]);
  });
});
