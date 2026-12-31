import { create } from 'zustand';
import type { RequestedModel } from '@shared/types/agentBridge';
import type { ModelProviderId } from '@shared/types/modelProviders';
import { useAgentSettingsStore, type ModelChoice } from './agentSettingsStore';
import { useConversationStore } from './conversationStore';
import { readLatestRun } from './latestRun';

/*
 * What the assistant's pane remembers until Mosaic closes. None of it is saved.
 *
 * - The open tab, and the Trace's filter, open runs and open record. They are stored here because
 *   the Trace is removed from the page while its tab is closed, and because a step in the
 *   conversation can open its record in the Trace. The conversation also marks the step whose
 *   record is open, and scrolls back to it when the user returns from the Trace.
 * - The model picked in each conversation. `nextModel` uses it for that conversation's next
 *   message. A pick also becomes the saved choice in `agentSettingsStore`, which new
 *   conversations start with.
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

/** A model picked in a conversation that already has a run. */
export interface ModelPick {
  picked: RequestedModel;
  /** The conversation's newest run when the model was picked, or null if it wasn't known. */
  runId: number | null;
  /** The saved choice from before the pick, which Undo restores. */
  savedBefore: ModelChoice;
  /** The saved choice after the pick. If it has changed since, Undo doesn't restore the old one. */
  savedAfter: ModelChoice;
}

interface AgentPaneState {
  tab: PaneTab;
  isOnlyFlagged: boolean;
  /** The runs the user opened or closed. Until they do either, only the newest run is open. */
  openedRuns: Record<number, boolean>;
  openCall: TraceCall | null;
  /** Null once the Trace has scrolled to it. */
  traceTarget: TraceTarget | null;
  /** By conversation ID. */
  modelPicks: Record<number, ModelPick>;
}

export const useAgentPaneStore = create<AgentPaneState>()(() => ({
  tab: 'conversation',
  isOnlyFlagged: false,
  openedRuns: {},
  openCall: null,
  traceTarget: null,
  modelPicks: {},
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

const readSavedChoice = (): ModelChoice => {
  const { provider, modelsByProvider } = useAgentSettingsStore.getState();
  return { provider, modelsByProvider };
};

/** Returns true if the saved choice hasn't changed since the pick. */
const isStillSaved = ({ savedAfter }: ModelPick, saved: ModelChoice): boolean =>
  savedAfter.provider === saved.provider && savedAfter.modelsByProvider === saved.modelsByProvider;

function setModelPick(conversationId: number, pick: ModelPick | null): void {
  useAgentPaneStore.setState((state) => {
    const { [conversationId]: _replaced, ...others } = state.modelPicks;
    return { modelPicks: pick ? { ...others, [conversationId]: pick } : others };
  });
}

/**
 * Chooses the model for the next message, and for new conversations. If the user picks several
 * models before sending, Undo goes back to the choice from before the first one.
 */
export function pickModel(provider: ModelProviderId, model: string): void {
  const before = readSavedChoice();
  useAgentSettingsStore.getState().chooseModel(provider, model);
  const { conversationId } = useConversationStore.getState();
  if (conversationId === null) return;

  const latestRun = readLatestRun();
  const runModel = latestRun?.model;
  if (runModel?.provider === provider && runModel.model === model) {
    return setModelPick(conversationId, null);
  }
  const runId = latestRun?.runId ?? null;
  const earlier = useAgentPaneStore.getState().modelPicks[conversationId];
  const isRepick = earlier?.runId === runId && isStillSaved(earlier, before);
  setModelPick(conversationId, {
    picked: { provider, model },
    runId,
    savedBefore: isRepick ? earlier.savedBefore : before,
    savedAfter: readSavedChoice(),
  });
}

/** Goes back to the model the open conversation last used, and restores the saved choice. */
export function undoModelPick(): void {
  const { conversationId } = useConversationStore.getState();
  if (conversationId === null) return;
  const pick = useAgentPaneStore.getState().modelPicks[conversationId];
  if (!pick) return;
  if (isStillSaved(pick, readSavedChoice())) {
    useAgentSettingsStore.getState().restoreModelChoice(pick.savedBefore);
  }
  setModelPick(conversationId, null);
}
