import { current } from 'immer';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { DbError } from '@/lib/services/mosaicDb';
import { storage } from '@/lib/services/storageService';
import { createEmptyResume } from '@shared/resume/defaultResume';
import { createHeaderItem, createHeaderLine } from '@shared/resume/resumeHeader';
import type { Draft } from '@shared/types/db';
import type { DbErrorCode } from '@shared/types/dbBridge';
import type { SuggestionChanges } from '@shared/types/suggestionStorage';
import type { Proposal } from '@/types/agentProposal';
import { useProposalStore } from './proposalStore';
import {
  findSuggestionChanges,
  listRunSuggestionsByTemplate,
  listSuggestionsToSave,
  noteStoredSuggestions,
  saveAllSuggestions,
  type ProposalLists,
  type UnsavedRunLists,
} from './suggestionSaves';
import { ExplainedError } from './toastStore';
import { useUiStore } from './uiStore';
import type {
  HeaderItem,
  HeaderItemKind,
  HeaderLine,
  LinkColor,
  LinkStyle,
  ResumeData,
  ResumeEntry,
  ResumeHeader,
  ResumeSection,
} from '@shared/types/resume';

/*
 * The draft in the editor: one template's document. Every edit bumps `rev` and schedules a
 * save; main stores the draft and the rev together. Documents from outside the editor
 * (opening a template, an import, a restore) arrive through `loadDraft` and are not saved
 * back, because main just wrote them.
 *
 * The assistant's suggestions are saved from here too, because applying them changes the
 * draft and the suggestions together. `suggestionSaves` works out what to save.
 */

/** A save goes out once typing pauses this long… */
const SAVE_DELAY_MS = 1000;
/** …or after this long of non-stop edits, so a crash loses seconds, not a session. */
const SAVE_MAX_WAIT_MS = 5000;

/** A step that can be taken back: the document before it, and what the step did. */
interface HistoryStep {
  doc: ResumeData;
  /** Reads after "Undo": "delete bullet". */
  label: string;
}

/*
 * The two stacks sit outside the store: they are whole documents, nothing renders them,
 * and immer has no business drafting them. What the buttons and the status bar need is in
 * the store instead, as `undoLabel`, `redoLabel`, and the count against the baseline.
 * Both stacks belong to the draft in the editor and are dropped when another one loads.
 */
let past: HistoryStep[] = [];
let future: HistoryStep[] = [];

/** Remember a step, keeping only as many as Settings allows: the oldest go first. */
function rememberStep(step: HistoryStep) {
  past.push(step);
  const limit = useUiStore.getState().undoHistorySteps;
  if (past.length > limit) past.splice(0, past.length - limit);
}

interface ResumeState extends ResumeData {
  /** The template whose draft this is; null while no template is open. */
  templateId: string | null;
  /** Bumped by every edit — the counter the agent's anchors check. */
  rev: number;
  /** The last save failed for a reason other than being superseded. */
  saveFailed: boolean;
  /**
   * When this session last saved the draft; null until it has. Before that, the template's
   * `updatedAt` says when main last wrote it.
   */
  savedAt: number | null;

  /** What Ctrl/⌘+Z would take back ("delete bullet"), or null when there is nothing. */
  undoLabel: string | null;
  /** What redo would put back, or null. */
  redoLabel: string | null;
  /**
   * Steps between the draft and `baselineRev`: negative once the draft has been undone
   * past it. The status bar counts with it ("3 changes since v2").
   */
  changesSinceBaseline: number;
  /** The rev the count runs from: the draft as it loaded, or as the newest version named it. */
  baselineRev: number;
  /** False once an edit on top of an undo dropped the states between here and the baseline. */
  baselineReachable: boolean;

  /**
   * Put a document from main in the editor. `asStep` names it as one step that can be
   * taken back ("import", "restore") when it replaces the same template's draft; without
   * it the history starts again, because the steps belong to the document that just left.
   */
  loadDraft: (draft: Draft | null, options?: { asStep?: string }) => void;
  /** Takes back the newest step, and saves the result like any other change. */
  undo: () => void;
  redo: () => void;
  /**
   * A version now holds the draft as it stood at `rev`, named or taken automatically, so
   * counting starts again from there. Only anything edited since it was written is ahead
   * of it. The undo stack is untouched: a snapshot records history, it does not end it.
   */
  markVersionSaved: (rev: number) => void;
  /** Puts a whole document in as one edit, so one undo takes it all back: applied suggestions. */
  applyDocument: (label: string, doc: ResumeData) => void;

