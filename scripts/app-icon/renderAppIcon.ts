import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow } from 'electron';

/*
 * Renders the app icon to `build/icon.png`: the M mark from the top bar
 * (`src/renderer/src/components/MosaicMark.tsx`), drawn large. electron-builder makes the
 * Windows .ico and macOS .icns from this file, and the window uses it for its own icon.
 *
 * Run with `bun run icon` after changing the mark, then commit `build/icon.png`.
 */

const ROOT = path.resolve(import.meta.dirname, '../..');
const FONT_FILE = path.join(
  ROOT,
  'src/renderer/public/fonts/source-sans-3/SourceSans3-Upright.woff2'
);
const OUTPUT_FILE = path.join(ROOT, 'build/icon.png');

/** The PNG's size. electron-builder needs at least 512px; 1024px covers every platform. */
const ICON_SIZE_PX = 1024;
/** The square's size inside the PNG: Apple's icon grid leaves this margin around it. */
const MARK_SIZE_PX = 824;

/**
 * The mark's proportions in the top bar: a 24px square with 7px corners and a 14px letter
 * (`size-6`, `rounded-[0.4375rem]`, `text-title`) on a 20px line, at weight 700 (`font-tag`).
 */
const MARK_PROPORTIONS = {
  cornerRadius: 7 / 24,
  fontSize: 14 / 24,
  lineHeight: 20 / 14,
  fontWeight: 700,
};

/** The dark theme's colours, as the mark first appears: `--amber` and `--background`. */
const MARK_COLORS = { square: '#f3a52b', letter: '#09090b' };

function buildMarkHtml(): string {
  const fontUrl = pathToFileURL(FONT_FILE).href;
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: 'Source Sans 3';
    src: url('${fontUrl}') format('woff2');
    font-weight: 200 900;
  }
  html, body { margin: 0; background: transparent; }
  body {
    width: ${ICON_SIZE_PX}px;
    height: ${ICON_SIZE_PX}px;
    display: grid;
    place-items: center;
  }
  .mark {
    width: ${MARK_SIZE_PX}px;
    height: ${MARK_SIZE_PX}px;
    border-radius: ${MARK_SIZE_PX * MARK_PROPORTIONS.cornerRadius}px;
    background: ${MARK_COLORS.square};
    color: ${MARK_COLORS.letter};
    display: grid;
    place-items: center;
    font-family: 'Source Sans 3';
    font-weight: ${MARK_PROPORTIONS.fontWeight};
    font-size: ${MARK_SIZE_PX * MARK_PROPORTIONS.fontSize}px;
    line-height: ${MARK_PROPORTIONS.lineHeight};
  }
</style>
</head>
<body><div class="mark">M</div></body>
</html>`;
}

/** Loads the mark in a hidden window and returns it as a PNG of `ICON_SIZE_PX`. */
async function renderMarkPng(): Promise<Buffer> {
  const htmlFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mosaic-icon-')), 'mark.html');
  fs.writeFileSync(htmlFile, buildMarkHtml());
  const win = new BrowserWindow({
    width: ICON_SIZE_PX,
    height: ICON_SIZE_PX,
    useContentSize: true,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: true },
  });
  try {
    await win.loadFile(htmlFile);
    const isFontLoaded: boolean = await win.webContents.executeJavaScript(
      `document.fonts.ready.then(() => document.fonts.check("700 100px 'Source Sans 3'"))`
    );
    if (!isFontLoaded) throw new Error(`Could not load the mark's font from ${FONT_FILE}`);
    const image = await win.webContents.capturePage();
    const { width } = image.getSize();
    const sized =
      width === ICON_SIZE_PX ? image : image.resize({ width: ICON_SIZE_PX, quality: 'best' });
    return sized.toPNG();
  } finally {
    win.destroy();
    fs.rmSync(path.dirname(htmlFile), { recursive: true, force: true });
  }
}

app.disableHardwareAcceleration();
void app.whenReady().then(async () => {
  try {
    fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
    fs.writeFileSync(OUTPUT_FILE, await renderMarkPng());
    console.log(`Wrote ${path.relative(ROOT, OUTPUT_FILE)}`);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    app.quit();
  }
});
