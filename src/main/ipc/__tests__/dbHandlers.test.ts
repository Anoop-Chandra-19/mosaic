import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultResume } from '@shared/resume/defaultResume';
import type { TemplateSummary } from '@shared/types/db';
import type { DbResult } from '@shared/types/dbBridge';
import { DB_METHODS } from '@shared/ipc/dbMethods';
import { openDatabase, type Database } from '../../db/connection';
import { createDbHandlers, handlerFor, settle, type Handlers } from '../dbHandlers';
import type { MosaicDb } from '@shared/types/dbBridge';
import type { MosaicBundle } from '@shared/types/bundle';
import { formatBundleText } from '@shared/vault/formatBundle';

let db: Database;
let handlers: Handlers<MosaicDb>;

beforeEach(() => {
  db = openDatabase(':memory:');
  handlers = createDbHandlers(db);
});

afterEach(() => {
  db.close();
  vi.restoreAllMocks();
});

/** A call as the renderer makes it: arguments straight off IPC, outcome as a DbResult. */
function call(method: (typeof DB_METHODS)[number], ...args: unknown[]): DbResult<unknown> {
  return settle(() => handlerFor(handlers, method)(...args));
}

function methodPaths(node: object, prefix = ''): string[] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'function' ? [prefix + key] : methodPaths(value, `${prefix}${key}.`)
  );
}