  setName: (name: string) => void;
  setLinkStyle: (linkStyle: LinkStyle) => void;
  setLinkColor: (linkColor: LinkColor) => void;
  /** Adds an empty line at the end of the header; returns its id. */
  addHeaderLine: () => string;
  updateHeaderLine: (
    lineId: string,
    patch: Partial<Pick<HeaderLine, 'separator' | 'align'>>
  ) => void;
  moveHeaderLine: (lineId: string, offset: -1 | 1) => void;
  removeHeaderLine: (lineId: string) => void;
  /** Adds an empty item at the end of a line; returns its id. */
  addHeaderItem: (lineId: string, kind: HeaderItemKind) => string;
  updateHeaderItem: (
    itemId: string,
    patch: Partial<Pick<HeaderItem, 'text' | 'url' | 'shown'>>
  ) => void;
  /** Within its line. */
  moveHeaderItem: (itemId: string, offset: -1 | 1) => void;
  /** To the end of another line. */
  moveHeaderItemToLine: (itemId: string, lineId: string) => void;
  duplicateHeaderItem: (itemId: string) => void;
  removeHeaderItem: (itemId: string) => void;

  /** Adds an empty section at the end; returns its id. */
  /** Adds it last, or right below `afterSectionId`; gives the new section's id. */
  addSection: (
    section: Pick<ResumeSection, 'kind' | 'layout' | 'label'>,
    afterSectionId?: string
  ) => string;
  removeSection: (sectionId: string) => void;
  reorderSections: (orderedIds: string[]) => void;
  updateSectionLabel: (sectionId: string, label: string) => void;
  /** Leaves the whole section off the resume, or puts it back. */
  toggleSection: (sectionId: string) => void;

  addEntry: (sectionId: string, entry: Omit<ResumeEntry, 'id'>) => void;
  updateEntry: (
    sectionId: string,
    entryId: string,
    patch: Partial<Omit<ResumeEntry, 'id' | 'bullets'>>
  ) => void;
  removeEntry: (sectionId: string, entryId: string) => void;
  toggleEntry: (sectionId: string, entryId: string) => void;
  reorderEntries: (sectionId: string, orderedIds: string[]) => void;
  /** A copy right below it, bullets included, all with new ids. */
  duplicateEntry: (sectionId: string, entryId: string) => void;

  /** Adds it last, or right below `afterBulletId`; gives the new bullet's id. */
  addBullet: (sectionId: string, entryId: string, text: string, afterBulletId?: string) => string;
  updateBullet: (sectionId: string, entryId: string, bulletId: string, text: string) => void;
  removeBullet: (sectionId: string, entryId: string, bulletId: string) => void;
  toggleBullet: (sectionId: string, entryId: string, bulletId: string) => void;
  /** A copy right below it. */
  duplicateBullet: (sectionId: string, entryId: string, bulletId: string) => void;
  /** The whole order, as `reorderSections` and `reorderEntries` take it. */
  reorderBullets: (sectionId: string, entryId: string, orderedIds: string[]) => void;
  /**
   * Splits `text`, the bullet's text as edited, at `at`, so an edit and its split are one
   * undo step. Gives the new bullet's id, or null when either half would be empty.
   */
  splitBullet: (
    sectionId: string,
    entryId: string,
    bulletId: string,
    text: string,
    at: number
  ) => string | null;
  /** The first keeps its id and takes `text`; false unless the two are adjacent. */
  mergeBullets: (
    sectionId: string,
    entryId: string,
    firstId: string,
    secondId: string,
    text: string,
    selected: boolean
  ) => boolean;
}

/** Moves `list[index]` one place up or down; nothing past either end. */
function moveBy<T>(list: T[], index: number, offset: -1 | 1) {
  const to = index + offset;
  if (index < 0 || to < 0 || to >= list.length) return;
  [list[index], list[to]] = [list[to], list[index]];
}

