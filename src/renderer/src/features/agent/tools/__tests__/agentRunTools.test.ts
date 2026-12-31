import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAgentSettingsStore } from '@/stores/agentSettingsStore';
import { useProposalStore } from '@/stores/proposalStore';
import { useResumeStore } from '@/stores/resumeStore';
import { useRunStore } from '@/stores/runStore';
import type { AgentToolResult } from '@shared/agent-tools/agentTools';
import type { AgentRunEnvelope, AgentStart, AgentToolCall } from '@shared/types/agentBridge';
import { readActiveVersion } from '@/lib/proposals/proposalVersions';
import { makeResume } from '@/lib/proposals/__tests__/proposalFixtures';
import { answerAgentToolCalls, askAgent, carryOnAgent } from '../agentRunTools';

let runTool: (call: AgentToolCall) => Promise<AgentToolResult>;
let follow: (envelope: AgentRunEnvelope) => void;
let finishStart: (start: AgentStart) => void;
let stopAnswering: () => void;

// The settings store saves through the window, which has no settings in these tests.
vi.mock('@/lib/services/settingsStorage', () => ({
  settingsStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}));

const saveSuggestions = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/mosaicDb', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/mosaicDb')>()),
  getDb: () => ({ suggestions: { save: saveSuggestions } }),
}));

beforeEach(() => {
  saveSuggestions.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal('window', {
    mosaic: {
      agent: {
        start: vi.fn(() => new Promise<AgentStart>((resolve) => (finishStart = resolve))),
        carryOn: vi.fn(() => new Promise<AgentStart>((resolve) => (finishStart = resolve))),
        onEvent: (given: typeof follow) => {
          follow = given;
          return () => {};
        },
        onToolCall: (given: typeof runTool) => {
          runTool = given;
          return () => {};
        },
      },
    },
  });
  useAgentSettingsStore.setState({ provider: 'openai', modelsByProvider: { openai: 'gpt-6' } });
  useProposalStore.setState({ byTemplate: {} });
  useResumeStore.getState().loadDraft({ templateId: 't1', doc: makeResume(), rev: 3 });
  stopAnswering = answerAgentToolCalls();
});

afterEach(() => {
  stopAnswering();
  vi.unstubAllGlobals();
});

const readCall = (runId: number): AgentToolCall => ({
  runId,
  callId: 'c1',
  name: 'read_document',
  args: {},
});

