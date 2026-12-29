import type { ReactNode } from 'react';
import { formatRelativeTime } from '@shared/time/formatTime';
import type { KeyedProvider, ModelListing, SecretsStatus } from '@shared/types/secrets';
import { isModelListed } from '@/lib/model-choice/matchModelNames';
import { readKeyState, type KeyState } from '@/lib/model-choice/readKeyState';
import { MODEL_PROVIDER_OPTION_BY_ID } from '@/lib/modelProviderOptions';
import { useKeyedModelList, type ModelListView } from '@/stores/modelListStore';
import { SettingRow } from '../../SettingRow';
import { KeyMessageLine } from './ApiKeyMessage';
import { ModelCombobox, ModelListResult } from './ModelCombobox';

/** The kinds of model left out of each provider's list, shown next to the number left out. */
const HIDDEN_KINDS: Record<KeyedProvider, string> = {
  anthropic: 'embeddings, speech, images',
  openai: 'embeddings, speech, images',
  google: 'embeddings, speech, images',
  openrouter: 'no tool use',
};

type FailedListing = Extract<ModelListing, { ok: false }>;

const LIST_FAILURES: Record<
  FailedListing['reason'],
  (label: string, httpStatus?: number) => string
> = {
  refused: (label) => `${label} turned the key down.`,
  unreachable: (label) => `Couldn’t reach ${label} for the list.`,
  failed: (label, httpStatus) =>
    `${label} answered with an error${httpStatus ? ` (${httpStatus})` : ''}.`,
  keychain: () => 'The keychain didn’t hand over the key.',
  'no-key': () => 'Save a key to see every model it can reach.',
};

/** Says why the request failed and, if an earlier list is still shown, how old that list is. */
function describeFailure(label: string, { reason, httpStatus, savedList }: FailedListing): string {
  const failure = LIST_FAILURES[reason](label, httpStatus);
  if (!savedList) return failure;
  return `${failure} This list was last updated ${formatRelativeTime(savedList.listedAt)}.`;
}

function describeListing(provider: KeyedProvider, listing: ModelListing): string {
  const label = MODEL_PROVIDER_OPTION_BY_ID[provider].label;
  if (!listing.ok) return describeFailure(label, listing);
  const { models, hiddenCount, listedAt } = listing.list;
  const count = `${models.length} chat ${models.length === 1 ? 'model' : 'models'}`;
  const others = hiddenCount === 1 ? '1 other' : `${hiddenCount} others`;
  const hidden = hiddenCount > 0 ? `, ${others} hidden (${HIDDEN_KINDS[provider]})` : '';
  return `${count} listed by ${label} ${formatRelativeTime(listedAt)}${hidden}`;
}

/** Returns the footer's text when there is no list yet or a request is running. */
function describeMissingList(
  provider: KeyedProvider,
  keyState: KeyState | null,
  isLoading: boolean
) {
  const label = MODEL_PROVIDER_OPTION_BY_ID[provider].label;
  if (isLoading) return `Asking ${label} for its models…`;
  return keyState === 'unchecked' || keyState === 'refused'
    ? 'Check the key to see every model it can reach.'
    : 'Save a key to see every model it can reach.';
}

function buildListFooter(
  provider: KeyedProvider,
  keyState: KeyState | null,
  { answer: listing, isWaiting, refresh }: ModelListView<ModelListing>
): ReactNode {
  if (!listing || isWaiting) return describeMissingList(provider, keyState, isWaiting);
  return (
    <ModelListResult
      words={describeListing(provider, listing)}
      actionLabel={listing.ok ? 'Refresh' : 'Try again'}
      onAction={refresh}
    />
  );
}

interface KeyedModelRowProps {
  /** True when AI is on. The model list is only requested then. */
  active: boolean;
  provider: KeyedProvider;
  status: SecretsStatus | null;
  /** The chosen model, or null if none is chosen. */
  model: string | null;
  onChange: (model: string) => void;
}

/**
 * This row sets the model for a provider that needs an API key. The user can pick from the
 * provider's list or type any name. If the name is not in the list, the row shows a warning.
 */
export function KeyedModelRow({ active, provider, status, model, onChange }: KeyedModelRowProps) {
  const label = MODEL_PROVIDER_OPTION_BY_ID[provider].label;
  const keyState = readKeyState(provider, status);
  const modelList = useKeyedModelList(active, provider, status?.saved[provider]);
  const listing = modelList.answer;
  // If a refresh failed, the row still offers the models from the last saved list.
  const list = listing?.ok ? listing.list : listing?.savedList;
  const isModelUnlisted =
    model !== null && listing?.ok === true && !isModelListed(listing.list.models, model);
  const hasCheckedKey = keyState === 'saved' || keyState === 'savedForSession';

  return (
    <SettingRow
      label="Model"
      description={
        <>
          {hasCheckedKey
            ? `Models ${label} lists for your key. Type to search.`
            : 'Pick from the list once a key is saved, or type a name.'}
          {model === null &&
            ' A provider’s mid-priced models are usually enough for resume writing.'}
          {isModelUnlisted && (
            <span className="mt-1.5 block">
              <KeyMessageLine tone="warn">
                Your key works, but {label} doesn’t offer “{model}” to it. Check the name, or pick
                one from the list.
              </KeyMessageLine>
            </span>
          )}
        </>
      }
    >
      <ModelCombobox
        provider={provider}
        model={model}
        listed={list?.models ?? []}
        footer={buildListFooter(provider, keyState, modelList)}
        onChange={onChange}
      />
    </SettingRow>
  );
}
