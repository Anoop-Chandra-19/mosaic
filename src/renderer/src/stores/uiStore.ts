import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import type { InterfaceDensity, ThemeChoice } from '@/lib/appearance';
import { clampPaneWidth, type PaneWidthLimits } from '@/lib/paneResize';
import {
  assignShortcut,
  sanitizeShortcutBindings,
  type ShortcutBindings,
  type ShortcutId,
} from '@/lib/shortcutCatalog';
import { settingsStorage } from '@/lib/services/settingsStorage';
import {
  HISTORY_TIP_IDS,
  type HistoryComparison,
  type HistoryTipId,
  type HistoryTips,
  type HistoryTipSeen,
  type SnapshotFoldDays,
  type SnapshotTrigger,
} from '@/types/history';
import type { PaperSize } from '@/types/paper';

export type SidebarTab = 'content' | 'templates';

const THEME_CHOICES: readonly ThemeChoice[] = ['dark', 'light', 'system'];

/**
 * Says what a launch shows once there are templates: the last template as it was left, the
 * Start panel over it, or the last template with the sidebar on Templates to pick another.
 */
export type LaunchView = 'last' | 'start' | 'templates';
const LAUNCH_VIEWS: readonly LaunchView[] = ['last', 'start', 'templates'];

const INTERFACE_DENSITIES: readonly InterfaceDensity[] = ['comfortable', 'compact'];

const HISTORY_COMPARISONS: readonly HistoryComparison[] = ['parent', 'number', 'draft'];

export const SNAPSHOT_FOLD_OPTIONS: readonly SnapshotFoldDays[] = [30, 90, null];

/**
 * The automatic snapshots before a restore, on import and after AI edits start on. Snapshots
 * while you work stay off until the user turns them on.
 */
const DEFAULT_SNAPSHOT_TRIGGERS: Record<SnapshotTrigger, boolean> = {
  beforeRestore: true,
  onImport: true,
  whileWorking: false,
  afterAiEdits: true,
};

/** After a tip has been shown and left this many times, it counts as seen and stops showing. */
export const HISTORY_TIP_MAX_SHOWINGS = 3;

export function isHistoryTipSeen(seen: HistoryTipSeen | undefined): boolean {
  return seen === 'got' || (seen ?? 0) >= HISTORY_TIP_MAX_SHOWINGS;
}

/** Returns the stored tips, keeping only known tips and counts that make sense. */
export function pickHistoryTips(stored: unknown): HistoryTips {
  const tips: HistoryTips = { isOn: true, seen: {} };
  if (typeof stored !== 'object' || stored === null) return tips;
  const { isOn, seen } = stored as { isOn?: unknown; seen?: unknown };
  if (typeof isOn === 'boolean') tips.isOn = isOn;
  if (typeof seen !== 'object' || seen === null) return tips;
  for (const id of HISTORY_TIP_IDS) {
    const value = (seen as Record<string, unknown>)[id];
    if (value === 'got' || (Number.isSafeInteger(value) && (value as number) > 0)) {
      tips.seen[id] = value as HistoryTipSeen;
    }
  }
  return tips;
}

function pickSnapshotTriggers(stored: unknown): Record<SnapshotTrigger, boolean> {
  const triggers = { ...DEFAULT_SNAPSHOT_TRIGGERS };
  if (typeof stored !== 'object' || stored === null) return triggers;
  for (const trigger of Object.keys(triggers) as SnapshotTrigger[]) {
    const isOn = (stored as Record<string, unknown>)[trigger];
    if (typeof isOn === 'boolean') triggers[trigger] = isOn;
  }
  return triggers;
}

/** These are the choices for how many steps back Ctrl/⌘+Z can go within one open draft. */
export const UNDO_HISTORY_STEP_OPTIONS = [50, 200, 500] as const;
export type UndoHistorySteps = (typeof UNDO_HISTORY_STEP_OPTIONS)[number];

/**
 * Returns `value` when it is one of `choices`, and `fallback` otherwise. Stored settings are not
 * trusted.
 */