describe('db handlers', () => {
  it('answer exactly the methods the preload exposes', () => {
    expect(methodPaths(handlers).sort()).toEqual([...DB_METHODS].sort());
  });

  it('return values wrapped as a successful result', () => {
    const created = call('templates.create', 'Backend', createDefaultResume());
    expect(created).toMatchObject({ ok: true, value: { name: 'Backend', versionCount: 1 } });

    const { id } = (created as { value: TemplateSummary }).value;
    expect(call('templates.open', id)).toMatchObject({ ok: true, value: { templateId: id } });
  });

  it('keep the code of a refusal the UI can explain', () => {
    expect(call('templates.open', 'missing')).toMatchObject({ ok: false, code: 'not-found' });

    const { value } = call('templates.create', 'Backend', createDefaultResume()) as {
      value: TemplateSummary;
    };
    expect(call('drafts.save', value.id, createDefaultResume(), 3)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(call('drafts.save', value.id, createDefaultResume(), 2)).toMatchObject({
      ok: false,
      code: 'stale-rev',
    });
  });

  it('read a draft without opening its template', () => {
    const { value: first } = call('templates.create', 'Backend', createDefaultResume()) as {
      value: TemplateSummary;
    };
    const { value: second } = call('templates.create', 'Frontend', createDefaultResume()) as {
      value: TemplateSummary;
    };
    call('templates.open', second.id);
    const remembered = () =>
      db.prepare("select value from settings where key = 'app.activeTemplateId'").pluck().get();
    const before = remembered();

    expect(call('drafts.get', first.id)).toMatchObject({
      ok: true,
      value: { templateId: first.id },
    });
    expect(remembered()).toBe(before);
    expect(call('drafts.get', 'missing')).toMatchObject({ ok: false, code: 'not-found' });
  });

  it('check every argument before touching the database', () => {
    const doc = createDefaultResume();
    const refusals: [(typeof DB_METHODS)[number], ...unknown[]][] = [
      ['templates.create', '', doc],
      ['templates.create', '   ', doc],
      ['templates.create', 'x'.repeat(201), doc],
      ['templates.create', 'Backend', { ...doc, sections: 'none' }],
      ['templates.create', 'Backend', { ...doc, schemaVersion: 2 }],
      ['templates.create', 'Backend', { ...doc, schemaVersion: 0 }],
      ['templates.create', 'Backend', { ...doc, schemaVersion: 1.5 }],
      ['drafts.save', 'id', { ...doc, schemaVersion: 2 }, 1],
      ['templates.create', 'Backend', doc, 42],
      ['templates.rename', 7, 'Backend'],
      ['drafts.get', 7],
      ['drafts.save', 'id', doc, -1],
      ['drafts.save', 'id', doc, 1.5],
      ['drafts.save', 'id', doc, '2'],
      ['versions.snapshot', 'id'],
      ['versions.snapshot', 'id', 'quit'],
      ['versions.snapshotApplied', 'id', '', { mode: 'new' }],
      ['versions.snapshotApplied', 'id', 3, { mode: 'new' }],
      ['versions.snapshotApplied', 'id', 'Rewrite in Acme'],
      ['versions.snapshotApplied', 'id', 'Rewrite in Acme', { mode: 'amend' }],
      ['versions.snapshotApplied', 'id', 'Rewrite in Acme', { mode: 'named' }],
      ['versions.name', 'id', 'Sent'],
      ['versions.name', 'id', 'Sent', 'replace'],
      ['versions.restore', 'id', 'v1'],
      ['versions.restore', 'id', 'v1', 'yes'],
      ['drafts.importInto', 'id', doc, 'pasted text'],
      ['versions.rename', 'v1', ''],
      ['versions.remove', 7],
      ['versions.putBack', null],
      ['suggestions.list', 7],
      ['suggestions.listForRuns', 1],
      ['suggestions.listForRuns', ['1']],
      ['suggestions.markStopDecided', 0],
      ['suggestions.recordVersion', 'v1', ['p1', 'p1']],
      ['suggestions.save', 'id', undefined],
      ['suggestions.save', 'id', { saved: [] }],
      ['suggestions.save', 'id', { saved: [{ id: 'p1', body: 'not json' }], removedIds: [] }],
      ['suggestions.save', 'id', { saved: [{ id: 'p1', body: '[]' }], removedIds: [] }],
      ['suggestions.save', 'id', { saved: [], removedIds: [], run: { runId: 1 } }],
      [
        'suggestions.save',
        'id',
        { saved: [], removedIds: [], run: { runId: 1, suggestions: [{ suggestionId: 'p1' }] } },
      ],
      [
        'suggestions.save',
        'id',
        {
          saved: [],
          removedIds: [],
          run: {
            runId: 1,
            suggestions: [
              { suggestionId: 'p1', before: null },
              { suggestionId: 'p1', before: null },
            ],
          },
        },
      ],
      ['drafts.save', 'id', doc, 1, { saved: 'none', removedIds: [] }],
      ['settings.set', 'renderer.ui', { darkMode: true }],
      // The renderer may only write its own settings, which are listed by name.
      ['settings.set', 'renderer.unlisted', '{}'],
      ['settings.set', 'app.apiKeys', '{"location":"session","keychain":[]}'],
      ['settings.remove', 'app.activeTemplateId'],
      ['bundle.export', 'id'],
      ['bundle.export', [7]],
      ['bundle.import', { bundleVersion: 2, templates: [] }, 'as-new-template'],
      ['bundle.import', '{"bundleVersion":2,"templates":[]}', 'as-new-template'],
      ['bundle.import', 'not json', 'restore-all'],
    ];
    for (const [method, ...args] of refusals) {
      expect(call(method, ...args), `${method}(${JSON.stringify(args)})`).toMatchObject({
        ok: false,
        code: 'invalid-argument',
      });
    }
    expect(db.prepare('select count(*) from templates').pluck().get()).toBe(0);
  });

  it('save a draft with its suggestions, and list them', () => {
    const { value: template } = call('templates.create', 'Backend', createDefaultResume()) as {
      value: TemplateSummary;
    };
    const suggestion = { id: 'p1', body: '{"status":"applied"}' };
    const changes = { saved: [suggestion], removedIds: [] };
    expect(call('drafts.save', template.id, createDefaultResume(), 1, changes)).toMatchObject({
      ok: true,
    });
    expect(call('suggestions.list', template.id)).toEqual({
      ok: true,
      value: { suggestions: [{ ...suggestion, templateId: template.id }], versions: [] },
    });
  });

  it('carry a backup out as a bundle and back in from its text', () => {
    const { value: backend } = call('templates.create', 'Backend', createDefaultResume()) as {
      value: TemplateSummary;
    };
    const exported = call('bundle.export', [backend.id]) as { ok: true; value: MosaicBundle };
    expect(exported.value.templates.map((t) => t.template.name)).toEqual(['Backend']);

    const text = formatBundleText(exported.value);
    expect(call('bundle.import', text, 'as-new-template')).toMatchObject({ ok: true });
    expect(call('bundle.import', text, 'merge')).toMatchObject({
      ok: false,
      code: 'invalid-argument',
    });
    expect(db.prepare('select count(*) from templates').pluck().get()).toBe(2);

    // A restore puts the file's templates back under their own ids, and only those.
    expect(call('bundle.import', text, 'restore-all')).toEqual({
      ok: true,
      value: { templateIds: [backend.id] },
    });
    expect(call('bundle.export', ['missing'])).toMatchObject({ ok: false, code: 'not-found' });
  });

  it('refuse a restore with an ID nothing could use, keeping the templates there', () => {
    const { value: backend } = call('templates.create', 'Backend', createDefaultResume()) as {
      value: TemplateSummary;
    };
    const exported = call('bundle.export', [backend.id]) as { ok: true; value: MosaicBundle };
    const bundle = structuredClone(exported.value);
    bundle.templates[0].template.id = '';

    expect(call('bundle.import', formatBundleText(bundle), 'restore-all')).toMatchObject({
      ok: false,
      code: 'invalid-argument',
    });
    expect(db.prepare('select id from templates').pluck().all()).toEqual([backend.id]);
  });

  it('leave an optional argument out', () => {
    expect(call('templates.create', 'Backend', createDefaultResume(), undefined)).toMatchObject({
      ok: true,
      value: { head: { source: 'create' } },
    });
  });

  it('log an unexpected failure and report it as internal', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    db.close();

    expect(call('templates.list')).toMatchObject({ ok: false, code: 'internal' });
    expect(error).toHaveBeenCalled();
    db = openDatabase(':memory:');
  });
});
