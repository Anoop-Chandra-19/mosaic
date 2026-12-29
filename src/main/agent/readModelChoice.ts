import type { Database } from 'better-sqlite3';
import { isRecord } from '@shared/resume/validateResume';
import {
  normalizeOllamaAddress,
  normalizeOpenAiCompatibleAddress,
} from '@shared/model-providers/serverAddress';
import { AGENT_SETTINGS_KEY } from '@shared/types/settingKeys';
import { getRendererSetting } from '../db/settings';
import { isModelProviderId, type ModelChoice } from '../model-providers/createModelProvider';

/*
 * Reads and validates the renderer's saved model settings at each run start so every
 * caller uses the current selection. The stored Zustand record has shape `{ state, version }`;
 * its fields are untrusted because they originate in the renderer.
 */

const MAX_MODEL_NAME_LENGTH = 200;

const isModelName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= MAX_MODEL_NAME_LENGTH;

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

export type ModelChoiceRead =
  | { ok: true; choice: ModelChoice }
  | { ok: false; reason: 'assistantOff' | 'noModelChosen' };

const ASSISTANT_OFF: ModelChoiceRead = { ok: false, reason: 'assistantOff' };

/**
 * Returns the provider and model to use, or the reason a run can't start. Settings that are
 * missing or invalid count as `assistantOff`, except for the model, which the user may not have
 * chosen yet.
 */
export function readModelChoice(db: Database): ModelChoiceRead {
  const state = parseStoredState(getRendererSetting(db, AGENT_SETTINGS_KEY));
  if (!isRecord(state) || state.enabled !== true) return ASSISTANT_OFF;
  const { provider, modelsByProvider, ollamaContextTokens } = state;
  if (!isModelProviderId(provider) || !isRecord(modelsByProvider)) return ASSISTANT_OFF;
  const model = modelsByProvider[provider];
  if (!isModelName(model)) return { ok: false, reason: 'noModelChosen' };
  const address =
    typeof state.ollamaAddress === 'string' ? normalizeOllamaAddress(state.ollamaAddress) : null;
  const compatibleAddress =
    typeof state.openAiCompatibleAddress === 'string'
      ? normalizeOpenAiCompatibleAddress(state.openAiCompatibleAddress)
      : null;
  if (address === null || compatibleAddress === null || !isContextTokens(ollamaContextTokens)) {
    return ASSISTANT_OFF;
  }
  return {
    ok: true,
    choice: {
      provider,
      model,
      ollama: { address, contextTokens: ollamaContextTokens },
      openAiCompatible: { address: compatibleAddress },
    },
  };
}
