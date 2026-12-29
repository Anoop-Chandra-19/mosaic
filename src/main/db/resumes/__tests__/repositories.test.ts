import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultResume } from '@shared/resume/defaultResume';
import type { ResumeData } from '@shared/types/resume';
import { ACTIVE_TEMPLATE_KEY } from '@shared/types/settingKeys';
import { openDatabase, type Database } from '../../connection';
import { readBootState } from '../../readBootState';
import {
  getMainSetting,
  getRendererSetting,
  removeMainSetting,
  removeRendererSetting,
  setMainSetting,
  setRendererSetting,
} from '../../settings';
import { readDraft, saveDraft } from '../drafts';
import {
  createTemplate,
  duplicateTemplate,
  duplicateVersion,
  getTemplate,
  listTemplates,
  openTemplate,
  removeTemplate,
  renameTemplate,
} from '../templates';
import { putBackVersion, removeVersion, renameVersion } from '../versionEdits';
import {
  getVersion,
  importIntoDraft,
  headVersion,
  listVersions,
  nameDraft,
  restoreVersion,
  snapshotAppliedSuggestions,
  snapshotDraft,
  snapshotEditedDraft,
} from '../versions';

let db: Database;

beforeEach(() => {
  db = openDatabase(':memory:');
});

afterEach(() => {
  db.close();
  vi.useRealTimers();
});

/** The example resume under another name, so documents are easy to tell apart. */
function resumeFor(name: string): ResumeData {
  const doc = createDefaultResume();
  doc.contact.name = name;
  return doc;
}

const isClean = (templateId: string) =>
  getTemplate(db, templateId).rev === headVersion(db, templateId)!.rev;

function countRows(table: string, templateId: string): number {
  return db
    .prepare(`select count(*) from ${table} where template_id = ?`)
    .pluck()
    .get(templateId) as number;
}

describe('readBootState', () => {
  it('opens a new install empty: no templates, no draft', () => {
    expect(readBootState(db)).toEqual({ settings: {}, templates: [], draft: null });
    expect(listTemplates(db)).toEqual([]);
  });

  it('reopens the template that was active', () => {
    createTemplate(db, 'First', resumeFor('First'));
    const other = createTemplate(db, 'Other', resumeFor('Other'));
    openTemplate(db, other.id);

    const state = readBootState(db);
    expect(state.templates.map((t) => t.name)).toEqual(['First', 'Other']);
    expect(state.draft).toEqual({ templateId: other.id, doc: resumeFor('Other'), rev: 0 });
  });

  it('sends the renderer its own settings and none of main’s', () => {
    setRendererSetting(db, 'renderer.ui', '{"a":1}');
    openTemplate(db, createTemplate(db, 'Only', resumeFor('Only')).id);

    expect(getMainSetting(db, ACTIVE_TEMPLATE_KEY)).not.toBeNull();
    expect(readBootState(db).settings).toEqual({ 'renderer.ui': '{"a":1}' });
  });

  it('opens empty again once every template is deleted', () => {
    const { id } = createTemplate(db, 'Only', resumeFor('Only'));
    openTemplate(db, id);
    removeTemplate(db, id);

    const state = readBootState(db);
    expect(state.templates).toEqual([]);
    expect(state.draft).toBeNull();
    expect(getMainSetting(db, ACTIVE_TEMPLATE_KEY)).toBeNull();
  });

  it('falls back to the most recently edited template when the active one is gone', () => {
    vi.useFakeTimers({ now: 1_000 });
    const first = createTemplate(db, 'First', resumeFor('First'));
    vi.setSystemTime(2_000);
    createTemplate(db, 'Second', resumeFor('Second'));
    vi.setSystemTime(3_000);
    saveDraft(db, first.id, resumeFor('First, edited'), 1);
    setMainSetting(db, ACTIVE_TEMPLATE_KEY, 'deleted-template');

    expect(readBootState(db).draft?.templateId).toBe(first.id);
    expect(getMainSetting(db, ACTIVE_TEMPLATE_KEY)).toBe(first.id);
  });
});

