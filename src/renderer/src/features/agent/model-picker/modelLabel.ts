import { MODEL_PROVIDER_OPTION_BY_ID } from '@/lib/modelProviderOptions';
import { shortModelName } from '@/lib/shortModelName';
import type { ModelProviderId } from '@shared/types/modelProviders';

/**
 * Shortens a model's name for the prompt box by removing the vendor, release date and file
 * extension. For example, `openai/gpt-5.6-terra` becomes `gpt-5.6-terra`. Use this only for
 * display. Mosaic stores and sends the full name.
 */
export function formatModelLabel(model: string): string {
  const name = shortModelName(model).split('/').at(-1) || model;
  return name
    .replace(/[-@](\d{8}|\d{4}-\d{2}-\d{2})$/, '')
    .replace(/\.gguf$/i, '')
    .replace(/^claude-/, 'claude ');
}

/**
 * Returns the provider's name for the prompt box and the model menu. An OpenAI-compatible
 * server is called "Your server", so nobody thinks their resume text is sent to OpenAI.
 */
export const formatProviderName = (provider: ModelProviderId): string =>
  provider === 'openaiCompatible' ? 'Your server' : MODEL_PROVIDER_OPTION_BY_ID[provider].label;
