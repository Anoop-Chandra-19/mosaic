import type { KeyedProvider } from './secrets';

/*
 * The name of every setting in the database's `settings` table. Each setting has one owner,
 * main or the renderer, and only the owner decides its value. A new setting is added here
 * first. The database is not encrypted, so no setting may hold a secret.
 *
 * The shape of each value is defined by the code that uses it.
 */

/*
 * Main's settings. Their names start with `app.`. The renderer is never sent them, and main
 * refuses to write them for it.
 */

/** The template the editor last had open. */
export const ACTIVE_TEMPLATE_KEY = 'app.activeTemplateId';

/** Which providers have a key in the keychain, and each key's dates. It never has a key in it. */
export const API_KEYS_KEY = 'app.apiKeys';

/** The backup schedule, and when it last wrote a backup. */
export const BACKUP_SCHEDULE_KEY = 'app.backupSchedule';

/** The most recent backup, scheduled or not. Settings shows it. */
export const LAST_BACKUP_KEY = 'app.lastBackup';

/** The last scheduled backup that failed. It is removed when a backup succeeds. */
export const BACKUP_FAILURE_KEY = 'app.backupFailure';

type ModelListKey = `app.modelLists.${KeyedProvider}`;

/** The last model list a provider returned for its API key. Each provider has its own setting. */
export const buildModelListKey = (provider: KeyedProvider): ModelListKey =>
  `app.modelLists.${provider}`;

export type MainSettingKey =
  | ModelListKey
  | typeof ACTIVE_TEMPLATE_KEY
  | typeof API_KEYS_KEY
  | typeof BACKUP_SCHEDULE_KEY
  | typeof LAST_BACKUP_KEY
  | typeof BACKUP_FAILURE_KEY;

/*
 * The renderer's settings. Their names start with `renderer.`. Main reads them, and writes
 * them only when the renderer asks.
 */

/** The interface settings. Main reads the theme and title bar from them to open the window. */
export const UI_SETTINGS_KEY = 'renderer.ui';

/** The assistant's settings. Main reads the provider and model from them when a run starts. */
export const AGENT_SETTINGS_KEY = 'renderer.agent';

/** Every setting the renderer may write. Main refuses any other name. */
export const RENDERER_SETTING_KEYS = [UI_SETTINGS_KEY, AGENT_SETTINGS_KEY] as const;

export type RendererSettingKey = (typeof RENDERER_SETTING_KEYS)[number];

/** The renderer's stored settings. A setting that was never saved is missing. */
export type RendererSettings = Partial<Record<RendererSettingKey, string>>;

export function isRendererSettingKey(key: unknown): key is RendererSettingKey {
  return (RENDERER_SETTING_KEYS as readonly unknown[]).includes(key);
}
