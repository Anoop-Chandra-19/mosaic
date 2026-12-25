import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDefaultResume } from '@shared/resume/defaultResume';
import type { SuggestionChanges } from '@shared/types/suggestionStorage';
import { openDatabase, type Database } from '../../connection';
import { createConversation, deleteConversation } from '../../conversations/conversations';
import { startRun } from '../../conversations/runs';
import { exportBundle } from '../../resumes/bundle';
import { readDraft, saveDraft } from '../../resumes/drafts';
import { createTemplate, getTemplate, removeTemplate } from '../../resumes/templates';
import { nameDraft } from '../../resumes/versions';
import {
  listRunSuggestions,
  listSuggestions,
  markStopDecided,
  recordVersionSuggestions,
  saveDraftAndSuggestions,
  saveSuggestions,
} from '../suggestions';

let db: Database;
let templateId: string;
let conversationId: number;

beforeEach(() => {
  db = openDatabase(':memory:');
  templateId = createTemplate(db, 'Platform', createDefaultResume()).id;
  conversationId = createConversation(db, { provider: 'ollama', model: 'qwen3.5:9b' });
});

afterEach(() => db.close());

const body = (text: string) => JSON.stringify({ text });

const save = (changes: Partial<SuggestionChanges>, id = templateId) =>
  saveSuggestions(db, id, { saved: [], removedIds: [], ...changes });

const startTestRun = () =>
  startRun(db, { conversationId, templateId, provider: 'ollama', model: 'm' }).id;

const listIds = () => listSuggestions(db, templateId).suggestions.map(({ id }) => id);

const countRunRows = () => db.prepare('select count(*) from run_suggestions').pluck().get();

describe('saveSuggestions', () => {
  it('keeps the order suggestions were made in when an earlier one changes', () => {
    save({
      saved: [
        { id: 'p1', body: body('one') },
        { id: 'p2', body: body('two') },
      ],
    });
    save({
      saved: [
        { id: 'p3', body: body('three') },
        { id: 'p1', body: body('one, edited') },
      ],
    });
    expect(listSuggestions(db, templateId).suggestions).toEqual([
      { id: 'p1', templateId, body: body('one, edited') },
      { id: 'p2', templateId, body: body('two') },
      { id: 'p3', templateId, body: body('three') },
    ]);
  });

  it('changes neither the draft’s rev nor when the template was last edited', () => {
    const before = getTemplate(db, templateId);
    save({ saved: [{ id: 'p1', body: body('one') }] });
    expect(getTemplate(db, templateId)).toEqual(before);
  });

  it('refuses a suggestion of another template, and writes nothing', () => {
    const other = createTemplate(db, 'Research', createDefaultResume()).id;
    save({ saved: [{ id: 'p1', body: body('one') }] });
    expect(() =>
      save(
        {
          saved: [
            { id: 'p2', body: body('two') },
            { id: 'p1', body: body('taken') },
          ],
        },
        other
      )
    ).toThrow(expect.objectContaining({ code: 'invalid-argument' }));
    expect(listSuggestions(db, other).suggestions).toEqual([]);
    expect(listSuggestions(db, templateId).suggestions[0].body).toBe(body('one'));
  });

  it('refuses a missing template', () => {
    expect(() => save({}, 'gone')).toThrow(expect.objectContaining({ code: 'not-found' }));
  });
});

describe('saveDraftAndSuggestions', () => {
  const applied: SuggestionChanges = {
    saved: [{ id: 'p1', body: body('applied') }],
    removedIds: [],
  };

  it('saves both', () => {
    const doc = createDefaultResume();
    doc.contact.name = 'Rowan Vale';
    saveDraftAndSuggestions(db, templateId, { doc, rev: 1 }, applied);
    expect(readDraft(db, templateId)).toMatchObject({ doc: { contact: doc.contact }, rev: 1 });
    expect(listIds()).toEqual(['p1']);
  });

  it('saves neither when the draft is refused as stale', () => {
    saveDraft(db, templateId, createDefaultResume(), 5);
    expect(() =>
      saveDraftAndSuggestions(db, templateId, { doc: createDefaultResume(), rev: 4 }, applied)
    ).toThrow(expect.objectContaining({ code: 'stale-rev' }));
    expect(listIds()).toEqual([]);
  });

  it('saves neither when a suggestion is refused', () => {
    const other = createTemplate(db, 'Research', createDefaultResume()).id;
    save({ saved: [{ id: 'p1', body: body('one') }] }, other);
    expect(() =>
      saveDraftAndSuggestions(db, templateId, { doc: createDefaultResume(), rev: 1 }, applied)
    ).toThrow(expect.objectContaining({ code: 'invalid-argument' }));
    expect(readDraft(db, templateId).rev).toBe(0);
  });
});

