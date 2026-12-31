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
  it('names the picked model and the run’s model when they differ', () => {
    expect(findModelChange({ provider: 'openrouter', model: 'openai/gpt-6' }, RUN)).toEqual({
      next: 'OpenRouter · gpt-6',
      runModel: 'claude sonnet-5',
      isRunning: false,
    });
  });

  it('counts the same model from another provider as a change', () => {
    const run = { ...RUN, model: { provider: 'openrouter', model: 'claude-sonnet-5' } };
    const picked = { provider: 'anthropic', model: 'claude-sonnet-5' } as const;
    expect(findModelChange(picked, run)?.next).toBe('Anthropic · claude sonnet-5');
  });

  it('finds no change without a pick, for the same model, or before the run’s model is known', () => {
    const picked = { provider: 'openai', model: 'gpt-6' } as const;
    expect(findModelChange(null, RUN)).toBeNull();
    expect(findModelChange({ provider: 'anthropic', model: 'claude-sonnet-5' }, RUN)).toBeNull();
    expect(findModelChange(picked, null)).toBeNull();
    expect(findModelChange(picked, { ...RUN, model: null })).toBeNull();
  });
});
