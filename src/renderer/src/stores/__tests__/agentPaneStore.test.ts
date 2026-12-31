import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TranscriptMessage } from '@shared/types/agentConversation';

// The settings store saves through the window, which these tests don't have.
vi.mock('@/lib/services/settingsStorage', () => ({
  settingsStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}));

const { useAgentSettingsStore } = await import('../agentSettingsStore');
const { useConversationStore } = await import('../conversationStore');
const { readLatestRun } = await import('../latestRun');
const { canUndoModelPick, pickModel, undoModelPick, useAgentPaneStore } =
  await import('../agentPaneStore');
const { useRunStore } = await import('../runStore');

const messageOfRun = (runId: number, model = 'claude-sonnet-5'): TranscriptMessage => ({
  id: runId,
  seq: runId,
  runId,
  runModel: { provider: 'anthropic', model },
  body: { type: 'user', text: 'Tighten my bullets' } as TranscriptMessage['body'],
  createdAt: 0,
});

const MODELS = { anthropic: 'claude-sonnet-5', openai: 'gpt-5' };

beforeEach(() => {
  useAgentSettingsStore.setState({ provider: 'anthropic', modelsByProvider: MODELS });
  useConversationStore.setState({
    conversationId: 1,
    messages: [messageOfRun(1)],
    hasNewer: false,
    lastRun: [],
  });
  useRunStore.setState({ live: null });
  useAgentPaneStore.setState({ modelPick: null });
});

const canUndo = () => {
  const run = readLatestRun();
  return (
    run !== null &&
    canUndoModelPick(
      useAgentPaneStore.getState().modelPick,
      run.runId,
      useAgentSettingsStore.getState()
    )
  );
};

describe('undoing a pick', () => {
  it('restores the choice from before the first pick, with every provider’s model', () => {
    pickModel('openai', 'gpt-6');
    pickModel('google', 'gemini-3-pro');
    expect(canUndo()).toBe(true);
    undoModelPick();
    expect(useAgentSettingsStore.getState()).toMatchObject({
      provider: 'anthropic',
      modelsByProvider: MODELS,
    });
    expect(canUndo()).toBe(false);
  });

  it('is not offered after picking the first model again, or before any run', () => {
    pickModel('openai', 'gpt-6');
    pickModel('anthropic', 'claude-sonnet-5');
    expect(canUndo()).toBe(false);

    useConversationStore.setState({ conversationId: null, messages: [] });
    pickModel('openai', 'gpt-6');
    expect(useAgentPaneStore.getState().modelPick).toBeNull();
  });

  it('ends when another run starts or Settings changes the model', () => {
    pickModel('openai', 'gpt-6');
    useConversationStore.setState({ messages: [messageOfRun(1), messageOfRun(2)] });
    expect(canUndo()).toBe(false);

    pickModel('openai', 'gpt-7');
    expect(canUndo()).toBe(true);
    useAgentSettingsStore.getState().setModelForActiveProvider('gpt-8');
    expect(canUndo()).toBe(false);
  });
});

describe('readLatestRun', () => {
  it('uses the live run, without a model until its first message is read', () => {
    useRunStore.getState().followRunEvent({
      conversationId: 1,
      runId: 2,
      seq: 1,
      event: { type: 'stepStarted', step: 1 },
    });
    expect(readLatestRun()).toEqual({ runId: 2, model: null, isRunning: true });
    useConversationStore.setState({ messages: [messageOfRun(1), messageOfRun(2, 'gpt-6')] });
    expect(readLatestRun()?.model?.model).toBe('gpt-6');
  });

  it('ignores a run in another conversation, and finds the newest run after scrolling back', () => {
    useRunStore.getState().followRunEvent({
      conversationId: 9,
      runId: 7,
      seq: 1,
      event: { type: 'stepStarted', step: 1 },
    });
    useConversationStore.setState({ hasNewer: true, lastRun: [messageOfRun(5)] });
    expect(readLatestRun()).toMatchObject({ runId: 5, isRunning: false });
  });
});
