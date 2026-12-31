import { useEffect, useRef, useState } from 'react';
import { GearSixIcon, InfoIcon, PlusIcon } from '@phosphor-icons/react';
import {
  AppCommand,
  AppCommandList,
  AppCommandSearch,
  AppPopoverContent,
  Text,
} from '@/components/ui-kit';
import { easeHeightChanges } from '@/lib/motion/easeHeightChanges';
import { modelsService } from '@/lib/services/modelsService';
import { findChosenModel, useAgentSettingsStore } from '@/stores/agentSettingsStore';
import { useLatestRun } from '@/stores/latestRun';
import { pickModel } from '@/stores/agentPaneStore';
import { useOverlayStore } from '@/stores/overlayStore';
import type { ModelProviderId, UsedModel } from '@shared/types/modelProviders';
import { buildRowValue, canUseTypedName, listMenuModels } from './listMenuModels';
import { MenuRow } from './MenuModelRow';
import { describeListChange } from './menuWords';
import { formatModelLabel, formatProviderName } from './modelLabel';
import { ListButton, ModelMenuGroup } from './ModelMenuGroup';
import { useMenuProviders, type RefreshableProvider } from './useMenuProviders';

/*
 * This is the menu for choosing the assistant's model. It opens above the prompt box when the
 * user clicks the model's name (`ModelChip`), enters `/model`, or presses "Choose a model" on a
 * notice. It changes the same setting as Settings › AI, starting with the next message.
 *
 * `useMenuProviders` requests each provider's model list, and `menuProvider` converts the
 * results. `listMenuModels` groups the models by provider and applies the search.
 * `ModelMenuGroup` and `MenuModelRow` render the groups, with text from `menuWords`.
 * `ModelChip` uses `useModelProblem` to show a warning.
 *
 * `ModelChangeLines` tells the user when the next message will use a different model from the
 * newest run. `useModelChange` works that out from the settings and the run. It uses
 * `agentPaneStore`, which remembers the pick for Undo.
 *
 * The prompt box imports `ModelChip`, `ModelMenu` and `NextModelInBox`. The transcript imports
 * `NextModelInTranscript`.
 */

/** Joins names as in "Google, OpenRouter or Ollama". British English has no comma before "or". */
const NAME_LIST_FORMAT = new Intl.ListFormat('en-GB', { type: 'disjunction' });

function describeSetupLink(notSetUp: ModelProviderId[]): string {
  if (notSetUp.length === 0) return 'AI settings…';
  return `Set up ${NAME_LIST_FORMAT.format(notSetUp.map(formatProviderName))}…`;
}

/**
 * Returns the models used in past runs, or null until they have loaded. They are read again
 * each time the menu opens.
 */
function useUsedModels(isOpen: boolean): UsedModel[] | null {
  const [usedModels, setUsedModels] = useState<UsedModel[] | null>(null);
  useEffect(() => {
    if (isOpen) void modelsService.usedModels().then(setUsedModels);
  }, [isOpen]);
  return usedModels;
}

/** Returns the text screen readers announce when a provider's list loads or fails. */
function useListAnnouncement(providers: RefreshableProvider[]): string {
  const [announced, setAnnounced] = useState({ providers, words: '' });
  const statusOf = (list: RefreshableProvider[]) =>
    list.map((provider) => `${provider.id} ${provider.list.status}`).join();
  if (statusOf(announced.providers) !== statusOf(providers)) {
    const changes = providers.flatMap((provider) => {
      const before = announced.providers.find((each) => each.id === provider.id);
      return (before && describeListChange(before, provider)) ?? [];
    });
    setAnnounced({ providers, words: changes.join(' ') });
  }
  return announced.words;
}

/** Shown while a run is going, because picking a model doesn't change the run's model. */
function RunModelLine() {
  const latestRun = useLatestRun();
  if (!latestRun?.isRunning || !latestRun.model) return null;
  return (
    <Text
      as="p"
      variant="secondary"
      className="flex items-start gap-1.75 px-3 pt-0.5 pb-2 text-ink-muted"
    >
      <InfoIcon aria-hidden className="mt-0.75 size-3 shrink-0" />
      <span className="min-w-0 text-pretty">
        This reply uses{' '}
        <b className="font-control text-foreground">{formatModelLabel(latestRun.model.model)}</b>.
        Your next message will use the model you choose here.
      </span>
    </Text>
  );
}

interface MenuBodyProps {
  usedModels: UsedModel[];
  query: string;
  onQueryChange: (query: string) => void;
  onPick: (provider: ModelProviderId, model: string) => void;
  onOpenSettings: () => void;
}

