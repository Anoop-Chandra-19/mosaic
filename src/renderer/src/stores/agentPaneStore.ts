import { create } from 'zustand';
import type { ModelProviderId } from '@shared/types/modelProviders';
import { findChosenModel, useAgentSettingsStore, type ModelChoice } from './agentSettingsStore';
import { readLatestRun } from './latestRun';

/*
 * What the assistant's pane remembers until Mosaic closes. None of it is saved.
 *
 * - The open tab, and the Trace's filter, open runs and open record. They are stored here because
 *   the Trace is removed from the page while its tab is closed, and because a step in the
 *   conversation can open its record in the Trace. The conversation also marks the step whose
 *   record is open, and scrolls back to it when the user returns from the Trace.
 * - The last model picked in the model menu, so the pick can be undone. The chosen model itself
 *   is in `agentSettingsStore`.
 */

export type PaneTab = 'conversation' | 'trace';

export interface TraceCall {
  runId: number;
  callId: string;
}

/** What the Trace should scroll to: a step's record, or the run itself if `callId` is null. */
export interface TraceTarget {
  runId: number;
  callId: string | null;
}

/**
 * A pick can be undone only in the conversation it was made in, until that conversation's next
 * run starts or the model is changed again somewhere else.
 */
export interface ModelPick {
  /** The conversation's newest run when the model was picked. */
  runId: number;
  /** The choice that Undo restores. */
  before: ModelChoice;
  /** The choice after the pick. If the settings no longer match it, something else changed them. */
  after: ModelChoice;
}

interface AgentPaneState {
  tab: PaneTab;
  isOnlyFlagged: boolean;
  /** The runs the user opened or closed. Until they do either, only the newest run is open. */
  openedRuns: Record<number, boolean>;
  openCall: TraceCall | null;
  /** Null once the Trace has scrolled to it. */
  traceTarget: TraceTarget | null;
  /** Null when there is no pick to undo. */
  modelPick: ModelPick | null;
}

export const useAgentPaneStore = create<AgentPaneState>()(() => ({
  tab: 'conversation',
  isOnlyFlagged: false,
  openedRuns: {},
  openCall: null,
  traceTarget: null,
  modelPick: null,
}));

/** Opens a tab. The Trace scrolls to its open record, if there is one. */
export function setPaneTab(tab: PaneTab): void {
  useAgentPaneStore.setState((state) => ({
    tab,
    traceTarget: tab === 'trace' ? state.openCall : null,
  }));
}

export function setOnlyFlagged(isOnlyFlagged: boolean): void {
  useAgentPaneStore.setState({ isOnlyFlagged });
}

export function setRunOpen(runId: number, isOpen: boolean): void {
  useAgentPaneStore.setState((state) => ({
    openedRuns: { ...state.openedRuns, [runId]: isOpen },
  }));
}

export const isSameCall = (call: TraceCall | null, runId: number, callId: string): boolean =>
  call !== null && call.runId === runId && call.callId === callId;

export function toggleTraceCall(runId: number, callId: string): void {
  useAgentPaneStore.setState((state) => ({
    openCall: isSameCall(state.openCall, runId, callId) ? null : { runId, callId },
  }));
}

/** Opens the Trace on a step's record, or at the top of a run. */
export function showInTrace({ runId, callId }: TraceTarget): void {
  useAgentPaneStore.setState((state) => ({
    tab: 'trace',
    traceTarget: { runId, callId },
    openedRuns: { ...state.openedRuns, [runId]: true },
    openCall: callId === null ? null : { runId, callId },
  }));
}

/** Shows the Conversation tab and closes everything in the Trace, for a change of conversation. */
export function resetPaneView(): void {
  useAgentPaneStore.setState({
    tab: 'conversation',
    openedRuns: {},
    openCall: null,
    traceTarget: null,
  });
}

export function clearTraceTarget(): void {
  useAgentPaneStore.setState({ traceTarget: null });
}

const readModelChoice = (): ModelChoice => {
  const { provider, modelsByProvider } = useAgentSettingsStore.getState();
  return { provider, modelsByProvider };
};

const isSameModel = (a: ModelChoice, b: ModelChoice) =>
  a.provider === b.provider &&
  findChosenModel(a.modelsByProvider, a.provider) ===
    findChosenModel(b.modelsByProvider, b.provider);

/** Returns true if Undo can still restore the choice from before the pick. */
export const canUndoModelPick = (
  pick: ModelPick | null,
  runId: number,
  current: ModelChoice
): pick is ModelPick =>
  pick !== null &&
  pick.runId === runId &&
  pick.after.provider === current.provider &&
  pick.after.modelsByProvider === current.modelsByProvider;

/**
 * Chooses the model for the next message. If the user picks several models before sending,
 * Undo goes back to the choice from before the first one.
 */
export function pickModel(provider: ModelProviderId, model: string): void {
  const before = readModelChoice();
  useAgentSettingsStore.getState().chooseModel(provider, model);
  const after = readModelChoice();
  const runId = readLatestRun()?.runId;
  if (runId === undefined) return useAgentPaneStore.setState({ modelPick: null });

  const { modelPick } = useAgentPaneStore.getState();
  const first = canUndoModelPick(modelPick, runId, before) ? modelPick.before : before;
  useAgentPaneStore.setState({
    modelPick: isSameModel(first, after) ? null : { runId, before: first, after },
  });
}

/** Restores the choice from before the pick. */
export function undoModelPick(): void {
  const { modelPick } = useAgentPaneStore.getState();
  if (modelPick) useAgentSettingsStore.getState().restoreModelChoice(modelPick.before);
  useAgentPaneStore.setState({ modelPick: null });
}