/** `list` in the order of `orderedIds`. Ids it doesn't hold are skipped; items not named go. */
function pickInOrder<T extends { id: string }>(list: T[], orderedIds: string[]): T[] {
  const byId = new Map(list.map((item) => [item.id, item]));
  return orderedIds.flatMap((id) => byId.get(id) ?? []);
}

/** The section as it stands, for a label that depends on it. */
function findSection(sectionId: string) {
  return useResumeStore.getState().sections.find((s) => s.id === sectionId);
}

/** The entry as it stands, for a label that depends on it. */
function findEntry(sectionId: string, entryId: string) {
  return findSection(sectionId)?.items.find((e) => e.id === entryId);
}

/** Puts a whole document in the editor, leaving everything around it alone. */
function putDocument(state: ResumeState, doc: ResumeData) {
  state.schemaVersion = doc.schemaVersion;
  state.contact = doc.contact;
  state.sections = doc.sections;
}

function findHeaderItemPosition(header: ResumeHeader, itemId: string) {
  for (const line of header.lines) {
    const index = line.items.findIndex((item) => item.id === itemId);
    if (index >= 0) return { line, index };
  }
  return null;
}

/* Store */

export const useResumeStore = create<ResumeState>()(
  immer((set) => {
    /**
     * An edit: change the document, bump the rev, queue a save, and remember the document
     * as it was so `label` can be taken back.
     */
    const edit = (label: string, recipe: (state: ResumeState) => void) => {
      const before = getResumeSnapshot();
      // A step taken after an undo drops what had been undone. The baseline goes with it
      // when it was among those states, and then the count no longer means anything.
      const lostBaseline = future.length > 0 && useResumeStore.getState().changesSinceBaseline < 0;
      rememberStep({ doc: before, label });
      future = [];
      set((state) => {
        recipe(state);
        state.rev += 1;
        state.changesSinceBaseline += 1;
        if (lostBaseline) state.baselineReachable = false;
        state.undoLabel = label;
        state.redoLabel = null;
      });
      scheduleSave();
    };

    return {
      ...createEmptyResume(),
      templateId: null,
      rev: 0,
      saveFailed: false,
      savedAt: null,
      undoLabel: null,
      redoLabel: null,
      changesSinceBaseline: 0,
      baselineRev: 0,
      baselineReachable: true,

      /*
       * Another document takes the editor. An import or a restore replaces the draft that
       * is open, and reads as one step of it, so Ctrl/⌘+Z puts the old document back — in
       * the draft only. Main keeps both of its version rows either way: undo moves the
       * draft, it never rewrites the history of what happened. A different template is a
       * different document, and its steps are not this one's, so those start again.
       */
      loadDraft: (draft, options) => {
        cancelPendingSave();
        failedDraftId = null;
        const doc = draft?.doc ?? createEmptyResume();
        const step = options?.asStep;
        if (step) {
          rememberStep({ doc: getResumeSnapshot(), label: step });
        } else {
          past = [];
        }
        future = [];
        set((state) => {
          putDocument(state, doc);
          state.templateId = draft?.templateId ?? null;
          state.rev = draft?.rev ?? 0;
          state.saveFailed = false;
          state.savedAt = null;
          state.undoLabel = step ?? null;
          state.redoLabel = null;
          // Main wrote a version holding exactly this document, so the count starts here.
          state.changesSinceBaseline = 0;
          state.baselineRev = draft?.rev ?? 0;
          state.baselineReachable = true;
        });
      },

      undo: () => {
        const step = past.pop();
        if (!step) return;
        future.push({ doc: getResumeSnapshot(), label: step.label });
        set((state) => {
          putDocument(state, structuredClone(step.doc));
          state.rev += 1;
          state.changesSinceBaseline -= 1;
          state.undoLabel = past.at(-1)?.label ?? null;
          state.redoLabel = step.label;
        });
        scheduleSave();
      },

      redo: () => {
        const step = future.pop();
        if (!step) return;
        past.push({ doc: getResumeSnapshot(), label: step.label });
        set((state) => {
          putDocument(state, structuredClone(step.doc));
          state.rev += 1;
          state.changesSinceBaseline += 1;
          state.undoLabel = step.label;
          state.redoLabel = future.at(-1)?.label ?? null;
        });
        scheduleSave();
      },

      markVersionSaved: (rev) =>
        set((state) => {
          // Edits made while main was writing the version are still ahead of it.
          state.changesSinceBaseline = state.rev - rev;
          state.baselineRev = rev;
          state.baselineReachable = true;
        }),

      applyDocument: (label, doc) =>
        edit(label, (state) => putDocument(state, structuredClone(doc))),

      // Name and header

      setName: (name) =>
        edit('edit the name', (state) => {
          state.contact.name = name;
        }),

      setLinkStyle: (linkStyle) =>
        edit('change the link style', (state) => {
          state.contact.header.linkStyle = linkStyle;
        }),

      setLinkColor: (linkColor) =>
        edit('change the link color', (state) => {
          // Black is the default, so it is written by leaving the colour out.
          if (linkColor === 'ink') delete state.contact.header.linkColor;
          else state.contact.header.linkColor = linkColor;
        }),

      addHeaderLine: () => {
        const line = createHeaderLine();
        edit('add a header line', (state) => {
          state.contact.header.lines.push(line);
        });
        return line.id;
      },

      updateHeaderLine: (lineId, patch) =>
        edit('change a header line', (state) => {
          const line = state.contact.header.lines.find((l) => l.id === lineId);
          if (line) Object.assign(line, patch);
        }),

      moveHeaderLine: (lineId, offset) =>
        edit('move a header line', (state) => {
          const { lines } = state.contact.header;
          moveBy(
            lines,
            lines.findIndex((l) => l.id === lineId),
            offset
          );
        }),

      removeHeaderLine: (lineId) =>
        edit('delete a header line', (state) => {
          const { header } = state.contact;
          header.lines = header.lines.filter((l) => l.id !== lineId);
        }),

      addHeaderItem: (lineId, kind) => {
        const item = createHeaderItem(kind);
        edit('add to the header', (state) => {
          state.contact.header.lines.find((l) => l.id === lineId)?.items.push(item);
        });
        return item.id;
      },

      updateHeaderItem: (itemId, patch) =>
        edit('edit the header', (state) => {
          const found = findHeaderItemPosition(state.contact.header, itemId);
          if (found) Object.assign(found.line.items[found.index], patch);
        }),

      moveHeaderItem: (itemId, offset) =>
        edit('move a header item', (state) => {
          const found = findHeaderItemPosition(state.contact.header, itemId);
          if (found) moveBy(found.line.items, found.index, offset);
        }),

      moveHeaderItemToLine: (itemId, lineId) =>
        edit('move a header item', (state) => {
          const { header } = state.contact;
          const found = findHeaderItemPosition(header, itemId);
          const target = header.lines.find((l) => l.id === lineId);
          if (!found || !target || target === found.line) return;
          const [item] = found.line.items.splice(found.index, 1);
          target.items.push(item);
        }),

      duplicateHeaderItem: (itemId) =>
        edit('duplicate a header item', (state) => {
          const found = findHeaderItemPosition(state.contact.header, itemId);
          if (!found) return;
          const copy = { ...found.line.items[found.index], id: crypto.randomUUID() };
          found.line.items.splice(found.index + 1, 0, copy);
        }),

      removeHeaderItem: (itemId) =>
        edit('delete from the header', (state) => {
          const found = findHeaderItemPosition(state.contact.header, itemId);
          if (found) found.line.items.splice(found.index, 1);
        }),

      // Section CRUD

      addSection: ({ kind, layout, label }, afterSectionId) => {
        const id = crypto.randomUUID();
        edit('add a section', (state) => {
          const ordered = [...state.sections].sort((a, b) => a.order - b.order);
          const after = ordered.findIndex((s) => s.id === afterSectionId);
          const at = after < 0 ? ordered.length : after + 1;
          ordered.splice(at, 0, { id, kind, layout, label, items: [], order: 0 });
          ordered.forEach((section, order) => (section.order = order));
          state.sections = ordered;
        });
        return id;
      },

      removeSection: (sectionId) =>
        edit('delete a section', (state) => {
          state.sections = state.sections.filter((s) => s.id !== sectionId);
        }),

      reorderSections: (orderedIds) =>
        edit('reorder sections', (state) => {
          state.sections = pickInOrder(state.sections, orderedIds);
          for (const section of state.sections) section.order = orderedIds.indexOf(section.id);
        }),

      updateSectionLabel: (sectionId, label) =>
        edit('rename a section', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (section) section.label = label;
        }),

      toggleSection: (sectionId) => {
        const wasHidden = findSection(sectionId)?.hidden ?? false;
        edit(wasHidden ? 'put a section back' : 'leave a section off', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (!section) return;
          if (section.hidden) delete section.hidden;
          else section.hidden = true;
        });
      },

      // Entry CRUD

      addEntry: (sectionId, entry) =>
        edit('add an entry', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (section) section.items.push({ ...entry, id: crypto.randomUUID() });
        }),

      updateEntry: (sectionId, entryId, patch) =>
        edit('edit an entry', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (!section) return;
          const entry = section.items.find((e) => e.id === entryId);
          if (entry) Object.assign(entry, patch);
        }),

      removeEntry: (sectionId, entryId) =>
        edit('delete an entry', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (section) section.items = section.items.filter((e) => e.id !== entryId);
        }),

      toggleEntry: (sectionId, entryId) => {
        const wasOn = findEntry(sectionId, entryId)?.selected ?? false;
        edit(wasOn ? 'leave an entry off' : 'put an entry back', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (!section) return;
          const entry = section.items.find((e) => e.id === entryId);
          if (!entry) return;
          const next = !entry.selected;
          entry.selected = next;
          for (const b of entry.bullets) b.selected = next;
        });
      },

      reorderEntries: (sectionId, orderedIds) =>
        edit('reorder entries', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (!section) return;
          section.items = pickInOrder(section.items, orderedIds);
        }),

      duplicateEntry: (sectionId, entryId) =>
        edit('duplicate an entry', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (!section) return;
          const index = section.items.findIndex((e) => e.id === entryId);
          if (index < 0) return;
          // A draft is a proxy; clone the plain entry it stands for.
          const copy = structuredClone(current(section.items[index]));
          copy.id = crypto.randomUUID();
          for (const b of copy.bullets) b.id = crypto.randomUUID();
          section.items.splice(index + 1, 0, copy);
        }),

      // Bullet CRUD

      addBullet: (sectionId, entryId, text, afterBulletId) => {
        const id = crypto.randomUUID();
        edit('add a bullet', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (!section) return;
          const entry = section.items.find((e) => e.id === entryId);
          if (!entry) return;
          const after = entry.bullets.findIndex((b) => b.id === afterBulletId);
          const index = after < 0 ? entry.bullets.length : after + 1;
          entry.bullets.splice(index, 0, { id, text, selected: true });
        });
        return id;
      },

      updateBullet: (sectionId, entryId, bulletId, text) =>
        edit('edit a bullet', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (!section) return;
          const entry = section.items.find((e) => e.id === entryId);
          if (!entry) return;
          const bullet = entry.bullets.find((b) => b.id === bulletId);
          if (bullet) bullet.text = text;
        }),

      removeBullet: (sectionId, entryId, bulletId) =>
        edit('delete a bullet', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (!section) return;
          const entry = section.items.find((e) => e.id === entryId);
          if (entry) entry.bullets = entry.bullets.filter((b) => b.id !== bulletId);
        }),

      toggleBullet: (sectionId, entryId, bulletId) => {
        const wasOn =
          findEntry(sectionId, entryId)?.bullets.find((b) => b.id === bulletId)?.selected ?? false;
        edit(wasOn ? 'leave a bullet off' : 'put a bullet back', (state) => {
          const section = state.sections.find((s) => s.id === sectionId);
          if (!section) return;
          const entry = section.items.find((e) => e.id === entryId);
          if (!entry) return;
          const bullet = entry.bullets.find((b) => b.id === bulletId);
          if (bullet) bullet.selected = !bullet.selected;
        });
      },

      duplicateBullet: (sectionId, entryId, bulletId) =>
        edit('duplicate a bullet', (state) => {
          const entry = state.sections
            .find((s) => s.id === sectionId)
            ?.items.find((e) => e.id === entryId);
          if (!entry) return;
          const index = entry.bullets.findIndex((b) => b.id === bulletId);
          if (index < 0) return;
          entry.bullets.splice(index + 1, 0, { ...entry.bullets[index], id: crypto.randomUUID() });
        }),

      reorderBullets: (sectionId, entryId, orderedIds) =>
        edit('reorder bullets', (state) => {
          const entry = state.sections
            .find((s) => s.id === sectionId)
            ?.items.find((e) => e.id === entryId);
          if (!entry) return;
          entry.bullets = pickInOrder(entry.bullets, orderedIds);
        }),

      splitBullet: (sectionId, entryId, bulletId, text, at) => {
        const isFound = findEntry(sectionId, entryId)?.bullets.some((b) => b.id === bulletId);
        if (!isFound || !Number.isInteger(at)) return null;
        const head = text.slice(0, at).trim();
        const tail = text.slice(at).trim();
        if (!head || !tail) return null;

        const id = crypto.randomUUID();
        edit('split a bullet', (state) => {
          const entry = state.sections
            .find((s) => s.id === sectionId)
            ?.items.find((e) => e.id === entryId);
          if (!entry) return;
          const index = entry.bullets.findIndex((b) => b.id === bulletId);
          const bullet = entry.bullets[index];
          bullet.text = head;
          entry.bullets.splice(index + 1, 0, { id, text: tail, selected: bullet.selected });
        });
        return id;
      },

      mergeBullets: (sectionId, entryId, firstId, secondId, text, selected) => {
        const bullets = findEntry(sectionId, entryId)?.bullets ?? [];
        const index = bullets.findIndex((b) => b.id === firstId);
        const merged = text.trim();
        if (index < 0 || bullets[index + 1]?.id !== secondId || !merged) return false;

        edit('merge two bullets', (state) => {
          const entry = state.sections
            .find((s) => s.id === sectionId)
            ?.items.find((e) => e.id === entryId);
          if (!entry) return;
          entry.bullets[index].text = merged;
          entry.bullets[index].selected = selected;
          entry.bullets.splice(index + 1, 1);
        });
        return true;
      },
    };
  })
);

