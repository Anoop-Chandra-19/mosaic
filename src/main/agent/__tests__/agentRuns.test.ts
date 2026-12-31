import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RUN_LIMITS } from '@shared/agent/runLimitSettings';
import { createDefaultResume } from '@shared/resume/defaultResume';
import type {
  AgentRunEnvelope,
  AgentToolAnswer,
  AgentToolCall,
  RequestedModel,
} from '@shared/types/agentBridge';
import { AGENT_SETTINGS_KEY } from '@shared/types/settingKeys';
import { openDatabase, type Database } from '../../db/connection';
import { createConversation } from '../../db/conversations/conversations';
import { readConversationLog, readMessagePage } from '../../db/conversations/messages';
import { createTemplate } from '../../db/resumes/templates';
import { setRendererSetting } from '../../db/settings';
import {
  createAgentRuns,
  type AgentRuns,
  type AgentRunsNeeds,
  type KeyAnswer,
  type RunPage,
} from '../agentRuns';
import { callTool, DONE, hang, say, scriptedModel, type ScriptedReply } from './scriptedRun';

const OLLAMA_MODEL: RequestedModel = { provider: 'ollama', model: 'qwen3.5:9b' };

let db: Database;
let templateId: string;

const storeSettings = (state: Record<string, unknown>) =>
  setRendererSetting(
    db,
    AGENT_SETTINGS_KEY,
    JSON.stringify({
      state: {
        enabled: true,
        ollamaAddress: 'http://127.0.0.1:11434',
        ollamaContextTokens: null,
        openAiCompatibleAddress: 'http://127.0.0.1:8080',
        ...state,
      },
      version: 0,
    })
  );

beforeEach(() => {
  db = openDatabase(':memory:');
  templateId = createTemplate(db, 'Platform, general', createDefaultResume()).id;
  storeSettings({});
});

afterEach(() => db.close());

const answered = (content: string): AgentToolAnswer => ({
  ok: true,
  result: { content, isError: false, draft: { templateId, rev: 0 } },
});

interface Setup {
  replies: ScriptedReply[];
  noteKeyAnswer?: AgentRunsNeeds['noteKeyAnswer'];
  /** Omit to simulate a renderer that never answers tool calls. */
  answer?: (call: AgentToolCall, runs: AgentRuns) => void;
  toolAnswerMs?: number;
  /** Blocks provider creation until resolved, simulating a pending keychain prompt. */
  providerOpened?: Promise<void>;
}

function setUp({
  replies,
  noteKeyAnswer,
  answer,
  toolAnswerMs = RUN_LIMITS.toolAnswerMs,
  providerOpened,
}: Setup) {
  const model = scriptedModel(replies);
  const envelopes: AgentRunEnvelope[] = [];
  const runs = createAgentRuns({
    currentDb: () => db,
    createProvider: async (choice) => {
      await providerOpened;
      return choice.provider === 'ollama'
        ? { ok: true, modelProvider: model.provider }
        : { ok: false, reason: 'noApiKey' };
    },
    noteKeyAnswer,
    limits: { ...RUN_LIMITS, toolAnswerMs },
    wait: async () => {},
  });
  let hearEnd = () => {};
  const ended = new Promise<void>((resolve) => (hearEnd = resolve));
  const goneWatchers = new Set<() => void>();
  const page: RunPage = {
    sendEvent: (envelope) => {
      envelopes.push(envelope);
      if (envelope.event.type === 'runEnded') hearEnd();
    },
    sendToolCall: (call) => queueMicrotask(() => answer?.(call, runs)),
    watchGone: (onGone) => {
      goneWatchers.add(onGone);
      return () => goneWatchers.delete(onGone);
    },
  };
  const ask = (requested: RequestedModel | null = OLLAMA_MODEL) =>
    runs.start(page, {
      conversationId: null,
      text: 'Tighten my summary.',
      templateId,
      model: requested,
    });
  const reloadPage = () => goneWatchers.forEach((onGone) => onGone());
  return { runs, ask, ended, envelopes, reloadPage, goneWatchers, model };
}

