import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OLLAMA_ADDRESS,
  DEFAULT_OPENAI_COMPATIBLE_ADDRESS,
} from '@shared/model-providers/serverAddress';
import { listSetUpProviders, type ProviderSetup } from '../listSetUpProviders';

const FRESH: ProviderSetup = {
  provider: 'openai',
  model: null,
  savedKeys: {},
  usedModels: [],
  ollamaAddress: DEFAULT_OLLAMA_ADDRESS,
  openAiCompatibleAddress: DEFAULT_OPENAI_COMPATIBLE_ADDRESS,
};
const KEY = { where: 'keychain' as const, savedAt: 1, checkedAt: null };

describe('listSetUpProviders', () => {
  it('lists nothing when Mosaic has only its defaults', () => {
    expect(listSetUpProviders(FRESH)).toEqual([]);
    expect(listSetUpProviders({ ...FRESH, provider: 'ollama' })).toEqual([]);
  });

  it('counts a provider that needs a key only while its key is saved', () => {
    const usedModels = [{ provider: 'anthropic' as const, model: 'claude-sonnet-5' }];
    expect(listSetUpProviders({ ...FRESH, model: 'gpt-6', usedModels })).toEqual([]);
    expect(listSetUpProviders({ ...FRESH, savedKeys: { google: KEY } })).toEqual(['google']);
  });

  it('counts a server that is in use, was used before, or has its own address', () => {
    expect(listSetUpProviders({ ...FRESH, provider: 'ollama', model: 'qwen3:14b' })).toEqual([
      'ollama',
    ]);
    const usedModels = [{ provider: 'ollama' as const, model: 'qwen3:14b' }];
    expect(listSetUpProviders({ ...FRESH, usedModels })).toEqual(['ollama']);
    const openAiCompatibleAddress = 'http://192.168.1.50:8080';
    expect(listSetUpProviders({ ...FRESH, openAiCompatibleAddress })).toEqual(['openaiCompatible']);
  });
});