export function getResumeSnapshot(): ResumeData {
  const { schemaVersion, contact, sections } = useResumeStore.getState();
  return structuredClone({ schemaVersion, contact, sections });
}

/* Saving */

let timer: ReturnType<typeof setTimeout> | undefined;
/** When the oldest unsaved edit was made; null when nothing is waiting. */
let pendingSince: number | null = null;
/** Saves run one after another, so `flushDraft` can wait for all of them. */
let saving: Promise<void> = Promise.resolve();
/**
 * The template whose draft couldn't be saved. Its suggestions aren't saved until the draft
 * is. Some may be marked as applied, and the database would then have neither the suggestion
 * nor the text it added.
 */
let failedDraftId: string | null = null;

function scheduleSave() {
  const now = Date.now();
  pendingSince ??= now;
  clearTimeout(timer);
  const wait = Math.min(SAVE_DELAY_MS, pendingSince + SAVE_MAX_WAIT_MS - now);
  timer = setTimeout(() => void flushDraft(), Math.max(0, wait));
}

function cancelPendingSave() {
  clearTimeout(timer);
  timer = undefined;
  pendingSince = null;
}

/** What one save writes. It is collected when the save is queued, not when it runs. */
interface QueuedSave {
  /** Null when the draft has no unsaved edits. */
  draft: Draft | null;
  proposals: ProposalLists;
  runLists: UnsavedRunLists;
}

