import type { Database } from 'better-sqlite3';
import { isRecord } from '@shared/resume/validateResume';
import {
  normalizeOllamaAddress,
  normalizeOpenAiCompatibleAddress,
} from '@shared/model-providers/serverAddress';
import { AGENT_SETTINGS_KEY } from '@shared/types/settingKeys';
import { getRendererSetting } from '../db/settings';
import type { ModelServers } from '../model-providers/createModelProvider';

/*
 * Reads and validates the assistant's saved settings at each run start, so every run uses the
 * current ones. The stored Zustand record has shape `{ state, version }`; its fields are
 * untrusted because they originate in the renderer. The model isn't read here, because the
 * page sends it with each run.
 */

const isContextTokens = (value: unknown): value is number | null =>
  value === null || (Number.isInteger(value) && (value as number) > 0);

function parseStoredState(stored: string | null): unknown {
  if (stored === null) return undefined;
  try {
    return (JSON.parse(stored) as { state?: unknown } | null)?.state;
  } catch {
    return undefined;
  }
}

/**
 * Returns the settings for the user's own servers, or null if the assistant is off. Settings
 * that are missing or invalid count as off.
 */
export function readServerSettings(db: Database): ModelServers | null {
  const state = parseStoredState(getRendererSetting(db, AGENT_SETTINGS_KEY));
  if (!isRecord(state) || state.enabled !== true) return null;
  const { ollamaContextTokens } = state;
  const address =
    typeof state.ollamaAddress === 'string' ? normalizeOllamaAddress(state.ollamaAddress) : null;
  const compatibleAddress =
    typeof state.openAiCompatibleAddress === 'string'
      ? normalizeOpenAiCompatibleAddress(state.openAiCompatibleAddress)
      : null;
  if (address === null || compatibleAddress === null || !isContextTokens(ollamaContextTokens)) {
    return null;
  }
  return {
    ollama: { address, contextTokens: ollamaContextTokens },
    openAiCompatible: { address: compatibleAddress },
  };
}
