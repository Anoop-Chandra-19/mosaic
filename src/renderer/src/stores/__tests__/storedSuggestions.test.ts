import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeProposal, makeResume, rewrite } from '@/lib/proposals/__tests__/proposalFixtures';
import type { Proposal, ProposalChange } from '@/types/agentProposal';
import { createDefaultResume } from '@shared/resume/defaultResume';
import type { MosaicDb, MosaicDbBridge } from '@shared/types/dbBridge';
import { formatBundleText } from '@shared/vault/formatBundle';
// These tests use the real database code from main, with SQLite in memory and no IPC.
import { openDatabase, type Database } from '../../../../main/db/connection';
import { createConversation } from '../../../../main/db/conversations/conversations';
import { startRun } from '../../../../main/db/conversations/runs';
import { createDbHandlers, settle } from '../../../../main/ipc/dbHandlers';

const db = vi.hoisted(() => ({ current: undefined as MosaicDb | undefined }));
vi.mock('@/lib/services/mosaicDb', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/mosaicDb')>()),
  getDb: () => db.current,
}));

const { DbError, unwrapBridge } = await import('@/lib/services/mosaicDb');
const { useProposalStore } = await import('../proposalStore');
const { flushDraft, saveRunSuggestions, saveSuggestionsAsTheyChange, useResumeStore } =
  await import('../resumeStore');
const { useRunStore } = await import('../runStore');
const { forgetLoadedSuggestions, loadRunSuggestions, loadTemplateSuggestions } =
  await import('../suggestionLoading');
const { useTemplateStore } = await import('../templateStore');

let sqlite: Database;
let stopSaving: () => void;
let templateId: string;

/** A bridge that answers the way main does, straight from the handlers. */
function inProcessBridge(handlers: object): MosaicDbBridge {
  const wrap = (node: object): object =>
    Object.fromEntries(
      Object.entries(node).map(([key, value]) => [
        key,
        typeof value === 'function'
          ? async (...args: unknown[]) => settle(() => value(...args))
          : wrap(value),
      ])
    );
  return wrap(handlers) as MosaicDbBridge;
}

const proposalStore = () => useProposalStore.getState();
const listed = (id = templateId) => proposalStore().byTemplate[id] ?? [];
const listStored = async () => (await db.current!.suggestions.list(templateId)).suggestions;
const readStoredStatus = async () =>
  (await listStored()).map(({ body }) => (JSON.parse(body) as Proposal).status);

const suggest = (
  id: string,
  change: ProposalChange = rewrite('b1', 'Assisted', `Led ${id}`)
): Proposal => ({
  ...makeProposal(change, id),
  templateId,
  status: 'pending',
  keptVersionId: null,
});

const startTestRun = () => {
  const conversationId = createConversation(sqlite, { provider: 'ollama', model: 'm' });
  return startRun(sqlite, { conversationId, templateId, provider: 'ollama', model: 'm' }).id;
};

/** Clear what the renderer has in memory and open the template again, as a relaunch does. */
async function relaunch(): Promise<void> {
  await flushDraft();
  forgetLoadedSuggestions();
  useRunStore.setState({ decidedStopRunIds: [] });
  useResumeStore.getState().loadDraft(null);
  await useTemplateStore.getState().openTemplate(templateId);
}

beforeEach(async () => {
  sqlite = openDatabase(':memory:');
  db.current = unwrapBridge(inProcessBridge(createDbHandlers(sqlite)));
  useTemplateStore.getState().load([]);
  useResumeStore.getState().loadDraft(null);
  forgetLoadedSuggestions();
  stopSaving = saveSuggestionsAsTheyChange();
  await useTemplateStore.getState().createTemplate('Backend', makeResume());
  templateId = useResumeStore.getState().templateId!;
});

afterEach(async () => {
  vi.restoreAllMocks();
  stopSaving();
  await flushDraft();
  sqlite.close();
});

describe('suggestions after a relaunch', () => {
  it('are in the same order, with what the user did to them, and without the removed ones', async () => {
    proposalStore().setProposals(
      templateId,
      ['p1', 'p2', 'p3'].map((id) => suggest(id))
    );
    proposalStore().setStatus(templateId, ['p2'], 'rejected');
    proposalStore().removeProposals(templateId, ['p1']);
    const before = listed();

    await relaunch();

    expect(listed()).toEqual(before);
    expect(listed().map(({ id, status }) => [id, status])).toEqual([
      ['p2', 'rejected'],
      ['p3', 'pending'],
    ]);
  });

  it('still belong to the version that applying saved', async () => {
    proposalStore().setProposals(templateId, [suggest('p1')]);
    await flushDraft();
    const versionId = useTemplateStore.getState().templates[0].head.id;
    proposalStore().recordAppliedVersion(versionId, ['p1']);

    await relaunch();

    expect(proposalStore().idsByAppliedVersion).toEqual({ [versionId]: ['p1'] });
  });

  it('leave out one that can’t be read, and keep it in the database', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await db.current!.suggestions.save(templateId, {
      saved: [{ id: 'old', body: '{"shape":"from another version"}' }],
      removedIds: [],
    });
    proposalStore().setProposals(templateId, [suggest('p1')]);

    await relaunch();
    proposalStore().setStatus(templateId, ['p1'], 'rejected');
    await flushDraft();

    expect(listed().map(({ id }) => id)).toEqual(['p1']);
    expect((await listStored()).map(({ id }) => id)).toEqual(['old', 'p1']);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Skipped stored suggestion old'));
  });

  it('leave out a new section that a run never put anything in, and delete it', async () => {
    const emptySection = suggest('empty', {
      kind: 'section',
      afterSectionId: null,
      section: { kind: 'skills', layout: 'lines', label: 'Skills' },
      contents: null,
    });
    proposalStore().setProposals(templateId, [emptySection, suggest('p1')]);

    await relaunch();
    await flushDraft();

    expect(listed().map(({ id }) => id)).toEqual(['p1']);
    expect((await listStored()).map(({ id }) => id)).toEqual(['p1']);
  });
});

