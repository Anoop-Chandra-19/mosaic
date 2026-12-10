import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_WINDOW_BUTTON_LAYOUT, NO_WINDOW_BUTTONS } from '@shared/window/windowButtonLayout';
import { detectLinuxDesktop, readDesktopButtonLayout } from '../readDesktopButtonLayout';

// Every setting command fails, as it does with no D-Bus session, so no test reads the real
// desktop's settings.
vi.mock('node:child_process', () => ({
  execFile: (
    _command: string,
    _args: string[],
    _options: object,
    callback: (error: Error) => void
  ) => callback(new Error('The test has no D-Bus session')),
}));

describe('detectLinuxDesktop', () => {
  it.each([
    ['niri', 'tiling'],
    ['sway', 'tiling'],
    ['Hyprland', 'tiling'],
    ['KDE', 'kde'],
    ['ubuntu:GNOME', 'other'],
    ['X-Cinnamon', 'cinnamon'],
  ])('reads %s as %s', (currentDesktop, desktop) => {
    expect(detectLinuxDesktop({ XDG_CURRENT_DESKTOP: currentDesktop })).toBe(desktop);
  });

  it('reads every desktop but a tiling compositor as other inside Flatpak', () => {
    const flatpak = { FLATPAK_ID: 'dev.anoopchandra.Mosaic' };
    expect(detectLinuxDesktop({ ...flatpak, XDG_CURRENT_DESKTOP: 'KDE' })).toBe('other');
    expect(detectLinuxDesktop({ ...flatpak, XDG_CURRENT_DESKTOP: 'niri' })).toBe('tiling');
  });
});

describe('readDesktopButtonLayout', () => {
  it('draws no window buttons on a tiling compositor', async () => {
    const layout = readDesktopButtonLayout(false, { XDG_CURRENT_DESKTOP: 'niri' });
    await expect(layout).resolves.toEqual(NO_WINDOW_BUTTONS);
  });

  it('reads the portal on a tiling compositor when the user always wants buttons', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    // The portal read fails here, so the layout is the default rather than none.
    const layout = readDesktopButtonLayout(true, { XDG_CURRENT_DESKTOP: 'niri' });
    await expect(layout).resolves.toEqual(DEFAULT_WINDOW_BUTTON_LAYOUT);
  });
});