describe('settings', () => {
  it('sets, overwrites, and removes a key', () => {
    expect(getRendererSetting(db, 'renderer.ui')).toBeNull();
    setRendererSetting(db, 'renderer.ui', '{"a":1}');
    setRendererSetting(db, 'renderer.ui', '{"a":2}');
    expect(getRendererSetting(db, 'renderer.ui')).toBe('{"a":2}');
    removeRendererSetting(db, 'renderer.ui');
    expect(getRendererSetting(db, 'renderer.ui')).toBeNull();
  });
});

describe('drafts', () => {
  it('saves the document and the renderer rev in one write', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));

    saveDraft(db, id, resumeFor('B'), 3);

    expect(readDraft(db, id)).toEqual({ templateId: id, doc: resumeFor('B'), rev: 3 });
    expect(getTemplate(db, id).rev).toBe(3);
  });

  it('refuses a save older than the stored rev', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 5);

    expect(() => saveDraft(db, id, resumeFor('stale'), 4)).toThrow(
      expect.objectContaining({ code: 'stale-rev' })
    );
    expect(readDraft(db, id).doc).toEqual(resumeFor('B'));
  });

  it('refuses a save for a template that does not exist', () => {
    expect(() => saveDraft(db, 'missing', resumeFor('A'), 1)).toThrow(
      expect.objectContaining({ code: 'not-found' })
    );
  });
});

