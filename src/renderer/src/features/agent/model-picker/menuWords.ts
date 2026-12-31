import { isLocalServerAddress, serverHost } from '@shared/model-providers/serverAddress';
import type { ListFailure, MenuProvider } from './menuProvider';
import { formatProviderName } from './modelLabel';

/* These functions write the model menu's text about a provider: its status and its errors. */

export interface ProviderStatus {
  text: string;
  isWarning: boolean;
}

/** Returns whether the server is on this computer or another one. Resume text is sent there. */
export const describeServerPlace = (address: string): string =>
  isLocalServerAddress(address) ? 'On your computer' : 'On another computer';

/** Returns the status shown on the right of a provider's heading, or null if it has none. */
export function describeProviderStatus({
  list,
  keyState,
  address,
}: MenuProvider): ProviderStatus | null {
  const warn = (text: string): ProviderStatus => ({ text, isWarning: true });
  if (list.status === 'keyRefused') return warn('Key refused');
  if (address !== null) {
    const isDown = list.status === 'failed' && list.failure.reason === 'unreachable';
    return isDown
      ? warn('Not answering')
      : { text: describeServerPlace(address), isWarning: false };
  }
  if (keyState === 'unchecked') return warn('Key not checked');
  return keyState === 'none' ? warn('No key') : null;
}

/** Returns the provider's name for the middle of a sentence, such as "Is your server running?" */
const nameInSentence = ({ id }: MenuProvider) =>
  id === 'openaiCompatible' ? 'your server' : formatProviderName(id);

/** `hasModelsAbove` is true if the menu already shows some of the provider's models. */
export const describeLoading = (hasModelsAbove: boolean): string =>
  hasModelsAbove ? 'Loading more models…' : 'Loading models…';

/** A sentence that can have an address in the middle, which the menu shows in code type. */
export interface FailureWords {
  before: string;
  address?: string;
  after?: string;
}

function describeServerFailure(
  provider: MenuProvider,
  address: string,
  { reason }: ListFailure,
  hasRetried: boolean
): FailureWords {
  const host = serverHost(address);
  if (reason !== 'unreachable') {
    return {
      before: 'The server at ',
      address: host,
      after: ' answered, but didn’t send a list of models.',
    };
  }
  const question = isLocalServerAddress(address)
    ? `Is ${nameInSentence(provider)} running?`
    : 'Is that computer on?';
  return {
    before: hasRetried ? 'Still nothing at ' : 'Nothing answers at ',
    address: host,
    after: `. ${question}`,
  };
}

/** Explains why the list couldn't load. `hasRetried` is true after the user pressed Try again. */
export function describeFailure(
  provider: MenuProvider,
  failure: ListFailure,
  { hasRetried, hasModelsAbove }: { hasRetried: boolean; hasModelsAbove: boolean }
): FailureWords {
  if (provider.address !== null) {
    return describeServerFailure(provider, provider.address, failure, hasRetried);
  }
  const name = formatProviderName(provider.id);
  if (failure.reason === 'keychain') {
    return { before: 'Mosaic couldn’t read the key from your keychain.' };
  }
  if (failure.reason === 'failed') {
    const code = failure.httpStatus === undefined ? '' : ` (${failure.httpStatus})`;
    return { before: `${name} answered with an error${code}.` };
  }
  if (hasRetried) return { before: `Still couldn’t reach ${name}.` };
  return { before: `Couldn’t reach ${name} to load ${hasModelsAbove ? 'more' : 'its'} models.` };
}

/**
 * Returns the label of the button that opens Settings to add, check or replace the provider's
 * key. Returns null if the key has no problem.
 */
export function describeKeyFix({ list, keyState }: MenuProvider): string | null {
  if (list.status === 'keyRefused') return 'Replace the key in Settings…';
  if (keyState === 'none') return 'Add a key in Settings…';
  return keyState === 'unchecked' ? 'Check the key in Settings…' : null;
}

/** Tells screen readers that a list loaded or failed. Returns null if neither happened. */
export function describeListChange(before: MenuProvider, after: MenuProvider): string | null {
  if (before.list.status !== 'loading') return null;
  const name = formatProviderName(after.id);
  if (after.list.status === 'ready') return `Models from ${name} loaded.`;
  return after.list.status === 'failed' ? `Couldn’t load models from ${name}.` : null;
}
