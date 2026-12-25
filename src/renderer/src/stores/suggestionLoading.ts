import { parseStoredProposal } from '@/lib/proposals/parseStoredProposal';
import { readActiveVersion } from '@/lib/proposals/proposalVersions';
import { storage } from '@/lib/services/storageService';
import { isEmptyNewSection } from '@/lib/resume/proposalAnchor';
import type { Proposal } from '@/types/agentProposal';
import type { RunSuggestions, SuggestionRecords } from '@shared/types/suggestionStorage';
import { useProposalStore } from './proposalStore';
import { useRunStore } from './runStore';
import { forgetStoredSuggestions, noteStoredSuggestions } from './suggestionSaves';

/*
 * Reads suggestions from the database into `proposalStore`, and the list of which ones each
 * run made or changed into `runStore`.
 *
 * All of a template's suggestions are read at once, the first time they are needed: when the
 * template opens in the editor, or when a conversation shows a run that suggested changes to
 * it. When a read fails, the error is logged and the resume or conversation still opens. The
 * next time it opens, the read is tried again.
 */

/** Templates and runs that were already read, so they aren't read twice. */
const loadedTemplateIds = new Set<string>();
const loadedRunIds = new Set<number>();

function parseOrLog(id: string, body: string): Proposal | null {
  const proposal = parseStoredProposal(body);
  if (!proposal) console.error(`Skipped stored suggestion ${id}, which could not be read`);
  return proposal;
}

function showLoadedSuggestions(templateId: string, records: SuggestionRecords): void {
  const stored = records.suggestions.flatMap(({ id, body }) => parseOrLog(id, body) ?? []);
  noteStoredSuggestions(templateId, stored);
  // If Mosaic closed during a run, the run can have made a new section and put nothing in it.
  // Leave it out of the store. The next save then deletes it from the database.
  const shown = stored.filter((proposal) => !isEmptyNewSection(readActiveVersion(proposal).change));
  const versions = records.versions.map((held) => [held.versionId, held.suggestionIds]);
  useProposalStore.getState().addLoaded(templateId, shown, Object.fromEntries(versions));
}

/** Read a template's suggestions, if they haven't been read yet. */
export async function loadTemplateSuggestions(templateId: string): Promise<void> {
  if (loadedTemplateIds.has(templateId)) return;
  try {
    const records = await storage.suggestions.list(templateId);
    // Another read of the same template may have finished first.
    if (loadedTemplateIds.has(templateId)) return;
    loadedTemplateIds.add(templateId);
    showLoadedSuggestions(templateId, records);
  } catch (error) {
    console.error('Could not read the stored suggestions', error);
  }
}

/**
 * Add one run's suggestions to `runStore`. For a suggestion the run changed, the database also
 * has a copy from before the run, which Discard puts back. If that copy can't be read, the
 * suggestion is left out of the run's list, because Discard would delete it instead.
 */
function addRunToStore({ runId, isStopDecided, suggestions }: RunSuggestions): void {
  const before: Proposal[] = [];
  const ids: string[] = [];
  for (const suggestion of suggestions) {
    if (suggestion.before !== null) {
      const proposal = parseOrLog(suggestion.suggestionId, suggestion.before);
      if (!proposal) continue;
      before.push(proposal);
    }
    ids.push(suggestion.suggestionId);
  }
  useRunStore.getState().addLoadedRun(runId, { ids, before, isStopDecided });
}

/** Read the suggestions these runs made or changed, so the conversation can show their cards. */
export async function loadRunSuggestions(runIds: readonly number[]): Promise<void> {
  const { live, stagedIdsByRun } = useRunStore.getState();
  // `runStore` already has the runs that ended in this session. The run under way is added
  // to it when that run ends.
  const unreadIds = [...new Set(runIds)].filter(
    (id) => !loadedRunIds.has(id) && !(id in stagedIdsByRun) && id !== live?.runId
  );
  if (!unreadIds.length) return;
  try {
    const { runs, templateIds } = await storage.suggestions.listForRuns(unreadIds);
    await Promise.all(templateIds.map(loadTemplateSuggestions));
    runs.forEach(addRunToStore);
    for (const id of unreadIds) loadedRunIds.add(id);
  } catch (error) {
    console.error('Could not read what the runs suggested', error);
  }
}

/**
 * Clear every suggestion from memory. Call this after a restored backup has replaced every
 * template, which also deletes every suggestion from the database.
 */
export function forgetLoadedSuggestions(): void {
  loadedTemplateIds.clear();
  loadedRunIds.clear();
  forgetStoredSuggestions();
  useProposalStore.setState({ byTemplate: {}, idsByAppliedVersion: {} });
  useRunStore.setState({ stagedIdsByRun: {}, suggestionsBeforeRun: {} });
}