describe('versions', () => {
  it('is clean exactly when the template rev matches the head version', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    expect(isClean(id)).toBe(true);

    saveDraft(db, id, resumeFor('B'), 1);
    expect(isClean(id)).toBe(false);

    nameDraft(db, id, 'Sent to Fastly');
    expect(isClean(id)).toBe(true);
  });

  it('naming a dirty draft adds a named version after the head', () => {
    const { id, head } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 1);

    const named = nameDraft(db, id, 'Sent to Fastly');

    expect(named).toMatchObject({ kind: 'named', source: 'name', parentId: head.id, rev: 1 });
    expect(getVersion(db, named.id).doc).toEqual(resumeFor('B'));
    expect(listVersions(db, id).map((v) => v.id)).toEqual([named.id, head.id]);
  });

  it('naming a clean draft renames the head instead of adding a version', () => {
    const { id, head } = createTemplate(db, 'CV', resumeFor('A'));

    const named = nameDraft(db, id, 'Baseline');

    expect(named).toMatchObject({ id: head.id, kind: 'named', summary: 'Baseline' });
    expect(listVersions(db, id)).toEqual([named]);
  });

  it('keeps a draft whose content differs from the head at the same rev', () => {
    const { id, head } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 0);

    const named = nameDraft(db, id, 'Sent to Fastly');
    importIntoDraft(db, id, resumeFor('C'), 'pasted text', true);

    expect(named.id).not.toBe(head.id);
    expect(getVersion(db, named.id).doc).toEqual(resumeFor('B'));
    expect(listVersions(db, id).map((v) => getVersion(db, v.id).doc.contact.name)).toEqual([
      'C',
      'B',
      'A',
    ]);
  });

  it('treats edit-then-undo as clean when naming, and adopts the new rev', () => {
    const { id, head } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('A'), 2); // rev moved, content did not

    const named = nameDraft(db, id, 'Baseline');

    expect(named).toMatchObject({ id: head.id, rev: 2 });
    expect(listVersions(db, id)).toHaveLength(1);
    expect(isClean(id)).toBe(true);
  });

  it('an auto snapshot of a clean draft returns the head without a new row', () => {
    const { id, head } = createTemplate(db, 'CV', resumeFor('A'));

    expect(
      snapshotDraft(db, { templateId: id, source: 'before-import', summary: 'Before import' })
    ).toEqual(head);
    expect(listVersions(db, id)).toHaveLength(1);
  });

  it('an auto snapshot of a dirty draft keeps it as a version', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 1);

    const snap = snapshotDraft(db, {
      templateId: id,
      source: 'before-import',
      summary: 'Before import',
    });

    expect(snap).toMatchObject({ kind: 'auto', source: 'before-import', rev: 1 });
    expect(getVersion(db, snap.id).doc).toEqual(resumeFor('B'));
    expect(isClean(id)).toBe(true);
  });

  it('an auto snapshot of edit-then-undo keeps no row, and the draft is clean again', () => {
    const { id, head } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('A'), 4); // four steps out and back

    expect(snapshotEditedDraft(db, id, 'edit')).toMatchObject({ id: head.id, rev: 4 });
    expect(listVersions(db, id)).toHaveLength(1);
    expect(isClean(id)).toBe(true);
  });

  it('an auto snapshot while editing says what changed since the newest version', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    const edited = resumeFor('A');
    const experience = edited.sections.find((s) => s.kind === 'experience')!;
    experience.items[0].bullets[0].text = 'Shipped the thing, twice';

    saveDraft(db, id, edited, 1);
    const snap = snapshotEditedDraft(db, id, 'edit');

    expect(snap).toMatchObject({
      kind: 'auto',
      source: 'edit',
      rev: 1,
      summary: `Edited a bullet in ${experience.label}`,
      section: experience.label,
    });
    expect(getVersion(db, snap.id).doc).toEqual(edited);
    expect(listVersions(db, id)[0].section).toBe(experience.label);
    expect(isClean(id)).toBe(true);
  });

  it('a snapshot where editing stopped says so, rather than what changed', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 1);
    expect(snapshotEditedDraft(db, id, 'switched')).toMatchObject({
      source: 'switched',
      summary: 'Where you left it before switching templates',
      section: null,
    });

    saveDraft(db, id, resumeFor('C'), 2);
    expect(snapshotEditedDraft(db, id, 'closed')).toMatchObject({
      source: 'closed',
      summary: 'Where you left it',
    });
  });

  it('applied suggestions keep the summary they are given, and the section is what changed', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    const edited = resumeFor('A');
    const experience = edited.sections.find((s) => s.kind === 'experience')!;
    experience.items[0].bullets[0].text = 'Led the migration to Postgres';
    saveDraft(db, id, edited, 1);

    expect(snapshotAppliedSuggestions(db, id, '3 suggestions in Acme')).toMatchObject({
      kind: 'auto',
      source: 'assistant',
      summary: '3 suggestions in Acme',
      section: experience.label,
    });
    expect(isClean(id)).toBe(true);

    saveDraft(db, id, resumeFor('B'), 2);
    expect(snapshotAppliedSuggestions(db, id, 'Rewrite in Acme').summary).toBe('Rewrite in Acme');
    // Nothing changed since: the newest version already holds the draft.
    expect(snapshotAppliedSuggestions(db, id, 'Split in Acme').summary).toBe('Rewrite in Acme');
  });

  it('restore keeps unsaved edits, writes the draft, records the restore, and moves the rev', () => {
    const { id, head: created } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 1);
    nameDraft(db, id, 'B');
    saveDraft(db, id, resumeFor('C, unsaved'), 2);

    const draft = restoreVersion(db, id, created.id, true);

    expect(draft).toEqual({ templateId: id, doc: resumeFor('A'), rev: 3 });
    expect(readDraft(db, id)).toEqual(draft);
    const [restored, before] = listVersions(db, id);
    expect(before).toMatchObject({ kind: 'auto', source: 'before-restore', rev: 2 });
    expect(getVersion(db, before.id).doc).toEqual(resumeFor('C, unsaved'));
    expect(restored).toMatchObject({
      kind: 'auto',
      source: 'restore',
      rev: 3,
      parentId: created.id,
    });
    expect(isClean(id)).toBe(true);
  });

  it('restore can leave unsaved edits out of the history, and still records the restore', () => {
    const { id, head: created } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 1);
    const named = nameDraft(db, id, 'B');
    saveDraft(db, id, resumeFor('C, unsaved'), 2);

    restoreVersion(db, id, created.id, false);

    const [restored, ...rest] = listVersions(db, id);
    expect(rest.map((v) => v.id)).toEqual([named.id, created.id]);
    expect(restored).toMatchObject({ source: 'restore', parentId: created.id, rev: 3 });
    expect(isClean(id)).toBe(true);
  });

  it('restoring the version a clean draft already matches changes nothing', () => {
    const { id, head } = createTemplate(db, 'CV', resumeFor('A'));

    expect(restoreVersion(db, id, head.id, true)).toEqual(readDraft(db, id));
    expect(listVersions(db, id)).toHaveLength(1);
    expect(getTemplate(db, id).rev).toBe(0);
  });

  it('restoring an older version the draft already matches changes nothing either', () => {
    const { id, head: created } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 1);
    nameDraft(db, id, 'B');
    saveDraft(db, id, resumeFor('A'), 2);

    expect(restoreVersion(db, id, created.id, true)).toEqual(readDraft(db, id));
    expect(listVersions(db, id)).toHaveLength(2);
    expect(getTemplate(db, id).rev).toBe(2);
  });

  it('will not restore a version from another template', () => {
    const a = createTemplate(db, 'A', resumeFor('A'));
    const b = createTemplate(db, 'B', resumeFor('B'));

    expect(() => restoreVersion(db, a.id, b.head.id, true)).toThrow(
      expect.objectContaining({ code: 'not-found' })
    );
    expect(readDraft(db, a.id).doc).toEqual(resumeFor('A'));
  });

  it('importing over a dirty draft keeps it, then records the import', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('A, unsaved'), 4);

    const draft = importIntoDraft(db, id, resumeFor('From DOCX'), 'platform-resume.docx', true);

    expect(draft).toEqual({ templateId: id, doc: resumeFor('From DOCX'), rev: 5 });
    expect(readDraft(db, id)).toEqual(draft);
    const [imported, before] = listVersions(db, id);
    expect(before).toMatchObject({
      source: 'before-import',
      summary: 'Before importing platform-resume.docx',
      rev: 4,
    });
    expect(getVersion(db, before.id).doc).toEqual(resumeFor('A, unsaved'));
    expect(imported).toMatchObject({
      kind: 'auto',
      source: 'import',
      summary: 'Imported from platform-resume.docx',
      parentId: before.id,
      rev: 5,
    });
    expect(isClean(id)).toBe(true);
  });

  it('importing over a clean draft adds only the import', () => {
    const { id, head } = createTemplate(db, 'CV', resumeFor('A'));

    importIntoDraft(db, id, resumeFor('Pasted'), 'pasted text', true);

    const versions = listVersions(db, id);
    expect(versions.map((v) => v.summary)).toEqual(['Imported from pasted text', 'Created']);
    expect(versions[0].parentId).toBe(head.id);
  });

  it('an import left out of the history only replaces the draft', () => {
    const { id, head } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('A, unsaved'), 4);

    const draft = importIntoDraft(db, id, resumeFor('Pasted'), 'pasted text', false);

    expect(draft).toEqual({ templateId: id, doc: resumeFor('Pasted'), rev: 5 });
    expect(listVersions(db, id)).toEqual([head]);
    expect(isClean(id)).toBe(false);
  });
});

