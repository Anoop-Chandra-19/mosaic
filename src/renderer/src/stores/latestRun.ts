import type { RunModel, TranscriptMessage } from '@shared/types/agentConversation';
import { useConversationStore } from './conversationStore';
import { useRunStore, type LiveRun } from './runStore';

/** The newest run in the open conversation. */
export interface LatestRun {
  runId: number;
  /** The model the run uses. Null for a new run until its first message has been read. */
  model: RunModel | null;
  isRunning: boolean;
}

type ConversationState = ReturnType<typeof useConversationStore.getState>;

/**
 * Returns the conversation's newest message. When the user has scrolled far back, `messages`
 * doesn't include the newest ones, but `lastRun` does.
 */
export const findNewestMessage = (state: ConversationState): TranscriptMessage | null =>
  (state.hasNewer ? state.lastRun : state.messages).at(-1) ?? null;

const findLiveRun = (live: LiveRun | null, conversationId: number | null): LiveRun | null =>
  live !== null && live.conversationId === conversationId ? live : null;

function buildLatestRun(
  newest: TranscriptMessage | null,
  liveRunId: number | null,
  isRunning: boolean
): LatestRun | null {
  const runId = liveRunId ?? newest?.runId ?? null;
  if (runId === null) return null;
  return { runId, model: newest?.runId === runId ? newest.runModel : null, isRunning };
}

/** Returns the open conversation's newest run, or null if it has none. */
export function useLatestRun(): LatestRun | null {
  const newest = useConversationStore(findNewestMessage);
  const conversationId = useConversationStore((s) => s.conversationId);
  const liveRunId = useRunStore((s) => findLiveRun(s.live, conversationId)?.runId ?? null);
  const isRunning = useRunStore((s) => findLiveRun(s.live, conversationId)?.hasEnded === false);
  return buildLatestRun(newest, liveRunId, isRunning);
}

/** The same as `useLatestRun`, for code outside a component. */
export function readLatestRun(): LatestRun | null {
  const conversation = useConversationStore.getState();
  const live = findLiveRun(useRunStore.getState().live, conversation.conversationId);
  return buildLatestRun(
    findNewestMessage(conversation),
    live?.runId ?? null,
    live?.hasEnded === false
  );
}
