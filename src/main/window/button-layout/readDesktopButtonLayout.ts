import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  DEFAULT_WINDOW_BUTTON_LAYOUT,
  type WindowButtonLayout,
} from '@shared/window/windowButtonLayout';
import { parseCosmicButtonLayout } from './cosmicButtonLayout';
import { parseKdeButtonLayout } from './kdeButtonLayout';
import { parseQuotedButtonLayout } from './quotedButtonLayout';
import { parseXfceButtonLayout } from './xfceButtonLayout';

/*
 * This module reads which window buttons the Linux desktop shows on each side of a title bar.
 * Mosaic draws its own window buttons on Linux, and uses this layout so that they match the
 * other windows on the desktop.
 * - KDE, COSMIC, Cinnamon, MATE and Xfce each store the layout in their own settings. The
 *   Settings portal does not return these settings, so Mosaic reads them directly.
 * - On every other desktop, Mosaic reads GNOME's `button-layout` setting through the
 *   Settings portal.
 * - Inside Flatpak, Mosaic cannot read the desktop's settings files, so it reads from the
 *   Settings portal on every desktop. On the five desktops above, the portal often does not
 *   have the layout, and Mosaic then uses the default layout.
 * When a read fails, Mosaic shows minimise, maximise and close on the right.
 *
 * Other modules import only this file. This file chooses a reader for the desktop. Each
 * reader passes the setting's text to one of the parsers in this folder:
 * `kdeButtonLayout.ts`, `cosmicButtonLayout.ts`, `xfceButtonLayout.ts`, or
 * `quotedButtonLayout.ts`, which reads the GNOME-format text that `gsettings` and the
 * Settings portal print.
 */

type LinuxDesktop = 'kde' | 'cosmic' | 'cinnamon' | 'mate' | 'xfce' | 'other';

/** Each desktop sets its name in `XDG_CURRENT_DESKTOP`. Mosaic checks the names in this order. */
const DESKTOP_NAMES: [string, LinuxDesktop][] = [
  ['KDE', 'kde'],
  ['COSMIC', 'cosmic'],
  ['X-Cinnamon', 'cinnamon'],
  ['MATE', 'mate'],
  ['XFCE', 'xfce'],
];

const BUTTON_LAYOUT_READERS: Record<
  LinuxDesktop,
  (env: NodeJS.ProcessEnv) => Promise<WindowButtonLayout>
> = {
  kde: readKdeButtonLayout,
  cosmic: readCosmicButtonLayout,
  cinnamon: () => readGsettingsButtonLayout('org.cinnamon.desktop.wm.preferences'),
  mate: () => readGsettingsButtonLayout('org.mate.Marco.general'),
  xfce: readXfceButtonLayout,
  other: readPortalButtonLayout,
};

/** If a command that reads a setting runs longer than this, Mosaic uses the default layout. */
const COMMAND_TIMEOUT_MS = 1000;

const COSMIC_TOOLKIT_FOLDER = join('cosmic', 'com.system76.CosmicTk', 'v1');

const runFile = promisify(execFile);

export async function readDesktopButtonLayout(
  env: NodeJS.ProcessEnv = process.env
): Promise<WindowButtonLayout> {
  try {
    return await BUTTON_LAYOUT_READERS[detectLinuxDesktop(env)](env);
  } catch (error) {
    console.warn('Could not read the desktop’s window button layout; using the default', error);
    return DEFAULT_WINDOW_BUTTON_LAYOUT;
  }
}

/**
 * `XDG_CURRENT_DESKTOP` is a colon-separated list, such as `KDE` or `ubuntu:GNOME`. Flatpak
 * sets `FLATPAK_ID` for every app it runs. Inside Flatpak, this function returns `other` on
 * every desktop, because the Settings portal is the only setting Mosaic can read there.
 */
function detectLinuxDesktop(env: NodeJS.ProcessEnv): LinuxDesktop {
  if (env.FLATPAK_ID) return 'other';
  const desktops = (env.XDG_CURRENT_DESKTOP ?? '').split(':');
  const known = DESKTOP_NAMES.find(([name]) => desktops.includes(name));
  return known?.[1] ?? 'other';
}

function findConfigFolder(env: NodeJS.ProcessEnv): string {
  return env.XDG_CONFIG_HOME || join(homedir(), '.config');
}

/** Returns the file's text, or `undefined` when it can't be read. */
async function readOptionalFile(path: string): Promise<string | undefined> {
  return readFile(path, 'utf8').catch(() => undefined);
}

async function runSettingCommand(command: string, args: string[]): Promise<string> {
  const { stdout } = await runFile(command, args, { timeout: COMMAND_TIMEOUT_MS });
  return stdout;
}

async function readKdeButtonLayout(env: NodeJS.ProcessEnv): Promise<WindowButtonLayout> {
  // KDE writes kwinrc only after the user changes a setting. Without the file, KDE uses its
  // default buttons.
  const kwinrcText = await readOptionalFile(join(findConfigFolder(env), 'kwinrc'));
  return parseKdeButtonLayout(kwinrcText ?? '');
}

async function readCosmicButtonLayout(env: NodeJS.ProcessEnv): Promise<WindowButtonLayout> {
  const folder = join(findConfigFolder(env), COSMIC_TOOLKIT_FOLDER);
  const [showMinimizeText, showMaximizeText] = await Promise.all([
    readOptionalFile(join(folder, 'show_minimize')),
    readOptionalFile(join(folder, 'show_maximize')),
  ]);
  return parseCosmicButtonLayout({ showMinimizeText, showMaximizeText });
}

/** Cinnamon and MATE each store a `button-layout` setting in GNOME's format, in their own schema. */
async function readGsettingsButtonLayout(schema: string): Promise<WindowButtonLayout> {
  const output = await runSettingCommand('gsettings', ['get', schema, 'button-layout']);
  return parseQuotedButtonLayout(output, `gsettings ${schema}`);
}

/**
 * `xfconf-query` fails when the user never changed the setting. In that case xfwm4 uses its
 * default layout, so Mosaic uses the same default.
 */
async function readXfceButtonLayout(): Promise<WindowButtonLayout> {
  const layoutText = await runSettingCommand('xfconf-query', [
    '--channel=xfwm4',
    '--property=/general/button_layout',
  ]).catch(() => undefined);
  return parseXfceButtonLayout(layoutText);
}

async function readPortalButtonLayout(): Promise<WindowButtonLayout> {
  const output = await runSettingCommand('gdbus', [
    'call',
    '--session',
    '--dest=org.freedesktop.portal.Desktop',
    '--object-path=/org/freedesktop/portal/desktop',
    '--method=org.freedesktop.portal.Settings.Read',
    'org.gnome.desktop.wm.preferences',
    'button-layout',
  ]);
  return parseQuotedButtonLayout(output, 'the Settings portal');
}
