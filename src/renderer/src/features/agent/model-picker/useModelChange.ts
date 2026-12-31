import { useState } from 'react';
import { useAgentPaneStore } from '@/stores/agentPaneStore';
import { useConversationStore } from '@/stores/conversationStore';
import { useLatestRun, type LatestRun } from '@/stores/latestRun';
import type { RequestedModel } from '@shared/types/agentBridge';
import { formatModelLabel, formatProviderName } from './modelLabel';

/** The user picked a different model from the one the conversation's newest run uses. */
export interface ModelChange {
  /** The provider and model for the next message, such as "OpenAI · gpt-6". */
  next: string;
  /** The name of the newest run's model. */
  runModel: string;
  /** True while that run is still going. */
  isRunning: boolean;
}

/**
 * Returns the change of model to tell the user about, or null if there is none. Without a pick
 * there is none, because the conversation then keeps the model it last used.
 */
export function findModelChange(
  picked: RequestedModel | null,
  latestRun: LatestRun | null
): ModelChange | null {
  if (!picked || !latestRun?.model) return null;
  const { provider, model } = latestRun.model;
  if (provider === picked.provider && model === picked.model) return null;
  return {
    next: `${formatProviderName(picked.provider)} · ${formatModelLabel(picked.model)}`,
    runModel: formatModelLabel(model),
    isRunning: latestRun.isRunning,
  };
}

export function useModelChange(): ModelChange | null {
  const conversationId = useConversationStore((s) => s.conversationId);
  const picked = useAgentPaneStore((s) =>
    conversationId === null ? null : (s.modelPicks[conversationId]?.picked ?? null)
  );
  return findModelChange(picked, useLatestRun());
}

/**
 * Returns the change, or the previous one after it becomes null. A line that is folding away
 * still needs its text.
 */
export function useLastModelChange(change: ModelChange | null): ModelChange | null {
  const [last, setLast] = useState(change);
  if (change && (change.next !== last?.next || change.runModel !== last.runModel)) {
    setLast(change);
  }
  return change ?? last;
}
