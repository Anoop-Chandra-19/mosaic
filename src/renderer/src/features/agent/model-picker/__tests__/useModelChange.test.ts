import { describe, expect, it, vi } from 'vitest';
import type { LatestRun } from '@/stores/latestRun';

// The stores this module imports save through the window, which these tests don't have.
vi.mock('@/lib/services/settingsStorage', () => ({
  settingsStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}));

const { findModelChange } = await import('../useModelChange');

const RUN: LatestRun = {
  runId: 1,
  model: { provider: 'anthropic', model: 'claude-sonnet-5' },
  isRunning: false,
};

describe('findModelChange', () => {
  it('names the next model and the run’s model when they differ', () => {
    const chosen = { provider: 'openrouter', model: 'openai/gpt-6' } as const;
    expect(findModelChange(chosen, RUN, true)).toEqual({
      next: 'OpenRouter · gpt-6',
      runModel: 'claude sonnet-5',
      isRunning: false,
      canUndo: true,
    });
  });

  it('counts the same model from another provider as a change', () => {
    const run = { ...RUN, model: { provider: 'openrouter', model: 'claude-sonnet-5' } };
    const chosen = { provider: 'anthropic', model: 'claude-sonnet-5' } as const;
    expect(findModelChange(chosen, run, false)?.next).toBe('Anthropic · claude sonnet-5');
  });

  it('finds no change for the same model, or when either model is unknown', () => {
    const chosen = { provider: 'openai', model: 'gpt-6' } as const;
    const same = { provider: 'anthropic', model: 'claude-sonnet-5' } as const;
    expect(findModelChange(same, RUN, false)).toBeNull();
    expect(findModelChange(chosen, null, false)).toBeNull();
    expect(findModelChange(chosen, { ...RUN, model: null }, false)).toBeNull();
    expect(findModelChange({ provider: 'openai', model: null }, RUN, false)).toBeNull();
  });
});