describe('a run started from the page', () => {
  it.each<[string, ScriptedReply, KeyAnswer | null]>([
    [
      'a refused key',
      [{ type: 'error', error: { reason: 'keyRefused', message: 'Bad key', httpStatus: 401 } }],
      'refused',
    ],
    ['a finished run', [say('Done.'), DONE], 'worked'],
    ['a provider’s other refusal', [{ type: 'error', error: { reason: 'model-not-found' } }], null],
  ])('says what %s means for the key it started with', async (_, reply, expected) => {
    const noteKeyAnswer = vi.fn();
    const { ask, ended, runs } = setUp({ replies: [reply], noteKeyAnswer });
    await ask();
    await ended;
    await runs.stopAll();

    if (expected) {
      expect(noteKeyAnswer).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ provider: 'ollama' }),
        expected,
        expect.any(Number)
      );
    } else {
      expect(noteKeyAnswer).not.toHaveBeenCalled();
    }
  });

  it('runs to its end in a new conversation, its events numbered, its calls answered', async () => {
    const { ask, ended, envelopes } = setUp({
      replies: [
        [callTool('c1', 'read_document'), DONE],
        [say('Done.'), DONE],
      ],
      answer: (call, runs) => runs.answerTool(call.runId, call.callId, answered('Name: Ada')),
    });

    const start = await ask();
    expect(start).toEqual({ ok: true, conversationId: 1, runId: 1 });
    await ended;

    expect(envelopes.map(({ seq, event }) => `${seq} ${event.type}`)).toEqual([
      '1 stepStarted',
      '2 toolCall',
      '3 toolResult',
      '4 stepStarted',
      '5 textDelta',
      '6 runEnded',
    ]);
    expect(envelopes.every((envelope) => envelope.runId === 1)).toBe(true);
    expect(readConversationLog(db, 1).map((message) => message.body.type)).toEqual([
      'user',
      'assistant',
      'toolResults',
      'assistant',
    ]);
  });

  it('refuses a start while the assistant is off, no model is chosen, its provider refuses, or a run is starting or going', async () => {
    const { ask } = setUp({ replies: [hang] });
    storeSettings({ enabled: false });
    expect(await ask()).toEqual({ ok: false, reason: 'assistantOff' });
    storeSettings({});
    expect(await ask(null)).toEqual({ ok: false, reason: 'noModelChosen' });
    expect(await ask({ provider: 'openai', model: 'gpt-5.6-terra' })).toEqual({
      ok: false,
      reason: 'noApiKey',
    });
    const first = ask();
    expect(await ask()).toEqual({ ok: false, reason: 'runInProgress' });
    expect(await first).toMatchObject({ ok: true });
    expect(await ask()).toEqual({ ok: false, reason: 'runInProgress' });
  });

  it('refuses a start still waiting for its provider when Erase stops everything', async () => {
    let openProvider = () => {};
    const providerOpened = new Promise<void>((resolve) => (openProvider = resolve));
    const { runs, ask, envelopes } = setUp({ replies: [hang], providerOpened });
    const start = ask();
    const stopped = runs.stopAll();
    openProvider();

    expect(await start).toEqual({ ok: false, reason: 'assistantOff' });
    await stopped;
    expect(envelopes).toEqual([]);
  });

  it('stops on Stop, and takes the next start once the end is stored', async () => {
    const { runs, ask, envelopes } = setUp({ replies: [hang, [say('Hi.'), DONE]] });
    const start = await ask();
    if (!start.ok) throw new Error('did not start');
    runs.stop(start.runId + 1);
    runs.stop(start.runId);
    await runs.stopAll();

    expect(envelopes.at(-1)?.event).toEqual({ type: 'runEnded', stopReason: 'cancelled' });
    expect(await ask()).toMatchObject({ ok: true, runId: 2 });
  });

  it('stops the run of a conversation being deleted, then deletes it', async () => {
    const { runs, ask, envelopes } = setUp({ replies: [hang] });
    const start = await ask();
    if (!start.ok) throw new Error('did not start');

    await runs.deleteConversation(start.conversationId);

    expect(envelopes.at(-1)?.event).toEqual({ type: 'runEnded', stopReason: 'cancelled' });
    expect(readMessagePage(db, start.conversationId, { limit: 10 })).toEqual([]);
  });

  it('leaves a run going when another conversation is deleted', async () => {
    const { runs, ask } = setUp({ replies: [[say('Hi.'), DONE], hang] });
    const first = await ask();
    if (!first.ok) throw new Error('did not start');
    await runs.deleteConversation(first.conversationId).catch(() => {});
    const second = await ask();
    if (!second.ok) throw new Error('did not start');
    const other = createConversation(db, { provider: 'ollama', model: 'qwen3.5:9b' });

    await runs.deleteConversation(other);

    expect(await ask()).toEqual({ ok: false, reason: 'runInProgress' });
    await runs.stopAll();
  });

  it('stops when its page reloads or closes, and stops watching the page once ended', async () => {
    const { runs, ask, envelopes, reloadPage, goneWatchers } = setUp({ replies: [hang] });
    await ask();
    expect(goneWatchers.size).toBe(1);
    reloadPage();
    await runs.stopAll();

    expect(envelopes.at(-1)?.event).toEqual({ type: 'runEnded', stopReason: 'cancelled' });
    expect(goneWatchers.size).toBe(0);
  });

  it('drops an answer that comes after the call’s deadline, and fails a call that threw', async () => {
    const late: AgentToolCall[] = [];
    const { runs, ask, ended } = setUp({
      replies: [
        [callTool('c1', 'read_document'), DONE],
        [callTool('c2', 'read_document'), DONE],
        [DONE],
      ],
      answer: (call) => {
        if (call.callId === 'c1') late.push(call);
        else runs.answerTool(call.runId, call.callId, { ok: false, message: 'Error: no view' });
      },
      toolAnswerMs: 5,
    });
    await ask();
    await ended;
    runs.answerTool(late[0].runId, late[0].callId, answered('Too late.'));

    const results = readConversationLog(db, 1).filter(({ body }) => body.type === 'toolResults');
    expect(results.map(({ body }) => body)).toEqual([
      {
        type: 'toolResults',
        results: [
          {
            callId: 'c1',
            content: 'The tool did not answer in time.',
            isError: true,
            checkName: 'timeout',
            durationMs: expect.any(Number),
            startedAt: expect.any(Number),
          },
        ],
      },
      {
        type: 'toolResults',
        results: [
          {
            callId: 'c2',
            content: 'The tool failed: Error: no view',
            isError: true,
            durationMs: expect.any(Number),
            startedAt: expect.any(Number),
          },
        ],
      },
    ]);
  });

  it('stores what a call was about and tells the page, but not the model', async () => {
    const target = { kind: 'version', version: 'v3' } as const;
    const { runs, ask, ended, envelopes, model } = setUp({
      replies: [[callTool('c1', 'read_newest_version'), DONE], [DONE]],
      answer: ({ runId, callId }) =>
        runs.answerTool(runId, callId, {
          ok: true,
          result: { content: 'Newest version: v3', isError: false, draft: null, target },
        }),
    });
    await ask();
    await ended;

    const [stored] = readConversationLog(db, 1).filter(({ body }) => body.type === 'toolResults');
    expect(stored.body).toEqual({
      type: 'toolResults',
      results: [
        {
          callId: 'c1',
          content: 'Newest version: v3',
          target,
          durationMs: expect.any(Number),
          startedAt: expect.any(Number),
        },
      ],
    });
    expect(envelopes.map(({ event }) => event)).toContainEqual({
      type: 'toolResult',
      callId: 'c1',
      isError: false,
      target,
      durationMs: expect.any(Number),
      startedAt: expect.any(Number),
    });
    expect(readMessagePage(db, 1, { limit: 50 }).map(({ body }) => body)).toContainEqual({
      type: 'toolResults',
      results: [
        {
          callId: 'c1',
          isError: undefined,
          target,
          durationMs: expect.any(Number),
          startedAt: expect.any(Number),
        },
      ],
    });
    expect(JSON.stringify(model.requests.at(-1)?.messages)).not.toContain('"target"');
  });

  it('tells the page a run ended when a fault in Mosaic ended it', async () => {
    const { ask, ended, envelopes } = setUp({ replies: [] });
    const report = vi.spyOn(console, 'error').mockImplementation(() => {});
    await ask();
    await ended;
    expect(envelopes.at(-1)?.event).toEqual({ type: 'runEnded', stopReason: 'appFault' });
    expect(report).toHaveBeenCalledOnce();
    report.mockRestore();
  });
});