/**
 * Save the draft, and `changes` to its suggestions when there are any. Returns the reason
 * when main refuses, and null when the draft was saved.
 */
async function writeDraft(
  { templateId, doc, rev }: Draft,
  changes?: SuggestionChanges
): Promise<DbErrorCode | null> {
  try {
    await storage.drafts.save(templateId, doc, rev, changes);
    useResumeStore.setState({ saveFailed: false, savedAt: Date.now() });
    return null;
  } catch (error) {
    const code = error instanceof DbError ? error.code : 'internal';
    // Main already has a newer draft (an import or a restore was written after this edit was
    // queued), or the template was deleted. In both cases this draft is no longer needed.
    if (code === 'stale-rev' || code === 'not-found') return code;
    console.error('Could not save the draft', error);
    useResumeStore.setState({ saveFailed: true });
    return code;
  }
}

/**
 * Save the draft and its template's unsaved suggestions in one transaction. Applying
 * suggestions changes both. If only one were saved, a suggestion could be lost, or offered
 * again after it was applied. Returns false when the draft still has to be saved.
 */
async function saveDraft(draft: Draft, save: QueuedSave): Promise<boolean> {
  const { templateId } = draft;
  const proposals = save.proposals.get(templateId) ?? [];
  const changes = findSuggestionChanges(templateId, proposals, save.runLists.get(templateId));
  if (!changes) return isDraftSettled(await writeDraft(draft));
  const refusal = await writeDraft(draft, changes);
  if (refusal === null) {
    noteStoredSuggestions(templateId, proposals);
    save.runLists.delete(templateId);
  }
  // Main may have refused only the suggestions. That must not stop the user's edits from saving.
  if (refusal === 'invalid-argument') return isDraftSettled(await writeDraft(draft));
  return isDraftSettled(refusal);
}