describe('revisions', () => {
  const MINUTE = 60_000;
  const label = (v: { number: number; revision: number }) =>
    v.revision ? `v${v.number}.${v.revision}` : `v${v.number}`;
  const labels = (templateId: string) => listVersions(db, templateId).map(label);

  /** A template with one editing snapshot after its first version: v2 is an open session. */
  function startSession() {
    vi.useFakeTimers({ now: Date.UTC(2026, 9, 10, 9) });
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 1);
    const first = snapshotEditedDraft(db, id, 'edit');
    return { id, first };
  }

  it('an edit within the session gap adds a revision, chained to the one before', () => {
    const { id, first } = startSession();
    vi.advanceTimersByTime(10 * MINUTE);
    saveDraft(db, id, resumeFor('C'), 2);

    const second = snapshotEditedDraft(db, id, 'edit');

    expect(second).toMatchObject({ number: first.number, revision: 1, parentId: first.id });
    expect(labels(id)).toEqual(['v2.1', 'v2', 'v1']);
    expect(headVersion(db, id)!.id).toBe(second.id);
    expect(isClean(id)).toBe(true);
  });

  it('a revision describes the whole session, from what its number started at', () => {
    const { id } = startSession();
    const edited = resumeFor('B');
    const experience = edited.sections.find((s) => s.kind === 'experience')!;
    experience.items[0].bullets[0].text = 'Shipped the thing, twice';
    saveDraft(db, id, edited, 2);

    // Against v1 ("A"), the session renamed the contact and edited a bullet.
    const second = snapshotEditedDraft(db, id, 'edit');
    expect(second.revision).toBe(1);
    expect(second.summary).not.toBe(`Edited a bullet in ${experience.label}`);
  });

  it('an edit after the session gap starts a new number', () => {
    const { id } = startSession();
    vi.advanceTimersByTime(45 * MINUTE);
    saveDraft(db, id, resumeFor('C'), 2);

    expect(snapshotEditedDraft(db, id, 'edit')).toMatchObject({ number: 3, revision: 0 });
  });

  it('switching template closes the session as its last revision, and the next edit starts anew', () => {
    const { id } = startSession();
    saveDraft(db, id, resumeFor('C'), 2);
    expect(snapshotEditedDraft(db, id, 'switched')).toMatchObject({ number: 2, revision: 1 });

    saveDraft(db, id, resumeFor('D'), 3);
    expect(snapshotEditedDraft(db, id, 'edit')).toMatchObject({ number: 3, revision: 0 });
  });

  it('the draft kept before a restore closes an open session', () => {
    const { id } = startSession();
    saveDraft(db, id, resumeFor('C'), 2);

    restoreVersion(db, id, listVersions(db, id).at(-1)!.id, true);

    expect(listVersions(db, id).map((v) => [label(v), v.source])).toEqual([
      ['v3', 'restore'],
      ['v2.1', 'before-restore'],
      ['v2', 'edit'],
      ['v1', 'create'],
    ]);
  });

  it('automatic work never adds to a named version', () => {
    const { id } = startSession();
    nameDraft(db, id, 'Sent to Northwind'); // names v2 in place
    saveDraft(db, id, resumeFor('C'), 2);

    expect(snapshotEditedDraft(db, id, 'edit')).toMatchObject({ number: 3, revision: 0 });
  });

  it('naming can add to the user’s own newest version, which stays as it was', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 9, 10, 9) });
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 1);
    const sent = nameDraft(db, id, 'Sent to Northwind');
    vi.advanceTimersByTime(3 * 60 * MINUTE);
    saveDraft(db, id, resumeFor('B, typo fixed'), 2);

    const fixed = nameDraft(db, id, 'Sent to Northwind', 'add');

    expect(fixed).toMatchObject({ number: sent.number, revision: 1, kind: 'named' });
    expect(getVersion(db, sent.id).doc).toEqual(resumeFor('B'));
  });

  it('naming refuses to add to a version that isn’t the user’s own', () => {
    const { id, head } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 1);

    expect(() => nameDraft(db, id, 'Mine', 'add')).toThrow(
      expect.objectContaining({ code: 'stale-rev' })
    );
    expect(listVersions(db, id).map((v) => v.id)).toEqual([head.id]);
  });

  it('applied suggestions add to the assistant’s newest version only', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 1);
    expect(() => snapshotAppliedSuggestions(db, id, 'Rewrite', { mode: 'add' })).toThrow(
      expect.objectContaining({ code: 'stale-rev' })
    );

    const first = snapshotAppliedSuggestions(db, id, 'Rewrite');
    saveDraft(db, id, resumeFor('C'), 2);
    expect(snapshotAppliedSuggestions(db, id, 'Rewrite', { mode: 'add' })).toMatchObject({
      number: first.number,
      revision: 1,
      source: 'assistant',
    });

    saveDraft(db, id, resumeFor('D'), 3);
    expect(
      snapshotAppliedSuggestions(db, id, 'Rewrite', { mode: 'named', name: 'Tightened' })
    ).toMatchObject({ number: first.number + 1, kind: 'named', summary: 'Tightened' });
  });

  it('deleting an older number’s newest revision leaves the one before it as the latest', () => {
    const { id } = startSession();
    saveDraft(db, id, resumeFor('C'), 2);
    const second = snapshotEditedDraft(db, id, 'edit');
    saveDraft(db, id, resumeFor('D'), 3);
    nameDraft(db, id, 'Sent');

    removeVersion(db, second.id);

    expect(labels(id)).toEqual(['v3', 'v2', 'v1']);
    expect(listVersions(db, id)[0].parentId).toBe(listVersions(db, id)[1].id);
  });
});

