/*
 * How the assistant's suggestions are stored. Main keeps each one as JSON text that it
 * doesn't interpret: the renderer writes that text from its own `Proposal` type, and checks
 * it again when it reads it back.
 */

export interface StoredSuggestion {
  id: string;
  templateId: string;
  /** The suggestion as JSON. */
  body: string;
}

/** A suggestion that a run made or changed. */
export interface RunSuggestion {
  suggestionId: string;
  /**
   * The suggestion as JSON, as it was before the run first changed it. Discarding the run
   * puts it back. Null when the run made the suggestion.
   */
  before: string | null;
}

/** Changes to one template's suggestions, written together. */
export interface SuggestionChanges {
  /** New suggestions, in the order they were made, and changed ones. Each is written in full. */
  saved: Omit<StoredSuggestion, 'templateId'>[];
  removedIds: string[];
  /** Everything the run has made or changed so far. It replaces what was stored for the run. */
  run?: { runId: number; suggestions: RunSuggestion[] };
}

/** The suggestions a saved version of the resume holds. */
export interface VersionSuggestions {
  versionId: string;
  suggestionIds: string[];
}

export interface SuggestionRecords {
  /** In the order they were made, within each template. */
  suggestions: StoredSuggestion[];
  /** The versions that hold any of `suggestions`, oldest first. */
  versions: VersionSuggestions[];
}

export interface RunSuggestions {
  runId: number;
  /** True when the user stopped the run and chose to keep or discard what it had suggested. */
  isStopDecided: boolean;
  /** These include suggestions that have been discarded since. */
  suggestions: RunSuggestion[];
}

export interface RunSuggestionRecords extends SuggestionRecords {
  /** Only runs that made or changed a suggestion. */
  runs: RunSuggestions[];
}