function pickChoice<T>(value: unknown, choices: readonly T[], fallback: T): T {
  return choices.includes(value as T) ? (value as T) : fallback;
}

/**
 * These are the content sidebar's width limits. The minimum keeps the editor's cards a line of text
 * wide.
 */
export const SIDEBAR_WIDTH: PaneWidthLimits = {
  defaultPx: 380,
  minPx: 300,
  maxPx: 600,
  maxShare: 0.42,
};
/** These are the width limits of the assistant pane on the right. */
export const AGENT_PANE_WIDTH: PaneWidthLimits = {
  defaultPx: 352,
  minPx: 300,
  maxPx: 620,
  maxShare: 0.38,
};

/**
 * These are the width limits of the full history view's read pane. By default it is wide
 * enough for an A4 page at full size.
 */
export const HISTORY_READ_WIDTH: PaneWidthLimits = {
  defaultPx: 660,
  minPx: 300,
  maxPx: 1100,
  maxShare: 0.76,
};

/** The zoom buttons step through these levels. The mouse wheel can stop anywhere between them. */
export const PREVIEW_ZOOM_STEPS = [0.75, 0.9, 1, 1.15, 1.3, 1.5, 2, 3] as const;
/** 100% is the page fitted to the panel's width, as in a PDF viewer. */
export const PREVIEW_DEFAULT_ZOOM = 1;
export const PREVIEW_ZOOM_RANGE = { min: 0.5, max: 3 } as const;

export function clampPreviewZoom(zoom: number) {
  if (!Number.isFinite(zoom)) return PREVIEW_DEFAULT_ZOOM;
  return Math.min(PREVIEW_ZOOM_RANGE.max, Math.max(PREVIEW_ZOOM_RANGE.min, zoom));
}

/**
 * Records where the assistant's pane was left: a conversation's id, `new` for a conversation
 * with no message sent yet, or null before the pane has opened any. With null, the pane opens
 * the conversation used last.
 */
export type AgentPaneConversation = number | 'new' | null;

function pickAgentPaneConversation(value: unknown): AgentPaneConversation {
  if (value === 'new') return value;
  return Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : null;
}

/** Returns the next step past `zoom`, going up or down, or undefined at either end. */
export function nextPreviewZoomStep(zoom: number, direction: 1 | -1): number | undefined {
  const steps = direction === 1 ? [...PREVIEW_ZOOM_STEPS] : [...PREVIEW_ZOOM_STEPS].reverse();
  return steps.find((step) => (direction === 1 ? step > zoom + 0.001 : step < zoom - 0.001));
}

/**
 * These settings record how the app looks and where its panes were left. Reset interface puts
 * them back to these values. A new setting that only changes the chrome belongs here.
 */
export const DEFAULT_INTERFACE = {
  theme: 'dark' as ThemeChoice,
  interfaceDensity: 'comfortable' as InterfaceDensity,
  /** Turning this off gives the editor the whole width, for a small screen. */
  shouldShowPreview: true,
  activeSidebarTab: 'content' as SidebarTab,
  currentPreviewPage: 1,
  previewZoom: PREVIEW_DEFAULT_ZOOM,
  sidebarWidthPx: SIDEBAR_WIDTH.defaultPx,
  sidebarCollapsed: false,
  /** The pane is only drawn while AI is on. This records whether the user closed it. */
  agentPaneOpen: true,
  agentPaneWidthPx: AGENT_PANE_WIDTH.defaultPx,
  /** This records the conversation the pane was left on, so the pane opens it next time. */
  agentPaneConversation: null as AgentPaneConversation,
  historyReadWidthPx: HISTORY_READ_WIDTH.defaultPx,
  /** This records the comparison last picked in the full history, which it uses next time. */
  historyComparison: 'parent' as HistoryComparison,
  /** This shows the full history's months index, symbol counts, and line numbers. */
  shouldShowHistoryDetails: false,
  /** This shows icons beside the header's items in the editor. The printed page never has them. */
  shouldShowHeaderIcons: true,
};

/**
 * These settings record what the app does and what it has already shown. Reset interface
 * keeps them, because paper size changes the resume's layout and a reset tour would run again.
 */