describe('naming and deleting versions', () => {
  /** Created (v1), then B (v2), C (v3) and D (v4) named in turn. */
  function historyOfFour() {
    const { id, head } = createTemplate(db, 'CV', resumeFor('A'));
    const named = ['B', 'C', 'D'].map((name, index) => {
      saveDraft(db, id, resumeFor(name), index + 1);
      return nameDraft(db, id, name);
    });
    return { id, versions: [head, ...named] };
  }

  it('numbers versions from 1, and names any of them after the fact', () => {
    const { id, versions } = historyOfFour();
    expect(versions.map((v) => v.number)).toEqual([1, 2, 3, 4]);

    expect(renameVersion(db, versions[0].id, 'First')).toMatchObject({
      id: versions[0].id,
      kind: 'named',
      summary: 'First',
      number: 1,
    });
    expect(listVersions(db, id).at(-1)).toMatchObject({ kind: 'named', summary: 'First' });
    expect(() => renameVersion(db, 'missing', 'x')).toThrow(
      expect.objectContaining({ code: 'not-found' })
    );
  });

  it('deletes a version without renumbering the rest, and links its child past it', () => {
    const { id, versions } = historyOfFour();
    const [v1, v2, v3, v4] = versions;

    removeVersion(db, v2.id);

    const left = listVersions(db, id);
    expect(left.map((v) => v.number)).toEqual([4, 3, 1]);
    expect(left.find((v) => v.id === v3.id)?.parentId).toBe(v1.id);
    expect(getTemplate(db, id)).toMatchObject({ versionCount: 3, head: { id: v4.id } });
    expect(isClean(id)).toBe(true);
  });

  it('never deletes the newest version, which the draft is measured from', () => {
    const { id, versions } = historyOfFour();
    expect(() => removeVersion(db, versions[3].id)).toThrow(
      expect.objectContaining({ code: 'invalid-argument' })
    );
    expect(listVersions(db, id)).toHaveLength(4);
  });

  it('drops a deleted version’s document when nothing else holds it', () => {
    const { versions } = historyOfFour();
    const countDocs = () => db.prepare('select count(*) from docs').pluck().get() as number;
    expect(countDocs()).toBe(4);
    removeVersion(db, versions[1].id);
    expect(countDocs()).toBe(3);
  });

  it('puts a deleted version back as it was, with its number, place and child', () => {
    const { id, versions } = historyOfFour();
    const before = listVersions(db, id);

    removeVersion(db, versions[1].id);
    expect(putBackVersion(db, versions[1].id)).toEqual(before[2]);

    expect(listVersions(db, id)).toEqual(before);
    expect(getVersion(db, versions[1].id).doc).toEqual(resumeFor('B'));
    expect(() => putBackVersion(db, versions[1].id)).toThrow(
      expect.objectContaining({ code: 'not-found' })
    );
  });

  it('links a version put back to the nearest one before it that is still there', () => {
    const { id, versions } = historyOfFour();
    removeVersion(db, versions[2].id);
    removeVersion(db, versions[1].id);

    expect(putBackVersion(db, versions[2].id)).toMatchObject({ parentId: versions[0].id });
    expect(listVersions(db, id).map((v) => v.number)).toEqual([4, 3, 1]);
  });
});

