import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AGENT_SETTINGS_KEY } from '@shared/types/settingKeys';
import { openDatabase, type Database } from '../../db/connection';
import { setRendererSetting } from '../../db/settings';
import { readModelChoice } from '../readModelChoice';

let db: Database;

beforeEach(() => {
  db = openDatabase(':memory:');
});

afterEach(() => db.close());

const SETTINGS = {
  enabled: true,
  provider: 'ollama',
  modelsByProvider: { ollama: 'qwen3.5:9b' },
  ollamaAddress: 'gpu-box',
  ollamaContextTokens: 32_768,
  openAiCompatibleAddress: 'http://127.0.0.1:8080',
};

const ASSISTANT_OFF = { ok: false, reason: 'assistantOff' };

const store = (state: unknown) =>
  setRendererSetting(db, AGENT_SETTINGS_KEY, JSON.stringify({ state, version: 0 }));

describe('readModelChoice', () => {
  it('reads what Settings chose, with the Ollama address written out', () => {
    store(SETTINGS);
    expect(readModelChoice(db)).toEqual({
      ok: true,
      choice: {
        provider: 'ollama',
        model: 'qwen3.5:9b',
        ollama: { address: 'http://gpu-box:11434', contextTokens: 32_768 },
        openAiCompatible: { address: 'http://127.0.0.1:8080' },
      },
    });
  });

  it('reads an OpenAI-compatible server’s model and address', () => {
    store({
      ...SETTINGS,
      provider: 'openaiCompatible',
      modelsByProvider: { openaiCompatible: 'local-model' },
      openAiCompatibleAddress: 'gpu-box',
    });
    expect(readModelChoice(db)).toMatchObject({
      choice: {
        provider: 'openaiCompatible',
        model: 'local-model',
        openAiCompatible: { address: 'http://gpu-box:8080' },
      },
    });
  });

  it.each<[string, unknown]>([
    ['the assistant off', { ...SETTINGS, enabled: false }],
    ['an unknown provider', { ...SETTINGS, provider: 'toString' }],
    ['an address that isn’t one', { ...SETTINGS, ollamaAddress: 'ftp://gpu-box' }],
    ['a server address that isn’t one', { ...SETTINGS, openAiCompatibleAddress: 'ftp://gpu-box' }],
    ['a window of 0 tokens', { ...SETTINGS, ollamaContextTokens: 0 }],
  ])('returns assistantOff with %s', (_, state) => {
    store(state);
    expect(readModelChoice(db)).toEqual(ASSISTANT_OFF);
  });

  it('returns assistantOff with nothing stored, or settings that aren’t JSON', () => {
    expect(readModelChoice(db)).toEqual(ASSISTANT_OFF);
    setRendererSetting(db, AGENT_SETTINGS_KEY, '{');
    expect(readModelChoice(db)).toEqual(ASSISTANT_OFF);
  });

  it.each([{}, { ollama: ' ' }, { openai: 'gpt-6-luna' }])(
    'returns noModelChosen when the provider in use has no model: %j',
    (modelsByProvider) => {
      store({ ...SETTINGS, modelsByProvider });
      expect(readModelChoice(db)).toEqual({ ok: false, reason: 'noModelChosen' });
    }
  );
});
