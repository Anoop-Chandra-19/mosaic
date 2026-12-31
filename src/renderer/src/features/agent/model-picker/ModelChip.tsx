import { useState, type ComponentProps } from 'react';
import { CaretDownIcon, PlusIcon, WarningIcon } from '@phosphor-icons/react';
import { AppButton } from '@/components/ui-kit';
import { cn } from '@/lib/utils';
import { useAgentSettingsStore } from '@/stores/agentSettingsStore';
import { useConversationStore } from '@/stores/conversationStore';
import { useIsNextModelLoading, useNextModel } from '@/stores/nextModel';
import { serverHost } from '@shared/model-providers/serverAddress';
import type { ModelProviderId } from '@shared/types/modelProviders';
import { MODEL_PROBLEM_WORDS } from './findModelProblem';
import { describeServerPlace } from './menuWords';
import { formatModelLabel, formatProviderName } from './modelLabel';
import { useModelProblem } from './useModelProblem';

/** Returns the address of the user's own server, or null if the provider needs a key. */
function useServerAddress(provider: ModelProviderId): string | null {
  return useAgentSettingsStore((s) => {
    if (provider === 'ollama') return s.ollamaAddress;
    return provider === 'openaiCompatible' ? s.openAiCompatibleAddress : null;
  });
}

/**
 * The button in the prompt box that shows the provider and model for the next message, and
 * opens the model menu. A long model name is shortened to fit. The provider's name is always
 * shown in full, so the user can see who receives their resume text. A warning icon appears if
 * the model can't run.
 */
export function ModelChip({ className, ...props }: ComponentProps<typeof AppButton>) {
  const { provider, model } = useNextModel();
  const isLoading = useIsNextModelLoading();
  const conversationId = useConversationStore((s) => s.conversationId);
  const problem = useModelProblem();
  const address = useServerAddress(provider);

  // The name is animated only when the user changes the model, not when the pane or another
  // conversation opens.
  const choiceKey = `${provider} ${model}`;
  const [shown, setShown] = useState({ choiceKey, conversationId, isLoading, hasChanged: false });
  if (
    shown.choiceKey !== choiceKey ||
    shown.conversationId !== conversationId ||
    shown.isLoading !== isLoading
  ) {
    const isSameConversation = shown.conversationId === conversationId && !shown.isLoading;
    setShown({ choiceKey, conversationId, isLoading, hasChanged: isSameConversation });
  }

  const providerName = formatProviderName(provider);
  const details = [
    providerName,
    address && describeServerPlace(address),
    address && serverHost(address),
    model ?? 'no model chosen',
    problem && MODEL_PROBLEM_WORDS[problem],
  ].filter(Boolean);

  return (
    <AppButton
      variant="value"
      size="xs"
      aria-label={`Model: ${details.join(', ')}. Change`}
      title={details.join(' · ')}
      className={cn(
        'group/chip h-[1.4375rem] max-w-full min-w-0 shrink px-1.5',
        model === null && 'bg-line text-foreground hover:bg-line-strong',
        // The conversation's model isn't known yet, so showing a name here could be wrong.
        isLoading && 'invisible',
        className
      )}
      {...props}
    >
      {model === null && <PlusIcon className="size-2.75" />}
      {problem && <WarningIcon className="size-2.75 text-warn" />}
      {/* A new key remounts the element, which restarts the animation. */}
      <span
        key={choiceKey}
        className={cn(
          'flex min-w-0 items-baseline',
          shown.hasChanged &&
            'duration-200 ease-settle motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1.5'
        )}
      >
        <span className="shrink-0">{providerName}</span>
        <span aria-hidden className="mx-1.25 shrink-0">
          ·
        </span>
        <span
          className={cn(
            'min-w-0 truncate',
            model !== null &&
              'text-ink-soft group-hover/chip:text-foreground group-data-[state=open]/chip:text-foreground'
          )}
        >
          {model === null ? 'Choose a model' : formatModelLabel(model)}
        </span>
      </span>
      {model !== null && (
        <CaretDownIcon className="size-2.25 text-ink-faint transition-transform duration-160 group-data-[state=open]/chip:rotate-180 motion-reduce:transition-none" />
      )}
    </AppButton>
  );
}
