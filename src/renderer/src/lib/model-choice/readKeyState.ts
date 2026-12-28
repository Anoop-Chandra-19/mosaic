import type { ModelProviderId } from '@shared/types/modelProviders';
import { isKeyedProvider, type SecretsStatus } from '@shared/types/secrets';

/** The state of a provider's API key. `local` means the provider needs no key, such as Ollama. */
export type KeyState = 'local' | 'none' | 'refused' | 'unchecked' | 'saved' | 'savedForSession';

/** Returns the state of the provider's key, or null while `status` is still loading. */
export function readKeyState(
  provider: ModelProviderId,
  status: SecretsStatus | null
): KeyState | null {
  if (!isKeyedProvider(provider)) return 'local';
  if (!status) return null;
  const saved = status.saved[provider];
  if (!saved) return 'none';
  if (saved.refusedAt !== undefined) return 'refused';
  if (saved.checkedAt === null) return 'unchecked';
  return saved.where === 'session' ? 'savedForSession' : 'saved';
}
