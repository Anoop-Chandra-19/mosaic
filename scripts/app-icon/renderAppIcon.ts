import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, type NativeImage } from 'electron';

/*
 * This script renders the app icon to `assets/icon.png`. The icon is the M mark from the
 * top bar (`src/renderer/src/components/MosaicMark.tsx`), drawn large. electron-builder makes
 * the Windows .ico and macOS .icns files from this file, and the window uses it as its icon.
 * The script also writes the Linux icon set to `assets/icons/`, with one PNG for each
 * standard size, because Linux desktops choose an icon by size and some ignore icons larger
 * than 512px.
 *
 * Run `bun run icon` after changing the mark, then commit `assets/icon.png` and
 * `assets/icons/`.
 */

const ROOT = path.resolve(import.meta.dirname, '../..');
const FONT_FILE = path.join(
  ROOT,
  'src/renderer/public/fonts/source-sans-3/SourceSans3-Upright.woff2'
);
const OUTPUT_FILE = path.join(ROOT, 'assets/icon.png');
const LINUX_ICONS_FOLDER = path.join(ROOT, 'assets/icons');

/** The PNG's size. electron-builder needs at least 512px; 1024px covers every platform. */
const ICON_SIZE_PX = 1024;
/** The sizes Linux icon themes use; electron-builder installs each as `<size>x<size>.png`. */
const LINUX_ICON_SIZES_PX = [16, 24, 32, 48, 64, 128, 256, 512];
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
    visibility: hidden;
  }
  /* Shown only once its font has loaded, so the next frame painted is the finished mark. */
  .mark.is-ready { visibility: visible; }
</style>
</head>
<body><div class="mark">M</div></body>
</html>`;
}

/** How long to wait for the shown mark to be painted before giving up. */
const PAINT_TIMEOUT_MS = 10_000;

/**
 * Shows the mark and returns the first frame the offscreen window paints after that. Since
 * Electron 45, `capturePage()` fails with "UnknownVizError", so the frame comes from the
 * `paint` event instead.
 */
function showMarkAndReadFrame(win: BrowserWindow): Promise<NativeImage> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      win.webContents.off('paint', handlePaint);
      reject(new Error(`The mark was not painted within ${PAINT_TIMEOUT_MS} ms`));
    }, PAINT_TIMEOUT_MS);
    function handlePaint(
      _event: Electron.Event,
      _dirtyRect: Electron.Rectangle,
      image: NativeImage
    ) {
      if (image.isEmpty()) return;
      clearTimeout(timeout);
      win.webContents.off('paint', handlePaint);
      resolve(image);
    }
    win.webContents.on('paint', handlePaint);
    void win.webContents.executeJavaScript(
      `document.querySelector('.mark').classList.add('is-ready')`
    );
  });
}

/** Loads the mark in a hidden window and returns it as an image of `ICON_SIZE_PX`. */
async function renderMarkImage(): Promise<NativeImage> {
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
    const image = await showMarkAndReadFrame(win);
    const { width } = image.getSize();
    return width === ICON_SIZE_PX ? image : image.resize({ width: ICON_SIZE_PX, quality: 'best' });
  } finally {
    win.destroy();
    fs.rmSync(path.dirname(htmlFile), { recursive: true, force: true });
  }
}

/** Replaces `assets/icons/` with the mark scaled to each of `LINUX_ICON_SIZES_PX`. */
function writeLinuxIcons(mark: NativeImage): void {
  fs.rmSync(LINUX_ICONS_FOLDER, { recursive: true, force: true });
  fs.mkdirSync(LINUX_ICONS_FOLDER, { recursive: true });
  for (const sizePx of LINUX_ICON_SIZES_PX) {
    const icon = mark.resize({ width: sizePx, height: sizePx, quality: 'best' });
    fs.writeFileSync(path.join(LINUX_ICONS_FOLDER, `${sizePx}x${sizePx}.png`), icon.toPNG());
  }
}

app.disableHardwareAcceleration();
void app.whenReady().then(async () => {
  try {
    const mark = await renderMarkImage();
    fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
    fs.writeFileSync(OUTPUT_FILE, mark.toPNG());
    console.log(`Wrote ${path.relative(ROOT, OUTPUT_FILE)}`);
    writeLinuxIcons(mark);
    console.log(`Wrote ${path.relative(ROOT, LINUX_ICONS_FOLDER)}/`);
    app.exit(0);
  } catch (error) {
    console.error(error);
    // Electron ignores `process.exitCode`, so a failure has to set the code here.
    app.exit(1);
  }
});
