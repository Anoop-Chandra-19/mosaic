import type { Database } from 'better-sqlite3';
import type { ResumeData } from '@shared/types/resume';
import type {
  RunSuggestion,
  RunSuggestionRecords,
  RunSuggestions,
  StoredSuggestion,
  SuggestionChanges,
  SuggestionRecords,
  VersionSuggestions,
} from '@shared/types/suggestionStorage';
import { saveDraft } from '../resumes/drafts';
import { StorageError } from '../storageError';

/*
 * Stores the assistant's suggestions, with the runs that made or changed them and the
 * versions that hold them. A suggestion's body is JSON that the renderer writes and reads.
 * Nothing here interprets it.
 */

function hasRow(db: Database, table: 'templates' | 'runs' | 'versions', id: string | number) {
  return db.prepare(`select 1 from ${table} where id = ?`).get(id) !== undefined;
}

/** A new suggestion goes last. One already stored keeps its position. */
function writeSuggestions(
  db: Database,
  templateId: string,
  saved: SuggestionChanges['saved']
): void {
  const write = db.prepare(
    `insert into suggestions (id, template_id, position, body, updated_at)
     values (@id, @templateId,
             (select coalesce(max(position), 0) + 1 from suggestions where template_id = @templateId),
             @body, @now)
     on conflict (id) do update set body = excluded.body, updated_at = excluded.updated_at
      where template_id = excluded.template_id`
  );
  const now = Date.now();
  for (const { id, body } of saved) {
    const { changes } = write.run({ id, templateId, body, now });
    if (changes === 0) {
      throw new StorageError(
        'invalid-argument',
        `Suggestion ${id} does not belong to template ${templateId}`
      );
    }
  }
}

function replaceRunSuggestions(
  db: Database,
  templateId: string,
  { runId, suggestions }: { runId: number; suggestions: RunSuggestion[] }
): void {
  db.prepare('delete from run_suggestions where run_id = ?').run(runId);
  const insert = db.prepare(
    `insert into run_suggestions (run_id, suggestion_id, template_id, position, before)
     values (?, ?, ?, ?, ?)`
  );
  suggestions.forEach(({ suggestionId, before }, position) =>
    insert.run(runId, suggestionId, templateId, position, before)
  );
}

/** Writes changes to one template's suggestions, and what the run that made them has done. */
export function saveSuggestions(
  db: Database,
  templateId: string,
  { saved, removedIds, run }: SuggestionChanges
): void {
  db.transaction(() => {
    if (!hasRow(db, 'templates', templateId)) {
      throw new StorageError('not-found', `No template with id ${templateId}`);
    }
    const remove = db.prepare('delete from suggestions where id = ? and template_id = ?');
    for (const id of removedIds) remove.run(id, templateId);
    writeSuggestions(db, templateId, saved);
    // The run is gone when its conversation was deleted. Its suggestions still belong to the resume.
    if (run && hasRow(db, 'runs', run.runId)) replaceRunSuggestions(db, templateId, run);
  })();
}

/**
 * Saves the draft and its suggestions in one transaction. Applying a suggestion changes
 * both, so storing only one could lose the suggestion or offer it again.
 */
export function saveDraftAndSuggestions(
  db: Database,
  templateId: string,
  draft: { doc: ResumeData; rev: number },
  changes: SuggestionChanges
): void {
  db.transaction(() => {
    saveDraft(db, templateId, draft.doc, draft.rev);
    saveSuggestions(db, templateId, changes);
  })();
}

/** Records which suggestions a version holds, replacing what was recorded for it. */
export function recordVersionSuggestions(
  db: Database,
  versionId: string,
  suggestionIds: string[]
): void {
  db.transaction(() => {
    if (!hasRow(db, 'versions', versionId)) {
      throw new StorageError('not-found', `No version with id ${versionId}`);
    }
    db.prepare('delete from version_suggestions where version_id = ?').run(versionId);
    const insert = db.prepare(
      'insert into version_suggestions (version_id, suggestion_id, position) values (?, ?, ?)'
    );
    suggestionIds.forEach((id, position) => insert.run(versionId, id, position));
  })();
}

/** Remembers that the user chose what to do with the suggestions of a run they stopped. */
export function markStopDecided(db: Database, runId: number): void {
  const { changes } = db.prepare('update runs set is_stop_decided = 1 where id = ?').run(runId);
  if (changes === 0) throw new StorageError('not-found', `No run with id ${runId}`);
}

/** Every suggestion of the versions that hold any of these, oldest version first. */
function readVersionsHolding(db: Database, suggestionIds: string[]): VersionSuggestions[] {
  const rows = db
    .prepare<[string], { versionId: string; suggestionId: string }>(
      `select held.version_id as versionId, held.suggestion_id as suggestionId
         from version_suggestions held join versions v on v.id = held.version_id
        where held.version_id in (
                select version_id from version_suggestions
                 where suggestion_id in (select value from json_each(?)))
        order by v.created_at, v.seq, v.revision, held.version_id, held.position`
    )
    .all(JSON.stringify(suggestionIds));
  const idsByVersion = new Map<string, string[]>();
  for (const { versionId, suggestionId } of rows) {
    const ids = idsByVersion.get(versionId) ?? [];
    idsByVersion.set(versionId, [...ids, suggestionId]);
  }
  return [...idsByVersion].map(([versionId, ids]) => ({ versionId, suggestionIds: ids }));
}

const withVersions = (db: Database, suggestions: StoredSuggestion[]): SuggestionRecords => ({
  suggestions,
  versions: readVersionsHolding(
    db,
    suggestions.map((suggestion) => suggestion.id)
  ),
});

/** A template's suggestions, applied and dropped ones included. */
export function listSuggestions(db: Database, templateId: string): SuggestionRecords {
  return db.transaction(() => {
    const suggestions = db
      .prepare<[string], StoredSuggestion>(
        `select id, template_id as templateId, body from suggestions
          where template_id = ? order by position`
      )
      .all(templateId);
    return withVersions(db, suggestions);
  })();
}

interface RunSuggestionRow extends RunSuggestion {
  runId: number;
  isStopDecided: 0 | 1;
}

function groupByRun(rows: RunSuggestionRow[]): RunSuggestions[] {
  const byRun = new Map<number, RunSuggestions>();
  for (const { runId, isStopDecided, suggestionId, before } of rows) {
    const run = byRun.get(runId) ?? { runId, isStopDecided: isStopDecided === 1, suggestions: [] };
    run.suggestions.push({ suggestionId, before });
    byRun.set(runId, run);
  }
  return [...byRun.values()];
}

/**
 * What these runs suggested, for their cards in a conversation. The suggestions can belong
 * to any template, open or not.
 */
export function listRunSuggestions(db: Database, runIds: number[]): RunSuggestionRecords {
  const ids = JSON.stringify(runIds);
  return db.transaction(() => {
    const rows = db
      .prepare<[string], RunSuggestionRow>(
        `select rs.run_id as runId, r.is_stop_decided as isStopDecided,
                rs.suggestion_id as suggestionId, rs.before
           from run_suggestions rs join runs r on r.id = rs.run_id
          where rs.run_id in (select value from json_each(?))
          order by rs.run_id, rs.position`
      )
      .all(ids);
    const suggestions = db
      .prepare<[string], StoredSuggestion>(
        `select id, template_id as templateId, body from suggestions
          where id in (select suggestion_id from run_suggestions
                        where run_id in (select value from json_each(?)))
          order by template_id, position`
      )
      .all(ids);
    return { runs: groupByRun(rows), ...withVersions(db, suggestions) };
  })();
}
