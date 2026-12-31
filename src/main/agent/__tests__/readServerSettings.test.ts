import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AGENT_SETTINGS_KEY } from '@shared/types/settingKeys';
import { openDatabase, type Database } from '../../db/connection';
import { setRendererSetting } from '../../db/settings';
import { readServerSettings } from '../readServerSettings';

let db: Database;

beforeEach(() => {
  db = openDatabase(':memory:');
});

afterEach(() => db.close());

const SETTINGS = {
  enabled: true,
  ollamaAddress: 'gpu-box',
  ollamaContextTokens: 32_768,
  openAiCompatibleAddress: 'gpu-box',
};

const store = (state: unknown) =>
  setRendererSetting(db, AGENT_SETTINGS_KEY, JSON.stringify({ state, version: 0 }));

describe('readServerSettings', () => {
  it('reads both servers, with their addresses written out', () => {
    store(SETTINGS);
    expect(readServerSettings(db)).toEqual({
      ollama: { address: 'http://gpu-box:11434', contextTokens: 32_768 },
      openAiCompatible: { address: 'http://gpu-box:8080' },
    });
  });

  it.each<[string, unknown]>([
    ['the assistant off', { ...SETTINGS, enabled: false }],
    ['an address that isn’t one', { ...SETTINGS, ollamaAddress: 'ftp://gpu-box' }],
    ['a server address that isn’t one', { ...SETTINGS, openAiCompatibleAddress: 'ftp://gpu-box' }],
    ['a window of 0 tokens', { ...SETTINGS, ollamaContextTokens: 0 }],
  ])('returns null with %s', (_, state) => {
    store(state);
    expect(readServerSettings(db)).toBeNull();
  });

  it('returns null with nothing stored, or settings that aren’t JSON', () => {
    expect(readServerSettings(db)).toBeNull();
    setRendererSetting(db, AGENT_SETTINGS_KEY, '{');
    expect(readServerSettings(db)).toBeNull();
  });
});