/** True when the draft was saved, or when main no longer needs it. */
const isDraftSettled = (refusal: DbErrorCode | null) =>
  refusal === null || refusal === 'stale-rev' || refusal === 'not-found';

async function runQueuedSave(save: QueuedSave): Promise<void> {
  if (save.draft) {
    const isSaved = await saveDraft(save.draft, save);
    failedDraftId = isSaved ? null : save.draft.templateId;
  }
  const failedIds = await saveAllSuggestions(save.proposals, save.runLists, failedDraftId);
  const { templateId } = useResumeStore.getState();
  if (templateId !== null && failedIds.includes(templateId)) {
    useResumeStore.setState({ saveFailed: true });
  }
}

/** Queue a save of the draft's unsaved edits and of every unsaved suggestion. */
function queueSave(runLists: UnsavedRunLists = new Map()): Promise<void> {
  const { templateId, rev, saveFailed } = useResumeStore.getState();
  let draft: Draft | null = null;
  if (pendingSince !== null || saveFailed) {
    cancelPendingSave();
    if (templateId !== null) draft = { templateId, doc: getResumeSnapshot(), rev };
  }
  const proposals = listSuggestionsToSave(useProposalStore.getState().byTemplate);
  saving = saving.then(() => runQueuedSave({ draft, proposals, runLists }));
  return saving;
}