function MenuBody({ usedModels, query, onQueryChange, onPick, onOpenSettings }: MenuBodyProps) {
  const provider = useAgentSettingsStore((s) => s.provider);
  const model = useAgentSettingsStore((s) => findChosenModel(s.modelsByProvider, s.provider));
  const { providers, notSetUp } = useMenuProviders(usedModels);
  const announcement = useListAnnouncement(providers);
  const [opened, setOpened] = useState<ModelProviderId[]>([]);
  const [retried, setRetried] = useState<ModelProviderId[]>([]);
  const [highlighted, setHighlighted] = useState(
    model === null ? '' : buildRowValue(provider, model)
  );
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const typed = query.trim();
  const groups = listMenuModels({ providers, current: { provider, model }, query: typed, opened });
  const findProvider = (id: ModelProviderId) => providers.find((each) => each.id === id);
  const isListReady = findProvider(provider)?.list.status === 'ready';

  return (
    <AppCommand
      // The command list also uses this as the search field's accessible name.
      label="Search models"
      value={highlighted}
      onValueChange={setHighlighted}
      className="h-auto min-h-0 flex-1"
    >
      <span role="status" className="sr-only">
        {announcement}
      </span>
      <div className="px-2 pt-2 pb-1.5">
        <AppCommandSearch
          ref={searchRef}
          value={query}
          onValueChange={(text) => {
            onQueryChange(text);
            listRef.current?.scrollTo({ top: 0 });
          }}
          placeholder="Search models"
          spellCheck={false}
          autoComplete="off"
        />
      </div>
      <RunModelLine />
      <AppCommandList
        ref={listRef}
        className="scroll-pt-8 overscroll-contain border-t border-line px-1 pt-0 pb-1.25"
      >
        {groups.map((group) => (
          <ModelMenuGroup
            key={group.provider.id}
            group={group}
            query={typed}
            hasRetried={retried.includes(group.provider.id)}
            onPick={(name) => onPick(group.provider.id, name)}
            onOpenList={() => {
              setOpened([...opened, group.provider.id]);
              searchRef.current?.focus({ preventScroll: true });
            }}
            onRetry={() => {
              setRetried([...retried, group.provider.id]);
              findProvider(group.provider.id)?.refresh();
              searchRef.current?.focus({ preventScroll: true });
            }}
            onOpenSettings={onOpenSettings}
          />
        ))}
        {canUseTypedName(groups, typed) && (
          <MenuRow
            value={`Use “${typed}”`}
            icon={<PlusIcon aria-hidden className="size-2.75" />}
            tag={`${isListReady ? 'Not listed' : 'Not checked'} · ${formatProviderName(provider)}`}
            onPick={() => onPick(provider, typed)}
          >
            Use “{typed}”
          </MenuRow>
        )}
      </AppCommandList>
      <ListButton
        onClick={onOpenSettings}
        className="h-auto min-h-8 justify-between gap-2 rounded-none border-t border-line px-3 py-1.25 text-left text-pretty whitespace-normal"
      >
        {describeSetupLink(notSetUp)}
        <GearSixIcon />
      </ListButton>
    </AppCommand>
  );
}

interface ModelMenuProps {
  isOpen: boolean;
  onClose: () => void;
  /** Puts the cursor back in the prompt box. */
  onFocusBox: () => void;
}

/** The menu's panel. It goes inside the `AppPopover` whose anchor is the prompt box. */
export function ModelMenu({ isOpen, onClose, onFocusBox }: ModelMenuProps) {
  const usedModels = useUsedModels(isOpen);
  const openSettings = useOverlayStore((s) => s.openSettings);
  const [query, setQuery] = useState('');
  const [heldHeightPx, setHeldHeightPx] = useState<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Closing the menu normally focuses the prompt box. This is false if the menu closed because
  // the user clicked somewhere else or opened Settings, so the focus isn't taken from there.
  const shouldFocusBoxRef = useRef(true);

  // The search is cleared when the menu opens. Clearing it on close would change the list while
  // the menu is still fading out.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setQuery('');
      setHeldHeightPx(null);
    }
  }

  // The first time, the menu waits for the used models to load. Showing it earlier would make
  // the rows move when they load.
  if (usedModels === null) return null;

  /**
   * The bottom of the menu is fixed above the prompt box, so a shorter list would move the
   * search field down while the user types. To prevent that, the menu's height when typing
   * starts becomes its minimum height.
   */
  const handleQueryChange = (text: string) => {
    if (heldHeightPx === null) setHeldHeightPx(panelRef.current?.offsetHeight ?? null);
    setQuery(text);
  };
  const isSearching = query !== '';

  return (
    <AppPopoverContent
      ref={(panel) => {
        panelRef.current = panel;
        // Height changes are animated, except while searching, when results should be instant.
        const stopEasing = isSearching ? undefined : easeHeightChanges(panel);
        return () => {
          panelRef.current = null;
          stopEasing?.();
        };
      }}
      side="top"
      align="start"
      sideOffset={6}
      aria-label="Choose a model"
      onOpenAutoFocus={() => (shouldFocusBoxRef.current = true)}
      onInteractOutside={() => (shouldFocusBoxRef.current = false)}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (shouldFocusBoxRef.current) onFocusBox();
      }}
      style={{ minHeight: heldHeightPx ?? undefined }}
      className="flex max-h-[min(25rem,var(--radix-popover-content-available-height,25rem))] w-(--radix-popover-trigger-width) origin-[3.75rem_100%] flex-col overflow-hidden p-0 text-support duration-160 ease-settle data-[side=top]:slide-in-from-bottom-1.5 data-[state=closed]:pointer-events-none data-[state=closed]:duration-100 data-[state=closed]:ease-in data-[state=closed]:zoom-out-100 data-[state=closed]:slide-out-to-bottom-0.75 data-[state=open]:zoom-in-98 motion-reduce:animate-none"
    >
      <MenuBody
        usedModels={usedModels}
        query={query}
        onQueryChange={handleQueryChange}
        onPick={(provider, model) => {
          pickModel(provider, model);
          onClose();
        }}
        onOpenSettings={() => {
          shouldFocusBoxRef.current = false;
          onClose();
          openSettings('ai');
        }}
      />
    </AppPopoverContent>
  );
}