describe('the page’s side of a run', () => {
  it('answers the calls of a run asked for here, even one that comes before its id', async () => {
    const asked = askAgent('Tighten my bullets.');
    expect(window.mosaic.agent.start).toHaveBeenCalledWith({
      conversationId: null,
      text: 'Tighten my bullets.',
      templateId: 't1',
      model: { provider: 'openai', model: 'gpt-6' },
    });
    const early = runTool(readCall(4));
    finishStart({ ok: true, conversationId: 1, runId: 4 });
    await asked;

    expect(await early).toMatchObject({ isError: false, draft: { templateId: 't1', rev: 3 } });
    expect((await early).content).toContain('Rowan Vale');
  });

  it('fails a call from a run it didn’t ask for, or one that has ended', async () => {
    const asked = askAgent('Tighten my bullets.');
    finishStart({ ok: true, conversationId: 1, runId: 4 });
    await asked;
    await expect(runTool(readCall(9))).rejects.toThrow('Run 9 wasn’t asked for');

    follow({ conversationId: 1, runId: 4, seq: 3, event: { type: 'runEnded' } });
    await Promise.resolve();
    await expect(runTool(readCall(4))).rejects.toThrow('Run 4 wasn’t asked for');
  });

  it('keeps what a run left staged when it ends', async () => {
    const asked = askAgent('Tighten my bullets.');
    finishStart({ ok: true, conversationId: 1, runId: 4 });
    await asked;
    await runTool(readCall(4));
    await runTool({
      runId: 4,
      callId: 'c2',
      name: 'propose_rewrite',
      args: { id: 'b1', text: 'Led billing' },
    });

    follow({ conversationId: 1, runId: 4, seq: 5, event: { type: 'runEnded' } });
    await Promise.resolve();
    const staged = useProposalStore.getState().byTemplate.t1.map((proposal) => proposal.id);
    expect(staged).toHaveLength(1);
    expect(useRunStore.getState().stagedIdsByRun[4]).toEqual(staged);
  });

  it('saves a suggestion with its run before answering, and says so when it can’t', async () => {
    const asked = askAgent('Tighten my bullets.');
    finishStart({ ok: true, conversationId: 1, runId: 12 });
    await asked;
    await runTool(readCall(12));
    const rewrite = (text: string) =>
      runTool({ runId: 12, callId: 'c2', name: 'propose_rewrite', args: { id: 'b1', text } });

    expect(await rewrite('Led billing')).toMatchObject({ isError: false });
    const [{ id }] = useProposalStore.getState().byTemplate.t1;
    expect(saveSuggestions).toHaveBeenLastCalledWith(
      't1',
      expect.objectContaining({
        saved: [expect.objectContaining({ id })],
        run: { runId: 12, suggestions: [{ suggestionId: id, before: null }] },
      })
    );

    vi.spyOn(console, 'error').mockImplementation(() => {});
    saveSuggestions.mockRejectedValue(new Error('disk full'));
    const refused = await rewrite('Led the billing rework');
    expect(refused).toMatchObject({ isError: true });
    expect(refused.content).toContain('could not save this suggestion');
    vi.restoreAllMocks();
  });

  it('lets a follow-up ask or Send again suggest from the read before it, in its conversation only', async () => {
    const rewrite = (runId: number) =>
      runTool({
        runId,
        callId: 'c2',
        name: 'propose_rewrite',
        args: { id: 'b1', text: 'Led billing' },
      });
    const ask = async (conversationId: number, runId: number) => {
      const asked = askAgent('Tighten my bullets.', conversationId);
      finishStart({ ok: true, conversationId, runId });
      await asked;
    };
    const end = async (conversationId: number, runId: number) => {
      follow({ conversationId, runId, seq: 5, event: { type: 'runEnded' } });
      await Promise.resolve();
    };

    await ask(2, 6);
    await runTool(readCall(6));
    await end(2, 6);
    await ask(2, 7);
    expect(await rewrite(7)).toMatchObject({ isError: false });

    await ask(3, 8);
    expect(await rewrite(8)).toMatchObject({ isError: true });

    await end(2, 7);
    const carried = carryOnAgent(2);
    expect(window.mosaic.agent.carryOn).toHaveBeenCalledWith({
      conversationId: 2,
      templateId: 't1',
      model: { provider: 'openai', model: 'gpt-6' },
    });
    finishStart({ ok: true, conversationId: 2, runId: 9 });
    await carried;
    expect(await rewrite(9)).toMatchObject({ isError: false });
  });

  it('lets a follow-up ask rewrite a waiting suggestion’s text without reading again', async () => {
    const rewrite = (runId: number, text: string) =>
      runTool({ runId, callId: 'c2', name: 'propose_rewrite', args: { id: 'b1', text } });
    const ask = async (runId: number) => {
      const asked = askAgent('Tighten my bullets.', 5);
      finishStart({ ok: true, conversationId: 5, runId });
      await asked;
    };

    await ask(10);
    await runTool(readCall(10));
    await rewrite(10, 'Led billing');
    follow({ conversationId: 5, runId: 10, seq: 5, event: { type: 'runEnded' } });
    await Promise.resolve();

    await ask(11);
    await rewrite(11, 'Led the billing rework');

    const waiting = useProposalStore.getState().byTemplate.t1;
    expect(waiting.map((proposal) => readActiveVersion(proposal).change)).toMatchObject([
      { kind: 'rewrite', after: 'Led the billing rework' },
    ]);
  });
});