describe('templates', () => {
  it('records where an imported template came from', () => {
    const { head } = createTemplate(db, 'Platform', resumeFor('A'), 'platform-resume.pdf');
    expect(head).toMatchObject({
      kind: 'auto',
      source: 'import',
      summary: 'Imported from platform-resume.pdf',
    });
  });

  it('renames without touching the document', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    renameTemplate(db, id, 'Backend CV');
    expect(getTemplate(db, id).name).toBe('Backend CV');
    expect(() => renameTemplate(db, 'missing', 'x')).toThrow(
      expect.objectContaining({ code: 'not-found' })
    );
  });

  it('duplicates the current draft, unsaved edits included, without the history', () => {
    const source = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, source.id, resumeFor('A, unsaved'), 1);
    nameDraft(db, source.id, 'v1');

    const copy = duplicateTemplate(db, source.id);

    expect(copy).toMatchObject({ name: 'CV (copy)', rev: 0, versionCount: 1 });
    expect(copy.head).toMatchObject({ source: 'duplicate', summary: 'Duplicated from "CV"' });
    expect(readDraft(db, copy.id).doc).toEqual(resumeFor('A, unsaved'));
    expect(listTemplates(db).map((t) => t.id)).toEqual([source.id, copy.id]);
  });

  it('duplicates one version from the history instead of the draft', () => {
    const source = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, source.id, resumeFor('B'), 1);
    const named = nameDraft(db, source.id, 'Sent to Striped');
    saveDraft(db, source.id, resumeFor('C, unsaved'), 2);

    const copy = duplicateVersion(db, named.id);

    expect(copy).toMatchObject({ name: 'CV (copy)', versionCount: 1 });
    expect(copy.head).toMatchObject({
      source: 'duplicate',
      summary: 'Duplicated from "CV", version "Sent to Striped"',
    });
    expect(readDraft(db, copy.id).doc).toEqual(resumeFor('B'));
    expect(() => duplicateVersion(db, 'missing')).toThrow(
      expect.objectContaining({ code: 'not-found' })
    );
  });

  it('deleting a template cascades to its draft and versions', () => {
    const keep = createTemplate(db, 'Keep', resumeFor('Keep'));
    const doomed = createTemplate(db, 'Doomed', resumeFor('Doomed'));
    saveDraft(db, doomed.id, resumeFor('Doomed 2'), 1);
    nameDraft(db, doomed.id, 'v2');
    openTemplate(db, doomed.id);

    removeTemplate(db, doomed.id);

    expect(listTemplates(db).map((t) => t.id)).toEqual([keep.id]);
    expect(countRows('drafts', doomed.id)).toBe(0);
    expect(countRows('versions', doomed.id)).toBe(0);
    expect(countRows('versions', keep.id)).toBe(1);
    expect(getMainSetting(db, ACTIVE_TEMPLATE_KEY)).toBeNull();
  });

  it('can delete the last template', () => {
    const { id } = createTemplate(db, 'Only', resumeFor('Only'));
    removeTemplate(db, id);
    expect(listTemplates(db)).toEqual([]);
    expect(() => removeTemplate(db, id)).toThrow(expect.objectContaining({ code: 'not-found' }));
  });

  it('opening a template remembers it as active', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    removeMainSetting(db, ACTIVE_TEMPLATE_KEY);
    expect(openTemplate(db, id).doc).toEqual(resumeFor('A'));
    expect(getMainSetting(db, ACTIVE_TEMPLATE_KEY)).toBe(id);
  });
});

