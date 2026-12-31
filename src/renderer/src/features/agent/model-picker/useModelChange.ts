import { useState } from 'react';
import { findChosenModel, useAgentSettingsStore } from '@/stores/agentSettingsStore';
import { useLatestRun, type LatestRun } from '@/stores/latestRun';
import { canUndoModelPick, useAgentPaneStore } from '@/stores/agentPaneStore';
import type { ModelProviderId } from '@shared/types/modelProviders';
import { formatModelLabel, formatProviderName } from './modelLabel';

/** The next message will use a different model from the conversation's newest run. */
export interface ModelChange {
  /** The provider and model for the next message, such as "OpenAI · gpt-6". */
  next: string;
  /** The name of the newest run's model. */
  runModel: string;
  /** True while that run is still going. */
  isRunning: boolean;
  /** True if the user picked the model in this conversation and can still undo it. */
  canUndo: boolean;
}

/**
 * Returns the change of model to tell the user about, or null if there is none. There is none
 * in a conversation without runs, or while the newest run's model is unknown.
 */
export function findModelChange(
  chosen: { provider: ModelProviderId; model: string | null },
  latestRun: LatestRun | null,
  canUndo: boolean
): ModelChange | null {
  if (chosen.model === null || !latestRun?.model) return null;
  const { provider, model } = latestRun.model;
  if (provider === chosen.provider && model === chosen.model) return null;
  return {
    next: `${formatProviderName(chosen.provider)} · ${formatModelLabel(chosen.model)}`,
    runModel: formatModelLabel(model),
    isRunning: latestRun.isRunning,
    canUndo,
  };
}

export function useModelChange(): ModelChange | null {
  const provider = useAgentSettingsStore((s) => s.provider);
  const modelsByProvider = useAgentSettingsStore((s) => s.modelsByProvider);
  const latestRun = useLatestRun();
  const pick = useAgentPaneStore((s) => s.modelPick);
  const canUndo =
    latestRun !== null && canUndoModelPick(pick, latestRun.runId, { provider, modelsByProvider });
  const chosen = { provider, model: findChosenModel(modelsByProvider, provider) };
  return findModelChange(chosen, latestRun, canUndo);
}

const isSameChange = (a: ModelChange, b: ModelChange) =>
  a.next === b.next && a.runModel === b.runModel && a.canUndo === b.canUndo;

/**
 * Returns the change, or the previous one after it becomes null. A line that is folding away
 * still needs its text.
 */
export function useLastModelChange(change: ModelChange | null): ModelChange | null {
  const [last, setLast] = useState(change);
  if (change && (!last || !isSameChange(change, last))) setLast(change);
  return change ?? last;
}
