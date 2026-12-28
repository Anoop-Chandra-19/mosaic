import { describe, expect, it, vi } from 'vitest';

const stored = vi.hoisted(() => ({ value: null as string | null }));

// The store's settings storage is the window's; here it holds one record.
vi.mock('@/lib/services/settingsStorage', () => ({
  settingsStorage: { getItem: () => stored.value, setItem: () => {}, removeItem: () => {} },
}));

const { findChosenModel, useAgentSettingsStore } = await import('../agentSettingsStore');

describe('stored agent settings', () => {
  it('starts with no model chosen for any provider', () => {
    const { modelsByProvider, provider } = useAgentSettingsStore.getInitialState();
    expect(modelsByProvider).toEqual({});
    expect(findChosenModel(modelsByProvider, provider)).toBeNull();
  });

  it('leaves out unknown providers and invalid models, and adds no models of its own', async () => {
    stored.value = JSON.stringify({
      state: {
        enabled: true,
        provider: 'gemini',
        modelsByProvider: { gemini: 'gemini-3.8-pro', openai: 'gpt-5.6-luna', anthropic: 7 },
      },
      version: 0,
    });

    await useAgentSettingsStore.persist.rehydrate();

    const state = useAgentSettingsStore.getState();
    expect(state.enabled).toBe(true);
    expect(state.provider).toBe('openai');
    expect(state.modelsByProvider).toEqual({ openai: 'gpt-5.6-luna' });
  });
});