describe('saving suggestions with the draft', () => {
  const applyFirst = () => {
    proposalStore().setStatus(templateId, ['p1'], 'applied');
    useResumeStore.getState().applyDocument('apply a suggestion', createDefaultResume());
  };

  beforeEach(async () => {
    proposalStore().setProposals(templateId, [suggest('p1')]);
    await flushDraft();
  });

  it('writes an apply’s draft and suggestions in one call', async () => {
    const saveDraft = vi.spyOn(db.current!.drafts, 'save');
    const saveAlone = vi.spyOn(db.current!.suggestions, 'save');

    applyFirst();
    await Promise.resolve();
    await flushDraft();

    expect(saveDraft).toHaveBeenCalledTimes(1);
    expect(saveDraft.mock.calls[0][3]?.saved.map(({ id }) => id)).toEqual(['p1']);
    expect(saveAlone).not.toHaveBeenCalled();
    expect(await readStoredStatus()).toEqual(['applied']);
  });

  it('doesn’t store a suggestion as applied while its draft can’t be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(db.current!.drafts, 'save').mockRejectedValueOnce(new DbError('internal', 'full'));

    applyFirst();
    expect(await flushDraft()).toBe(false);
    expect(await readStoredStatus()).toEqual(['pending']);

    expect(await flushDraft()).toBe(true);
    expect(await readStoredStatus()).toEqual(['applied']);
  });

  it('saves the suggestions alone when main has a newer draft', async () => {
    vi.spyOn(db.current!.drafts, 'save').mockRejectedValueOnce(new DbError('stale-rev', 'older'));

    proposalStore().setStatus(templateId, ['p1'], 'rejected');
    useResumeStore.getState().setName('Rowan Hale');
    expect(await flushDraft()).toBe(true);

    expect(await readStoredStatus()).toEqual(['rejected']);
  });

  it('still saves the draft when main refuses its suggestions', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const refusal = new DbError('invalid-argument', 'too long');
    vi.spyOn(db.current!.drafts, 'save').mockRejectedValueOnce(refusal);
    vi.spyOn(db.current!.suggestions, 'save').mockRejectedValueOnce(refusal);

    proposalStore().setStatus(templateId, ['p1'], 'rejected');
    useResumeStore.getState().setName('Rowan Hale');

    expect(await flushDraft()).toBe(true);
    expect((await db.current!.drafts.get(templateId)).doc.contact.name).toBe('Rowan Hale');
  });

  it('doesn’t delete suggestions that are read after a save was queued', async () => {
    await flushDraft();
    forgetLoadedSuggestions();

    const saved = flushDraft();
    await loadTemplateSuggestions(templateId);
    await saved;

    expect((await listStored()).map(({ id }) => id)).toEqual(['p1']);
  });
});

describe('what a run suggested', () => {
  it('is read with the suggestions of a template that isn’t open', async () => {
    const runId = startTestRun();
    const earlier = suggest('p1', rewrite('b1', 'Assisted', 'Helped'));
    const madeByRun = suggest('p2');
    proposalStore().setProposals(templateId, [suggest('p1'), madeByRun]);
    await saveRunSuggestions(runId, new Set(['p1', 'p2']), new Map([['p1', earlier]]));
    useRunStore.getState().noteStopDecided(runId);
    await relaunch();
    await useTemplateStore.getState().createTemplate('Frontend', makeResume());
    forgetLoadedSuggestions();
    useRunStore.setState({ decidedStopRunIds: [] });

    await loadRunSuggestions([runId]);

    expect(listed().map(({ id }) => id)).toEqual(['p1', 'p2']);
    const { stagedIdsByRun, suggestionsBeforeRun, decidedStopRunIds } = useRunStore.getState();
    expect(stagedIdsByRun[runId]).toEqual(['p1', 'p2']);
    expect(suggestionsBeforeRun[runId]).toEqual([JSON.parse(JSON.stringify(earlier))]);
    expect(decidedStopRunIds).toEqual([runId]);
  });

  it('rejects when it can’t be stored', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(db.current!.suggestions, 'save').mockRejectedValue(new DbError('internal', 'full'));
    proposalStore().setProposals(templateId, [suggest('p1')]);

    await expect(saveRunSuggestions(startTestRun(), new Set(['p1']), new Map())).rejects.toThrow(
      'could not be saved'
    );
    vi.restoreAllMocks();
  });
});

it('clears suggestions when a backup replaces every template, even one with the same id', async () => {
  const backup = formatBundleText(await db.current!.bundle.export());
  proposalStore().setProposals(templateId, [suggest('p1')]);

  await useTemplateStore.getState().importBundle(backup, 'restore-all');
  await flushDraft();

  expect(useResumeStore.getState().templateId).toBe(templateId);
  expect(listed()).toEqual([]);
  expect(await listStored()).toEqual([]);
});
