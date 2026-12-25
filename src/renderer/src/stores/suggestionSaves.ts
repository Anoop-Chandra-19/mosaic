import { DbError } from '@/lib/services/mosaicDb';
import { storage } from '@/lib/services/storageService';
import { readActiveVersion } from '@/lib/proposals/proposalVersions';
import { isEmptyNewSection } from '@/lib/resume/proposalAnchor';
import type { Proposal } from '@/types/agentProposal';
import type { RunSuggestionList, SuggestionChanges } from '@shared/types/suggestionStorage';

/*
 * Saves suggestions to the database. The app reads and changes the copy in `proposalStore`.
 * This file remembers what the database has, compares the two, and writes only what differs.
 * So the actions that change a suggestion don't have to save it themselves.
 *
 * `resumeStore` calls this file, because a draft and its suggestions are saved one after the
 * other in one queue, and together when suggestions are applied. `suggestionLoading` calls
 * `noteStoredSuggestions` after it reads suggestions from the database.
 */

type ProposalsByTemplate = Readonly<Record<string, readonly Proposal[]>>;

/** The suggestions to save, by template id. */
export type ProposalLists = ReadonlyMap<string, readonly Proposal[]>;

/**
 * Which suggestions a run has made or changed, by template id. Saving a template's list
 * removes it from the map, so what is left in the map was not saved.
 */
export type UnsavedRunLists = Map<string, RunSuggestionList>;

/** The suggestions in the database, by template id. Only templates that were read are here. */
const storedByTemplate = new Map<string, readonly Proposal[]>();

/** Call this after reading a template's suggestions from the database, or writing them to it. */
export function noteStoredSuggestions(templateId: string, proposals: readonly Proposal[]): void {
  storedByTemplate.set(templateId, proposals);
}

export function forgetStoredSuggestions(): void {
  storedByTemplate.clear();
}

/**
 * Compare a template's suggestions with the ones in the database. Returns what to write, or
 * null when they are the same. `proposalStore` replaces a suggestion's object when it
 * changes, so comparing the objects is enough to find the changed ones.
 */
export function findSuggestionChanges(
  templateId: string,
  proposals: readonly Proposal[],
  run?: RunSuggestionList
): SuggestionChanges | null {
  const stored = storedByTemplate.get(templateId) ?? [];
  if (stored === proposals && !run) return null;
  const storedById = new Map(stored.map((proposal) => [proposal.id, proposal]));
  const currentIds = new Set(proposals.map((proposal) => proposal.id));
  const saved = proposals
    .filter((proposal) => storedById.get(proposal.id) !== proposal)
    .map((proposal) => ({ id: proposal.id, body: JSON.stringify(proposal) }));
  const removedIds = [...storedById.keys()].filter((id) => !currentIds.has(id));
  if (!saved.length && !removedIds.length && !run) return null;
  return { saved, removedIds, ...(run && { run }) };
}

/**
 * Save one template's suggestions without its draft. Returns false when the database failed.
 * The next save then tries again, because the suggestions still differ from the stored ones.
 */
async function saveTemplateSuggestions(
  templateId: string,
  proposals: readonly Proposal[],
  runLists: UnsavedRunLists
): Promise<boolean> {
  const changes = findSuggestionChanges(templateId, proposals, runLists.get(templateId));
  if (!changes) return true;
  try {
    await storage.suggestions.save(templateId, changes);
  } catch (error) {
    const code = error instanceof DbError ? error.code : 'internal';
    // Deleting the template also deleted its suggestions. Don't try to save them again.
    if (code === 'not-found') noteStoredSuggestions(templateId, proposals);
    else console.error('Could not save the suggestions', error);
    // Only a failure of the database is reported. Trying a refused suggestion again would
    // fail the same way, and the user would be stopped from switching to another template.
    return code !== 'internal';
  }
  noteStoredSuggestions(templateId, proposals);
  runLists.delete(templateId);
  return true;
}

/**
 * List every template's current suggestions, for a save that runs later. The list is empty for
 * a template whose suggestions were all removed, so the save deletes them. A template that
 * hasn't been read from the database is left out. An empty list for it would delete
 * suggestions that nobody removed.
 */
export function listSuggestionsToSave(byTemplate: ProposalsByTemplate): ProposalLists {
  const templateIds = new Set([...Object.keys(byTemplate), ...storedByTemplate.keys()]);
  return new Map([...templateIds].map((id) => [id, byTemplate[id] ?? []]));
}

/**
 * Save every template's unsaved suggestions, except those of `skippedTemplateId`. Returns the
 * ids of the templates whose suggestions couldn't be saved.
 */
export async function saveAllSuggestions(
  lists: ProposalLists,
  runLists: UnsavedRunLists,
  skippedTemplateId: string | null
): Promise<string[]> {
  const failedIds: string[] = [];
  for (const [templateId, proposals] of lists) {
    if (templateId === skippedTemplateId) continue;
    const isSaved = await saveTemplateSuggestions(templateId, proposals, runLists);
    if (!isSaved) failedIds.push(templateId);
  }
  return failedIds;
}

/**
 * List the suggestions a run has made or changed, by template. The open template always has a
 * list, even an empty one, so that a suggestion the run has taken back is also removed from
 * the database's list. A new section with nothing in it yet is left out, because the user
 * never sees it.
 */
export function listRunSuggestionsByTemplate(
  byTemplate: ProposalsByTemplate,
  openTemplateId: string | null,
  staged: {
    runId: number;
    ids: ReadonlySet<string>;
    /** Suggestions from before the run, as they were, by id. */
    before: ReadonlyMap<string, Proposal>;
  }
): UnsavedRunLists {
  const runLists: UnsavedRunLists = new Map();
  for (const [templateId, proposals] of Object.entries(byTemplate)) {
    const suggestions = proposals
      .filter((proposal) => staged.ids.has(proposal.id))
      .filter((proposal) => !isEmptyNewSection(readActiveVersion(proposal).change))
      .map(({ id }) => {
        const before = staged.before.get(id);
        return { suggestionId: id, before: before ? JSON.stringify(before) : null };
      });
    if (suggestions.length || templateId === openTemplateId) {
      runLists.set(templateId, { runId: staged.runId, suggestions });
    }
  }
  return runLists;
}