export const DEFAULT_PREFERENCES = {
  openOnLaunch: 'last' as LaunchView,
  undoHistorySteps: 200 as UndoHistorySteps,
  paperSize: 'a4' as PaperSize,
  hasSeenTour: false,
  /** These tips explain each kind of history row the first time it is on screen. */
  historyTips: { isOn: true, seen: {} } as HistoryTips,
  snapshotTriggers: DEFAULT_SNAPSHOT_TRIGGERS,
  foldSnapshotsAfterDays: 30 as SnapshotFoldDays,
  /** This holds only the keys the person changed. Every other action keeps its default keys. */
  shortcutBindings: {} as ShortcutBindings,
  /**
   * On Linux, this shows the desktop's own title bar instead of Mosaic's. Main reads it when
   * it opens the window, so a change needs a restart, and Reset interface leaves it alone.
   */
  shouldUseSystemTitleBar: false,
  /**
   * On Linux, this draws Mosaic's window buttons on tiling compositors too, where it otherwise
   * draws none. Main reads it when it opens the window, like `shouldUseSystemTitleBar`.
   */
  shouldAlwaysShowWindowButtons: false,
};

interface UiState {
  theme: ThemeChoice;
  interfaceDensity: InterfaceDensity;
  openOnLaunch: LaunchView;
  undoHistorySteps: UndoHistorySteps;
  shouldShowPreview: boolean;
  activeSidebarTab: SidebarTab;
  currentPreviewPage: number;
  paperSize: PaperSize;
  previewZoom: number;
  sidebarWidthPx: number;
  sidebarCollapsed: boolean;
  agentPaneOpen: boolean;
  agentPaneWidthPx: number;
  agentPaneConversation: AgentPaneConversation;
  historyReadWidthPx: number;
  historyComparison: HistoryComparison;
  shouldShowHistoryDetails: boolean;
  shouldShowHeaderIcons: boolean;
  hasSeenTour: boolean;
  historyTips: HistoryTips;
  snapshotTriggers: Record<SnapshotTrigger, boolean>;
  foldSnapshotsAfterDays: SnapshotFoldDays;
  shortcutBindings: ShortcutBindings;
  shouldUseSystemTitleBar: boolean;
  shouldAlwaysShowWindowButtons: boolean;
  setTheme: (theme: ThemeChoice) => void;
  setInterfaceDensity: (density: InterfaceDensity) => void;
  setOpenOnLaunch: (view: LaunchView) => void;
  setUndoHistorySteps: (steps: UndoHistorySteps) => void;
  setShouldShowPreview: (shown: boolean) => void;
  setShouldUseSystemTitleBar: (isUsed: boolean) => void;
  setShouldAlwaysShowWindowButtons: (isShown: boolean) => void;
  setActiveSidebarTab: (tab: SidebarTab) => void;
  setCurrentPreviewPage: (page: number) => void;
  setPaperSize: (size: PaperSize) => void;
  setPreviewZoom: (zoom: number) => void;
  zoomPreviewIn: () => void;
  zoomPreviewOut: () => void;
  setSidebarWidthPx: (px: number) => void;
  toggleSidebarCollapsed: () => void;
  toggleAgentPane: () => void;
  setAgentPaneWidthPx: (px: number) => void;
  setAgentPaneConversation: (conversation: AgentPaneConversation) => void;
  setHistoryReadWidthPx: (px: number) => void;
  setHistoryComparison: (comparison: HistoryComparison) => void;
  setShouldShowHistoryDetails: (shown: boolean) => void;
  toggleHeaderIcons: () => void;
  setSnapshotTrigger: (trigger: SnapshotTrigger, isOn: boolean) => void;
  setFoldSnapshotsAfterDays: (days: SnapshotFoldDays) => void;
  markTourSeen: () => void;
  setHistoryTipsOn: (isOn: boolean) => void;
  /** Counts one showing of a tip that was shown and left, unless the tip is already seen. */
  countHistoryTipShown: (id: HistoryTipId) => void;
  markHistoryTipsSeen: (ids: readonly HistoryTipId[]) => void;
  resetHistoryTips: () => void;
  /**
   * Binds `id` to `combo`, or to no keys when `combo` is null. `displaced`, the action that had
   * those keys, is left without any.
   */
  bindShortcut: (id: ShortcutId, combo: string | null, displaced?: ShortcutId) => void;
  restoreDefaultShortcuts: () => void;
  resetInterface: () => void;
}

