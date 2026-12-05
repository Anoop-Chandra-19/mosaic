import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  DEFAULT_WINDOW_BUTTON_LAYOUT,
  parseWindowButtonLayout,
  type WindowButtonLayout,
} from '@shared/window/windowButtonLayout';
import { parseKdeButtonLayout } from './kdeButtonLayout';

/*
 * Reads where the Linux desktop puts its window buttons, so the ones Mosaic draws match it.
 * KDE keeps them in `kwinrc`. GNOME, and the desktops built on its settings, report them
 * through `gsettings`. On any other desktop, or when the read fails, Mosaic puts all three
 * buttons on the right.
 */

const runFile = promisify(execFile);

/** Mosaic waits this long for `gsettings`, then opens with the default layout. */
const GSETTINGS_TIMEOUT_MS = 1000;

export async function readDesktopButtonLayout(
  env: NodeJS.ProcessEnv = process.env
): Promise<WindowButtonLayout> {
  try {
    return isKdeDesktop(env) ? await readKdeButtonLayout(env) : await readGnomeButtonLayout();
  } catch (error) {
    console.warn('Could not read the desktop’s window button layout; using the default', error);
    return DEFAULT_WINDOW_BUTTON_LAYOUT;
  }
}

/** `XDG_CURRENT_DESKTOP` is a colon-separated list, such as `KDE` or `ubuntu:GNOME`. */
function isKdeDesktop(env: NodeJS.ProcessEnv): boolean {
  return (env.XDG_CURRENT_DESKTOP ?? '').split(':').includes('KDE');
}

async function readKdeButtonLayout(env: NodeJS.ProcessEnv): Promise<WindowButtonLayout> {
  const configFolder = env.XDG_CONFIG_HOME || join(homedir(), '.config');
  // A desktop that never changed its buttons has no kwinrc, and uses KDE's defaults.
  const kwinrcText = await readFile(join(configFolder, 'kwinrc'), 'utf8').catch(() => '');
  return parseKdeButtonLayout(kwinrcText);
}

/** `gsettings` answers with the value quoted, such as `'appmenu:minimize,maximize,close'`. */
async function readGnomeButtonLayout(): Promise<WindowButtonLayout> {
  const { stdout } = await runFile(
    'gsettings',
    ['get', 'org.gnome.desktop.wm.preferences', 'button-layout'],
    { timeout: GSETTINGS_TIMEOUT_MS }
  );
  return parseWindowButtonLayout(stdout.trim().replace(/^'|'$/g, ''));
}
