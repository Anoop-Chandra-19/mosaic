import type { Database } from 'better-sqlite3';
import {
  isRendererSettingKey,
  type MainSettingKey,
  type RendererSettingKey,
  type RendererSettings,
} from '@shared/types/settingKeys';

/*
 * Reads and writes the settings table, which stores a name and a value per row. Every name is
 * listed in `@shared/types/settingKeys.ts`, under main or the renderer, and each side has its
 * own functions here.
 */

function readValue(db: Database, key: string): string | null {
  const row = db
    .prepare<[string], { value: string }>('select value from settings where key = ?')
    .get(key);
  return row?.value ?? null;
}

function writeValue(db: Database, key: string, value: string): void {
  db.prepare(
    'insert into settings (key, value) values (?, ?) on conflict (key) do update set value = excluded.value'
  ).run(key, value);
}

function deleteValue(db: Database, key: string): void {
  db.prepare('delete from settings where key = ?').run(key);
}

export const getMainSetting = (db: Database, key: MainSettingKey): string | null =>
  readValue(db, key);

export const setMainSetting = (db: Database, key: MainSettingKey, value: string): void =>
  writeValue(db, key, value);

export const removeMainSetting = (db: Database, key: MainSettingKey): void => deleteValue(db, key);

export const getRendererSetting = (db: Database, key: RendererSettingKey): string | null =>
  readValue(db, key);

/** Saves a setting for the renderer. Main's own code only reads the renderer's settings. */
export const setRendererSetting = (db: Database, key: RendererSettingKey, value: string): void =>
  writeValue(db, key, value);

/** Removes a setting for the renderer. Main's own code only reads the renderer's settings. */
export const removeRendererSetting = (db: Database, key: RendererSettingKey): void =>
  deleteValue(db, key);

/** Returns the renderer's saved settings, and none of main's. */
export function listRendererSettings(db: Database): RendererSettings {
  const rows = db
    .prepare<[], { key: string; value: string }>('select key, value from settings')
    .all();
  const settings: RendererSettings = {};
  for (const { key, value } of rows) {
    if (isRendererSettingKey(key)) settings[key] = value;
  }
  return settings;
}
