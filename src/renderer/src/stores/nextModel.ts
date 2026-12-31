import type { RequestedModel } from '@shared/types/agentBridge';
import type { RunModel } from '@shared/types/agentConversation';
import type { ModelProviderId } from '@shared/types/modelProviders';
import { useAgentPaneStore } from './agentPaneStore';
import { findChosenModel, isKnownProvider, useAgentSettingsStore } from './agentSettingsStore';
import { useConversationStore } from './conversationStore';
import { findNewestMessage } from './latestRun';
import { useRunStore } from './runStore';

/** The provider and model that the next message in the open conversation will use. */
export interface NextModel {
  provider: ModelProviderId;
  /** Null until the user chooses a model for this provider. */
  model: string | null;
}

interface ModelSources {
  /** The model picked in this conversation, if any. */
  picked: RequestedModel | null;
  /** The model of the conversation's last run, if it has one. */
  lastUsed: RunModel | null;
  /** The choice in the settings, which new conversations start with. */
  saved: NextModel;
}

/**
 * Finds the model for the next message. A model picked in the conversation comes first, then
 * the model the conversation last used, then the saved choice.
 */
export function findNextModel({ picked, lastUsed, saved }: ModelSources): NextModel {
  if (picked) return { provider: picked.provider, model: picked.model };
  if (lastUsed && isKnownProvider(lastUsed.provider)) {
    return { provider: lastUsed.provider, model: lastUsed.model };
  }
  return saved;
}

export function useNextModel(): NextModel {
  const conversationId = useConversationStore((s) => s.conversationId);
  const lastUsed = useConversationStore((s) => findNewestMessage(s)?.runModel ?? null);
  const picked = useAgentPaneStore((s) =>
    conversationId === null ? null : (s.modelPicks[conversationId]?.picked ?? null)
  );
  const provider = useAgentSettingsStore((s) => s.provider);
  const model = useAgentSettingsStore((s) => findChosenModel(s.modelsByProvider, s.provider));
  return findNextModel({ picked, lastUsed, saved: { provider, model } });
}

/** Returns the model to send with a message, or null if the user hasn't chosen one. */
export function readModelToSend(): RequestedModel | null {
  const conversation = useConversationStore.getState();
  const { conversationId } = conversation;
  const { modelPicks } = useAgentPaneStore.getState();
  const { provider, modelsByProvider } = useAgentSettingsStore.getState();
  const next = findNextModel({
    picked: conversationId === null ? null : (modelPicks[conversationId]?.picked ?? null),
    lastUsed: findNewestMessage(conversation)?.runModel ?? null,
    saved: { provider, model: findChosenModel(modelsByProvider, provider) },
  });
  return next.model === null ? null : { provider: next.provider, model: next.model };
}

/**
 * Returns true while an opened conversation's messages are being read, because the model it
 * last used isn't known yet. A conversation whose first run has just started isn't loading.
 */
export function useIsNextModelLoading(): boolean {
  const conversationId = useConversationStore((s) => s.conversationId);
  const hasMessages = useConversationStore((s) => findNewestMessage(s) !== null);
  const hasLiveRun = useRunStore((s) => s.live?.conversationId === conversationId);
  return conversationId !== null && !hasMessages && !hasLiveRun;
}