/**
 * Save now whatever is waiting, a failed save included. Resolves with whether the draft is
 * saved, once every save asked for so far has finished. Called before anything that reads the
 * draft from main (switching or duplicating a template, an import) and when the window closes.
 */
export function flushDraft(): Promise<boolean> {
  // Read after the saves finish: a draft loaded since then starts out saved.
  return queueSave().then(() => !useResumeStore.getState().saveFailed);
}

/**
 * Save suggestions whenever they change. The save is queued after the code that changed them
 * has finished. Applying marks the suggestions as applied and then edits the draft, so one
 * save writes both. Returns a function that stops the saving.
 */
export function saveSuggestionsAsTheyChange(): () => void {
  let isSaveQueued = false;
  return useProposalStore.subscribe((state, previous) => {
    if (state.byTemplate === previous.byTemplate || isSaveQueued) return;
    isSaveQueued = true;
    queueMicrotask(() => {
      isSaveQueued = false;
      void queueSave();
    });
  });
}

/**
 * Save the suggestions a run has made or changed so far, and the list of which ones they
 * are. Rejects when they couldn't be saved. The assistant is then told, rather than
 * believing that it suggested a change which closing Mosaic would lose.
 */
export async function saveRunSuggestions(
  runId: number,
  ids: ReadonlySet<string>,
  before: ReadonlyMap<string, Proposal>
): Promise<void> {
  const { byTemplate } = useProposalStore.getState();
  const { templateId } = useResumeStore.getState();
  const runLists = listRunSuggestionsByTemplate(byTemplate, templateId, { runId, ids, before });
  await queueSave(runLists);
  if (runLists.size > 0) throw new Error('The suggestions could not be saved');
}

export class UnsavedDraftError extends ExplainedError {
  constructor() {
    super('Your latest edits couldn’t be saved, so nothing else was changed. Try again.');
  }
}

/** Saves the draft, or stops what was about to replace, copy or read it. */
export async function saveDraftOrStop(): Promise<void> {
  if (!(await flushDraft())) throw new UnsavedDraftError();
}
