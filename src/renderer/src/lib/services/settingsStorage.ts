import type { StateStorage } from 'zustand/middleware';
import {
  isRendererSettingKey,
  type RendererSettingKey,
  type RendererSettings,
} from '@shared/types/settingKeys';
import { getDb } from './mosaicDb';

/*
 * Zustand's `persist` storage, on top of the database's `settings` table. Main sends the
 * renderer's settings at startup and this file caches them, so reads are synchronous and the
 * stores have their values before the first paint. A write updates the cache, then main saves
 * it. Nothing waits for the save.
 */

const settings = new Map<RendererSettingKey, string>();

/** Caches the settings main sent at startup. Call this before hydrating a store that uses them. */
export function seedSettings(stored: RendererSettings): void {
  settings.clear();
  for (const [key, value] of Object.entries(stored)) settings.set(checkSettingKey(key), value);
}

/** Zustand accepts any store name, so this refuses one that main would refuse to save. */
function checkSettingKey(key: string): RendererSettingKey {
  if (!isRendererSettingKey(key)) {
    throw new Error(`Expected a renderer setting from settingKeys.ts, received "${key}"`);
  }
  return key;
}

function reportFailure(key: string) {
  return (error: unknown) => console.error(`Could not save the "${key}" setting`, error);
}

export const settingsStorage: StateStorage = {
  getItem: (name) => settings.get(checkSettingKey(name)) ?? null,
  setItem: (name, value) => {
    const key = checkSettingKey(name);
    if (settings.get(key) === value) return;
    settings.set(key, value);
    getDb().settings.set(key, value).catch(reportFailure(key));
  },
  removeItem: (name) => {
    const key = checkSettingKey(name);
    if (!settings.delete(key)) return;
    getDb().settings.remove(key).catch(reportFailure(key));
  },
};
