import type { KeyState } from '@/lib/model-choice/readKeyState';
import type {
  ModelProviderId,
  OllamaModels,
  OpenAiCompatibleModels,
} from '@shared/types/modelProviders';
import type { ModelListing } from '@shared/types/secrets';

/** Why a provider's list is missing. `httpStatus` is set if the provider answered with an error. */
export interface ListFailure {
  reason: 'unreachable' | 'failed' | 'keychain';
  httpStatus?: number;
}

/** A provider's model list, or the reason there isn't one yet. */
export type MenuList =
  | { status: 'ready'; models: string[]; withoutTools: string[] }
  | { status: 'loading' }
  /** The list was not requested, because the provider's key is missing or not checked. */
  | { status: 'notAsked' }
  | { status: 'keyRefused' }
  | { status: 'failed'; failure: ListFailure };

/** The information the model menu needs about one provider. */
export interface MenuProvider {
  id: ModelProviderId;
  /** The key's state, or null while it is still loading. */
  keyState: KeyState | null;
  /** The address of the user's own server. Null for a provider that needs a key. */
  address: string | null;
  list: MenuList;
  /** The provider's models that were used in past runs, most recent first. */
  used: string[];
}

const ready = (models: string[], withoutTools: string[]): MenuList => ({
  status: 'ready',
  models,
  withoutTools,
});

/**
 * Converts main's result for a provider that needs an API key into a `MenuList`. `answer` is
 * null until the first result arrives. `isWaiting` is true while a request is running.
 */
export function readKeyedList(
  keyState: KeyState | null,
  answer: ModelListing | null,
  isWaiting: boolean
): MenuList {
  if (keyState === 'refused') return { status: 'keyRefused' };
  if (keyState === 'none' || keyState === 'unchecked') return { status: 'notAsked' };
  if (answer?.ok) return ready(answer.list.models, answer.list.withoutTools);
  if (answer?.reason === 'refused') return { status: 'keyRefused' };
  // The request failed, but an older saved list is still useful.
  if (answer?.savedList) return ready(answer.savedList.models, answer.savedList.withoutTools);
  if (!answer || isWaiting) return { status: 'loading' };
  if (answer.reason === 'no-key') return { status: 'notAsked' };
  return { status: 'failed', failure: { reason: answer.reason, httpStatus: answer.httpStatus } };
}

function readFailedServer(isWaiting: boolean, reason: string): MenuList {
  if (isWaiting) return { status: 'loading' };
  return {
    status: 'failed',
    failure: { reason: reason === 'unreachable' ? 'unreachable' : 'failed' },
  };
}

export function readOllamaList(answer: OllamaModels | null, isWaiting: boolean): MenuList {
  if (!answer) return { status: 'loading' };
  if (!answer.ok) return readFailedServer(isWaiting, answer.reason);
  return ready(
    answer.models.filter((model) => model.canUseTools !== false).map((model) => model.name),
    answer.models.filter((model) => model.canUseTools === false).map((model) => model.name)
  );
}

export function readServerList(
  answer: OpenAiCompatibleModels | null,
  isWaiting: boolean
): MenuList {
  if (!answer) return { status: 'loading' };
  return answer.ok ? ready(answer.models, []) : readFailedServer(isWaiting, answer.reason);
}
