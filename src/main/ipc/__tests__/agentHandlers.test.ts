import { describe, expect, it, vi } from 'vitest';
import type { Database } from 'better-sqlite3';
import { MAX_AGENT_MESSAGE_LENGTH } from '@shared/types/agentBridge';
import type { AgentRuns, RunPage } from '../../agent/agentRuns';
import { createAgentHandlers } from '../agentHandlers';

function setUp() {
  const runs: AgentRuns = {
    start: vi.fn(async () => ({ ok: true as const, conversationId: 1, runId: 1 })),
    carryOn: vi.fn(async () => ({ ok: true as const, conversationId: 1, runId: 2 })),
    stop: vi.fn(),
    answerTool: vi.fn(),
    stopAll: vi.fn(async () => {}),
    deleteConversation: vi.fn(async () => {}),
  };
  const noDb = () => {
    throw new Error('not read in these tests');
  };
  return { runs, handlers: createAgentHandlers(runs, noDb as () => Database) };
}

const page: RunPage = { sendEvent: () => {}, sendToolCall: () => {}, watchGone: () => () => {} };

const answer = (result: unknown) => ({ ok: true, result });

describe('agent handlers', () => {
  it('refuse a conversation page or a delete that can’t be read', async () => {
    const { runs, handlers } = setUp();
    expect(() => handlers.readConversations({ limit: 0 })).toThrow('limit');
    expect(() => handlers.readConversations({ limit: 10, after: { id: 1 } })).toThrow(
      'lastActiveAt'
    );
    expect(() => handlers.readConversations({ limit: 10, after: { lastActiveAt: 1 } })).toThrow(
      'id'
    );
    await expect(handlers.deleteConversation('1')).rejects.toThrow('conversationId');
    expect(runs.deleteConversation).not.toHaveBeenCalled();
  });

  it('pass on what a call was about, and drop one that can’t be read', () => {
    const { runs, handlers } = setUp();
    const target = { kind: 'version', version: 'v3' };
    const result = { content: '', isError: false, draft: null };
    handlers.answerTool(2, 'c1', answer({ ...result, target }));
    handlers.answerTool(2, 'c2', answer({ ...result, target: { kind: 'toString' } }));

    expect(vi.mocked(runs.answerTool).mock.calls).toEqual([
      [2, 'c1', { ok: true, result: { ...result, target } }],
      [2, 'c2', { ok: true, result }],
    ]);
  });

  it('pass checked arguments on', () => {
    const { runs, handlers } = setUp();
    const model = { provider: 'openai', model: 'gpt-6' };
    handlers.start(page, { conversationId: null, text: 'Tighten it.', templateId: 't1', model });
    handlers.carryOn(page, { conversationId: 4, templateId: null, model: null });
    handlers.stop(2);
    handlers.answerTool(2, 'c1', answer({ content: '', isError: false, draft: null }));
    handlers.answerTool(2, 'c2', { ok: false, message: 'Error: no view' });

    expect(runs.start).toHaveBeenCalledWith(page, {
      conversationId: null,
      text: 'Tighten it.',
      templateId: 't1',
      model,
    });
    expect(runs.carryOn).toHaveBeenCalledWith(page, {
      conversationId: 4,
      templateId: null,
      model: null,
    });
    expect(runs.stop).toHaveBeenCalledWith(2);
    expect(vi.mocked(runs.answerTool).mock.calls).toEqual([
      [2, 'c1', { ok: true, result: { content: '', isError: false, draft: null } }],
      [2, 'c2', { ok: false, message: 'Error: no view' }],
    ]);
  });

  it.each<[string, (handlers: ReturnType<typeof setUp>['handlers']) => unknown]>([
    ['a start that isn’t an object', (h) => h.start(page, 'Tighten it.')],
    ['empty text', (h) => h.start(page, { conversationId: null, text: '  ', templateId: null })],
    [
      'a runaway paste',
      (h) =>
        h.start(page, {
          conversationId: null,
          text: 'x'.repeat(MAX_AGENT_MESSAGE_LENGTH + 1),
          templateId: null,
        }),
    ],
    [
      'a conversation id of 0',
      (h) => h.start(page, { conversationId: 0, text: 'Hi', templateId: null }),
    ],
    [
      'a template id that isn’t text',
      (h) => h.start(page, { conversationId: null, text: 'Hi', templateId: 7 }),
    ],
    [
      'carrying on with no conversation',
      (h) => h.carryOn(page, { conversationId: null, templateId: null }),
    ],
    ...[
      undefined,
      { provider: 'toString', model: 'gpt-6' },
      { provider: 'openai', model: ' ' },
    ].map((model): [string, (h: ReturnType<typeof setUp>['handlers']) => unknown] => [
      `the model ${JSON.stringify(model)}`,
      (h) => h.carryOn(page, { conversationId: 1, templateId: null, model }),
    ]),
    ['a run id as text', (h) => h.stop('2')],
    ['a page of 0 messages', (h) => h.readMessages(1, { limit: 0 })],
    ['a tool result’s message id as text', (h) => h.readToolResult('1', 'c1')],
    ['a tool result with no call id', (h) => h.readToolResult(1, '')],
    ['outdated reads of no conversation', (h) => h.readOutdatedReads(null, 't1')],
    ['outdated reads with a template id that isn’t text', (h) => h.readOutdatedReads(1, 7)],
    ['an answer that doesn’t say if the tool ran', (h) => h.answerTool(2, 'c1', { content: '' })],
    [
      'an answer without its error flag',
      (h) => h.answerTool(2, 'c1', answer({ content: '', draft: null })),
    ],
    [
      'an answer with a draft rev as text',
      (h) =>
        h.answerTool(
          2,
          'c1',
          answer({ content: '', isError: false, draft: { templateId: 't', rev: '1' } })
        ),
    ],
  ])('refuse %s', (_, call) => {
    const { runs, handlers } = setUp();
    expect(() => call(handlers)).toThrow();
    expect(runs.start).not.toHaveBeenCalled();
    expect(runs.answerTool).not.toHaveBeenCalled();
  });
});