describe('documents, stored once by hash', () => {
  const countDocs = () => db.prepare('select count(*) from docs').pluck().get() as number;

  it('a restore adds a version row but no document it already has', () => {
    const { id, head: created } = createTemplate(db, 'CV', resumeFor('A'));
    saveDraft(db, id, resumeFor('B'), 1);
    nameDraft(db, id, 'B');
    expect(countDocs()).toBe(2);

    restoreVersion(db, id, created.id, true);
    expect(listVersions(db, id)).toHaveLength(3);
    expect(countDocs()).toBe(2);
    expect(getVersion(db, listVersions(db, id)[0].id).doc).toEqual(resumeFor('A'));
  });

  it('is the same document whatever order its keys were written in', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    const reordered = Object.fromEntries(Object.entries(resumeFor('A')).reverse()) as ResumeData;
    saveDraft(db, id, reordered, 1);
    nameDraft(db, id, 'Same again');
    expect(countDocs()).toBe(1);
  });

  it('keeps a document while any template points at it, and drops it after', () => {
    const { id } = createTemplate(db, 'CV', resumeFor('A'));
    const copy = duplicateTemplate(db, id);
    expect(countDocs()).toBe(1);

    removeTemplate(db, id);
    expect(countDocs()).toBe(1);
    expect(getVersion(db, copy.head.id).doc).toEqual(resumeFor('A'));
    removeTemplate(db, copy.id);
    expect(countDocs()).toBe(0);
  });
});