export const useUiStore = create<UiState>()(
  persist(
    immer((set) => ({
      ...DEFAULT_INTERFACE,
      ...DEFAULT_PREFERENCES,
      setTheme: (theme) =>
        set((state) => {
          state.theme = theme;
        }),
      setInterfaceDensity: (density) =>
        set((state) => {
          state.interfaceDensity = density;
        }),
      setOpenOnLaunch: (view) =>
        set((state) => {
          state.openOnLaunch = view;
        }),
      setUndoHistorySteps: (steps) =>
        set((state) => {
          state.undoHistorySteps = steps;
        }),
      setShouldShowPreview: (shown) =>
        set((state) => {
          state.shouldShowPreview = shown;
        }),
      setShouldUseSystemTitleBar: (isUsed) =>
        set((state) => {
          state.shouldUseSystemTitleBar = isUsed;
        }),
      setShouldAlwaysShowWindowButtons: (isShown) =>
        set((state) => {
          state.shouldAlwaysShowWindowButtons = isShown;
        }),
      setActiveSidebarTab: (tab) =>
        set((state) => {
          state.activeSidebarTab = tab;
        }),
      setCurrentPreviewPage: (page) =>
        set((state) => {
          state.currentPreviewPage = Math.max(1, Math.floor(page));
        }),
      setPaperSize: (size) =>
        set((state) => {
          state.paperSize = size;
        }),
      setPreviewZoom: (zoom) =>
        set((state) => {
          state.previewZoom = clampPreviewZoom(zoom);
        }),
      zoomPreviewIn: () =>
        set((state) => {
          state.previewZoom = nextPreviewZoomStep(state.previewZoom, 1) ?? state.previewZoom;
        }),
      zoomPreviewOut: () =>
        set((state) => {
          state.previewZoom = nextPreviewZoomStep(state.previewZoom, -1) ?? state.previewZoom;
        }),
      setSidebarWidthPx: (px) =>
        set((state) => {
          state.sidebarWidthPx = clampPaneWidth(px, SIDEBAR_WIDTH);
        }),
      toggleSidebarCollapsed: () =>
        set((state) => {
          state.sidebarCollapsed = !state.sidebarCollapsed;
        }),
      toggleAgentPane: () =>
        set((state) => {
          state.agentPaneOpen = !state.agentPaneOpen;
        }),
      setAgentPaneWidthPx: (px) =>
        set((state) => {
          state.agentPaneWidthPx = clampPaneWidth(px, AGENT_PANE_WIDTH);
        }),
      setAgentPaneConversation: (conversation) =>
        set((state) => {
          state.agentPaneConversation = conversation;
        }),
      setHistoryReadWidthPx: (px) =>
        set((state) => {
          state.historyReadWidthPx = clampPaneWidth(px, HISTORY_READ_WIDTH);
        }),
      setHistoryComparison: (comparison) =>
        set((state) => {
          state.historyComparison = comparison;
        }),
      setShouldShowHistoryDetails: (shown) =>
        set((state) => {
          state.shouldShowHistoryDetails = shown;
        }),
      toggleHeaderIcons: () =>
        set((state) => {
          state.shouldShowHeaderIcons = !state.shouldShowHeaderIcons;
        }),
      setSnapshotTrigger: (trigger, isOn) =>
        set((state) => {
          state.snapshotTriggers[trigger] = isOn;
        }),
      setFoldSnapshotsAfterDays: (days) =>
        set((state) => {
          state.foldSnapshotsAfterDays = days;
        }),
      markTourSeen: () =>
        set((state) => {
          state.hasSeenTour = true;
        }),
      setHistoryTipsOn: (isOn) =>
        set((state) => {
          state.historyTips.isOn = isOn;
        }),
      countHistoryTipShown: (id) =>
        set((state) => {
          const seen = state.historyTips.seen[id];
          if (!isHistoryTipSeen(seen)) state.historyTips.seen[id] = ((seen as number) ?? 0) + 1;
        }),
      markHistoryTipsSeen: (ids) =>
        set((state) => {
          for (const id of ids) state.historyTips.seen[id] = 'got';
        }),
      resetHistoryTips: () =>
        set((state) => {
          state.historyTips.seen = {};
        }),
      bindShortcut: (id, combo, displaced) =>
        set((state) => {
          state.shortcutBindings = assignShortcut(state.shortcutBindings, id, combo, displaced);
        }),
      restoreDefaultShortcuts: () =>
        set((state) => {
          state.shortcutBindings = {};
        }),
      resetInterface: () =>
        set((state) => {
          Object.assign(state, DEFAULT_INTERFACE);
        }),
    })),
    {
      name: 'ui',
      storage: createJSONStorage(() => settingsStorage),
      // Older versions stored keys this version no longer reads: AI Tools was a sidebar tab
      // before the assistant moved to its own pane, widths were shares of the window, and the
      // theme was a dark-or-not switch. The merge drops those keys.
      merge: (persisted, current) => {
        const stored = { ...(persisted as Record<string, unknown>) } as Partial<UiState>;
        for (const key of ['sidebarRatio', 'agentPaneRatio', 'darkMode']) {
          delete (stored as never)[key];
        }
        const tab = stored.activeSidebarTab === 'templates' ? 'templates' : 'content';
        return {
          ...current,
          ...stored,
          activeSidebarTab: tab,
          theme: pickChoice(stored.theme, THEME_CHOICES, DEFAULT_INTERFACE.theme),
          interfaceDensity: pickChoice(
            stored.interfaceDensity,
            INTERFACE_DENSITIES,
            DEFAULT_INTERFACE.interfaceDensity
          ),
          openOnLaunch: pickChoice(
            stored.openOnLaunch,
            LAUNCH_VIEWS,
            DEFAULT_PREFERENCES.openOnLaunch
          ),
          undoHistorySteps: pickChoice(
            stored.undoHistorySteps,
            UNDO_HISTORY_STEP_OPTIONS,
            DEFAULT_PREFERENCES.undoHistorySteps
          ),
          hasSeenTour: stored.hasSeenTour === true,
          shouldUseSystemTitleBar: stored.shouldUseSystemTitleBar === true,
          shouldAlwaysShowWindowButtons: stored.shouldAlwaysShowWindowButtons === true,
          historyTips: pickHistoryTips(stored.historyTips),
          snapshotTriggers: pickSnapshotTriggers(stored.snapshotTriggers),
          shortcutBindings: sanitizeShortcutBindings(stored.shortcutBindings),
          foldSnapshotsAfterDays: pickChoice(
            stored.foldSnapshotsAfterDays,
            SNAPSHOT_FOLD_OPTIONS,
            DEFAULT_PREFERENCES.foldSnapshotsAfterDays
          ),
          historyComparison: pickChoice(
            stored.historyComparison,
            HISTORY_COMPARISONS,
            DEFAULT_INTERFACE.historyComparison
          ),
          shouldShowHistoryDetails: stored.shouldShowHistoryDetails === true,
          sidebarWidthPx: clampPaneWidth(
            stored.sidebarWidthPx ?? SIDEBAR_WIDTH.defaultPx,
            SIDEBAR_WIDTH
          ),
          agentPaneWidthPx: clampPaneWidth(
            stored.agentPaneWidthPx ?? AGENT_PANE_WIDTH.defaultPx,
            AGENT_PANE_WIDTH
          ),
          historyReadWidthPx: clampPaneWidth(
            stored.historyReadWidthPx ?? HISTORY_READ_WIDTH.defaultPx,
            HISTORY_READ_WIDTH
          ),
          agentPaneConversation: pickAgentPaneConversation(stored.agentPaneConversation),
        };
      },
      // `hydrateStores` hydrates this store once boot has loaded the settings.
      skipHydration: true,
    }
  )
);
