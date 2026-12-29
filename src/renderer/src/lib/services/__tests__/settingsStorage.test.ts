import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  settings: {
    set: vi.fn<(key: string, value: string) => Promise<void>>(async () => {}),
    remove: vi.fn<(key: string) => Promise<void>>(async () => {}),
  },
}));
vi.mock('../mosaicDb', () => ({ getDb: () => db }));

const { seedSettings, settingsStorage } = await import('../settingsStorage');

beforeEach(() => {
  vi.clearAllMocks();
  seedSettings({ 'renderer.ui': '{"darkMode":true}' });
});

describe('settingsStorage', () => {
  it('reads what boot loaded, synchronously', () => {
    expect(settingsStorage.getItem('renderer.ui')).toBe('{"darkMode":true}');
    expect(settingsStorage.getItem('renderer.agent')).toBeNull();
  });

  it('writes through to the database and reads its own writes', () => {
    settingsStorage.setItem('renderer.ui', '{"darkMode":false}');

    expect(settingsStorage.getItem('renderer.ui')).toBe('{"darkMode":false}');
    expect(db.settings.set).toHaveBeenCalledWith('renderer.ui', '{"darkMode":false}');
  });

  it('skips writes that change nothing', () => {
    settingsStorage.setItem('renderer.ui', '{"darkMode":true}');
    settingsStorage.removeItem('renderer.agent');

    expect(db.settings.set).not.toHaveBeenCalled();
    expect(db.settings.remove).not.toHaveBeenCalled();
  });

  it('removes a setting', () => {
    settingsStorage.removeItem('renderer.ui');

    expect(settingsStorage.getItem('renderer.ui')).toBeNull();
    expect(db.settings.remove).toHaveBeenCalledWith('renderer.ui');
  });

  it('refuses a setting that is not listed as the renderer’s', () => {
    expect(() => settingsStorage.setItem('newSetting', '{}')).toThrow('received "newSetting"');
    expect(db.settings.set).not.toHaveBeenCalled();
  });

  it('logs a failed write instead of throwing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    db.settings.set.mockRejectedValueOnce(new Error('disk full'));

    settingsStorage.setItem('renderer.ui', '{}');
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    error.mockRestore();
  });
});