describe('listRunSuggestions', () => {
  it('returns what each run did, with suggestions from before it as they were', () => {
    const [first, second] = [startTestRun(), startTestRun()];
    save({
      saved: [{ id: 'p1', body: body('one') }],
      run: { runId: first, suggestions: [{ suggestionId: 'p1', before: null }] },
    });
    save({
      saved: [
        { id: 'p1', body: body('one, reworded') },
        { id: 'p2', body: body('two') },
      ],
      run: {
        runId: second,
        suggestions: [
          { suggestionId: 'p2', before: null },
          { suggestionId: 'p1', before: body('one') },
        ],
      },
    });
    markStopDecided(db, second);

    const records = listRunSuggestions(db, [first, second, startTestRun()]);
    expect(records.runs).toEqual([
      { runId: first, isStopDecided: false, suggestions: [{ suggestionId: 'p1', before: null }] },
      {
        runId: second,
        isStopDecided: true,
        suggestions: [
          { suggestionId: 'p2', before: null },
          { suggestionId: 'p1', before: body('one') },
        ],
      },
    ]);
    expect(records.templateIds).toEqual([templateId]);
  });

  it('keeps what a run did to one template when it goes on to another', () => {
    const otherId = createTemplate(db, 'Data', createDefaultResume()).id;
    const runId = startTestRun();
    const suggest = (id: string, to: string) =>
      save(
        {
          saved: [{ id, body: body(id) }],
          run: { runId, suggestions: [{ suggestionId: id, before: null }] },
        },
        to
      );
    suggest('p1', templateId);
    suggest('p2', otherId);

    const { runs, templateIds } = listRunSuggestions(db, [runId]);
    expect(runs[0].suggestions.map((each) => each.suggestionId).sort()).toEqual(['p1', 'p2']);
    expect([...templateIds].sort()).toEqual([templateId, otherId].sort());
  });

  it('still names a suggestion that was discarded, and drops one the run no longer has', () => {
    const runId = startTestRun();
    const made = (...ids: string[]) => ({
      runId,
      suggestions: ids.map((suggestionId) => ({ suggestionId, before: null })),
    });
    save({
      saved: [
        { id: 'p1', body: body('one') },
        { id: 'p2', body: body('two') },
      ],
      run: made('p1', 'p2'),
    });
    save({ removedIds: ['p2'], run: made('p1') });
    save({ removedIds: ['p1'] });

    const { runs } = listRunSuggestions(db, [runId]);
    expect(runs[0].suggestions).toEqual([{ suggestionId: 'p1', before: null }]);
    expect(listIds()).toEqual([]);
  });
});

describe('recordVersionSuggestions', () => {
  it('returns every suggestion of a version that holds one, oldest version first', () => {
    save({
      saved: [
        { id: 'p1', body: body('one') },
        { id: 'p2', body: body('two') },
      ],
    });
    const first = getTemplate(db, templateId).head.id;
    const doc = createDefaultResume();
    doc.contact.name = 'Rowan Vale';
    saveDraft(db, templateId, doc, 1);
    const second = nameDraft(db, templateId, 'Sent', 'new').id;
    recordVersionSuggestions(db, second, ['p2', 'p1']);
    recordVersionSuggestions(db, first, ['p1']);

    expect(listSuggestions(db, templateId).versions).toEqual([
      { versionId: first, suggestionIds: ['p1'] },
      { versionId: second, suggestionIds: ['p2', 'p1'] },
    ]);
  });

  it('refuses a missing version', () => {
    expect(() => recordVersionSuggestions(db, 'gone', ['p1'])).toThrow(
      expect.objectContaining({ code: 'not-found' })
    );
  });
});

describe('deleting', () => {
  const saveOneFromRun = () => {
    const runId = startTestRun();
    save({
      saved: [{ id: 'p1', body: body('one') }],
      run: { runId, suggestions: [{ suggestionId: 'p1', before: body('earlier') }] },
    });
    return runId;
  };

  it('keeps a conversation’s suggestions when the conversation is deleted', () => {
    saveOneFromRun();
    deleteConversation(db, conversationId);
    expect(listIds()).toEqual(['p1']);
    expect(countRunRows()).toBe(0);
  });

  it('saves a suggestion whose run was deleted, without the run', () => {
    const runId = startTestRun();
    deleteConversation(db, conversationId);
    save({
      saved: [{ id: 'p1', body: body('one') }],
      run: { runId, suggestions: [{ suggestionId: 'p1', before: null }] },
    });
    expect(listIds()).toEqual(['p1']);
    expect(countRunRows()).toBe(0);
  });

  it('deletes a template’s suggestions, and the earlier text runs kept, with it', () => {
    const runId = saveOneFromRun();
    removeTemplate(db, templateId);
    expect(listRunSuggestions(db, [runId])).toEqual({ runs: [], templateIds: [] });
    expect(countRunRows()).toBe(0);
  });
});

it('leaves suggestions out of a backup', () => {
  save({ saved: [{ id: 'p1', body: body('only in a suggestion') }] });
  expect(JSON.stringify(exportBundle(db))).not.toContain('only in a suggestion');
});
