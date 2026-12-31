import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TranscriptMessage } from '@shared/types/agentConversation';

// The settings store saves through the window, which these tests don't have.
vi.mock('@/lib/services/settingsStorage', () => ({
  settingsStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}));

const { useAgentSettingsStore } = await import('../agentSettingsStore');
const { pickModel, undoModelPick, useAgentPaneStore } = await import('../agentPaneStore');
const { useConversationStore } = await import('../conversationStore');
const { readLatestRun } = await import('../latestRun');
const { readModelToSend } = await import('../nextModel');
const { useRunStore } = await import('../runStore');

const SONNET = { provider: 'anthropic', model: 'claude-sonnet-5' } as const;
const SAVED = { provider: 'openai', model: 'gpt-5' } as const;
const MODELS = { anthropic: 'claude-haiku-5', openai: 'gpt-5' };

const messageOfRun = (
  runId: number,
  runModel: { provider: string; model: string } = SONNET
): TranscriptMessage => ({
  id: runId,
  seq: runId,
  runId,
  runModel,
  body: { type: 'user', text: 'Tighten my bullets' } as TranscriptMessage['body'],
  createdAt: 0,
});

const showConversation = (conversationId: number | null, messages: TranscriptMessage[]) =>
  useConversationStore.setState({ conversationId, messages, hasNewer: false, lastRun: [] });

beforeEach(() => {
  useAgentSettingsStore.setState({ provider: 'openai', modelsByProvider: MODELS });
  useAgentPaneStore.setState({ modelPicks: {} });
  useRunStore.setState({ live: null });
  showConversation(1, [messageOfRun(1)]);
});

describe('the model for the next message', () => {
  it('is the one the conversation last used, and the saved one in a new conversation', () => {
    expect(readModelToSend()).toEqual(SONNET);
    showConversation(null, []);
    expect(readModelToSend()).toEqual(SAVED);
  });

  it('is found from the last run when the user has scrolled far back', () => {
    const last = messageOfRun(9, { provider: 'google', model: 'gemini-3-pro' });
    useConversationStore.setState({ hasNewer: true, lastRun: [last] });
    expect(readModelToSend()).toEqual({ provider: 'google', model: 'gemini-3-pro' });
  });

  it('is the saved one if the last run’s provider is one Mosaic doesn’t have', () => {
    showConversation(1, [messageOfRun(1, { provider: 'toString', model: 'x' })]);
    expect(readModelToSend()).toEqual(SAVED);
  });

  it('is null when no model is chosen', () => {
    showConversation(null, []);
    useAgentSettingsStore.setState({ modelsByProvider: {} });
    expect(readModelToSend()).toBeNull();
  });

  it('is a pick only in its own conversation, and in new ones', () => {
    const picked = { provider: 'google', model: 'gemini-3-pro' } as const;
    pickModel(picked.provider, picked.model);
    expect(readModelToSend()).toEqual(picked);
    showConversation(2, [messageOfRun(2)]);
    expect(readModelToSend()).toEqual(SONNET);
    showConversation(null, []);
    expect(readModelToSend()).toEqual(picked);
    showConversation(1, [messageOfRun(1)]);
    expect(readModelToSend()).toEqual(picked);
  });

  it('doesn’t change in a conversation when Settings changes', () => {
    useAgentSettingsStore.getState().chooseModel('google', 'gemini-3-pro');
    expect(readModelToSend()).toEqual(SONNET);
  });
});

describe('undoing a pick', () => {
  it('goes back to the conversation’s model, and to the saved choice from before the first pick', () => {
    pickModel('openai', 'gpt-6');
    pickModel('google', 'gemini-3-pro');
    undoModelPick();
    expect(readModelToSend()).toEqual(SONNET);
    expect(useAgentSettingsStore.getState()).toMatchObject({
      provider: 'openai',
      modelsByProvider: MODELS,
    });
  });

  it('restores the choice from before the newest pick once an earlier pick was sent', () => {
    pickModel('openai', 'gpt-6');
    const sent = messageOfRun(2, { provider: 'openai', model: 'gpt-6' });
    useConversationStore.setState({ messages: [messageOfRun(1), sent] });
    pickModel('google', 'gemini-3-pro');
    undoModelPick();
    expect(readModelToSend()).toEqual({ provider: 'openai', model: 'gpt-6' });
    expect(useAgentSettingsStore.getState().modelsByProvider.openai).toBe('gpt-6');
  });

  it('keeps a saved choice that was made in Settings after the pick', () => {
    pickModel('openai', 'gpt-6');
    useAgentSettingsStore.getState().chooseModel('google', 'gemini-3-pro');
    undoModelPick();
    expect(readModelToSend()).toEqual(SONNET);
    expect(useAgentSettingsStore.getState().provider).toBe('google');
  });

  it('isn’t needed after picking the run’s own model again', () => {
    pickModel('openai', 'gpt-6');
    pickModel(SONNET.provider, SONNET.model);
    expect(useAgentPaneStore.getState().modelPicks).toEqual({});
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
    expect(readModelToSend()).toEqual(SONNET);
    useConversationStore.setState({ messages: [messageOfRun(1), messageOfRun(2, SAVED)] });
    expect(readLatestRun()?.model).toEqual(SAVED);
  });

  it('ignores a run in another conversation', () => {
    useRunStore.getState().followRunEvent({
      conversationId: 9,
      runId: 7,
      seq: 1,
      event: { type: 'stepStarted', step: 1 },
    });
    expect(readLatestRun()).toMatchObject({ runId: 1, isRunning: false });
  });
});
