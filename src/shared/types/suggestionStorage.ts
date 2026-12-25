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

/** What one run has made or changed so far, within one template. */
export interface RunSuggestionList {
  runId: number;
  suggestions: RunSuggestion[];
}

/** Changes to one template's suggestions, written together. */
export interface SuggestionChanges {
  /** New suggestions, in the order they were made, and changed ones. Each is written in full. */
  saved: Omit<StoredSuggestion, 'templateId'>[];
  removedIds: string[];
  /** This replaces what was stored for the run and this template. */
  run?: RunSuggestionList;
}

/** The suggestions a saved version of the resume holds. */
export interface VersionSuggestions {
  versionId: string;
  suggestionIds: string[];
}

export interface SuggestionRecords {
  /** In the order they were made. */
  suggestions: StoredSuggestion[];
  /** The versions that hold any of `suggestions`, oldest first. */
  versions: VersionSuggestions[];
}

/** Everything a run made or changed, for any template. */
export interface RunSuggestions extends RunSuggestionList {
  /** True when the user stopped the run and chose to keep or discard what it had suggested. */
  isStopDecided: boolean;
}

export interface RunSuggestionRecords {
  /** Only runs that made or changed a suggestion. They include suggestions discarded since. */
  runs: RunSuggestions[];
  /** The templates those suggestions belong to. */
  templateIds: string[];
}
