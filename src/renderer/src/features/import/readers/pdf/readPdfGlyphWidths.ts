/** The op codes in a pdf.js operator list that say which font each piece of text is in. */
export interface PdfTextOps {
  save: number;
  restore: number;
  paintFormXObjectBegin: number;
  paintFormXObjectEnd: number;
  setFont: number;
  setGState: number;
  showText: number;
}

/**
 * Glyph widths by the text each glyph draws, in thousandths of the font size. Type 3 fonts
 * can use another unit.
 */
export type GlyphWidths = Map<string, number>;

/** A glyph with text and a width, as `showText` lists it among numbers that move the pen. */
function isDrawnGlyph(value: unknown): value is { unicode: string; width: number } {
  if (typeof value !== 'object' || value === null) return false;
  const { unicode, width } = value as { unicode?: unknown; width?: unknown };
  return typeof unicode === 'string' && typeof width === 'number' && width > 0;
}

/**
 * The widths of the glyphs a page draws, by font id, from pdf.js's operator list. pdf.js has
 * no public way to ask a font for the width of a character, but each `showText` lists its
 * glyphs with the text and width of each. The font belongs to the graphics state, so
 * restoring a saved state also brings back its font.
 */
export function readPdfGlyphWidths(
  operators: { fnArray: number[]; argsArray: unknown[] },
  ops: PdfTextOps
): Map<string, GlyphWidths> {
  const widthsByFont = new Map<string, GlyphWidths>();
  const savedFonts: (string | undefined)[] = [];
  let font: string | undefined;

  operators.fnArray.forEach((op, index) => {
    const args = operators.argsArray[index] as unknown[] | null;
    if (op === ops.save || op === ops.paintFormXObjectBegin) {
      savedFonts.push(font);
    } else if (op === ops.restore || op === ops.paintFormXObjectEnd) {
      if (savedFonts.length > 0) font = savedFonts.pop();
    } else if (op === ops.setFont) {
      font = typeof args?.[0] === 'string' ? args[0] : undefined;
    } else if (op === ops.setGState && Array.isArray(args?.[0])) {
      // A graphics state dictionary can set the font too: [['Font', [id, size]], …].
      for (const entry of args[0] as unknown[]) {
        if (Array.isArray(entry) && entry[0] === 'Font') font = String(entry[1]?.[0]);
      }
    } else if (op === ops.showText && font !== undefined && Array.isArray(args?.[0])) {
      const widths = widthsByFont.get(font) ?? new Map<string, number>();
      widthsByFont.set(font, widths);
      for (const glyph of args[0] as unknown[]) {
        if (isDrawnGlyph(glyph)) widths.set(glyph.unicode, glyph.width);
      }
    }
  });
  return widthsByFont;
}
