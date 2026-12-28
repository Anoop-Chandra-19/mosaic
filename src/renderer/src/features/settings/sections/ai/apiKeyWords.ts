import { MODEL_PROVIDER_OPTION_BY_ID } from '@/lib/modelProviderOptions';
import { formatRelativeTime } from '@shared/time/formatTime';
import type { KeyedProvider, SavedKey, SecretsStatus } from '@shared/types/secrets';

/** Names the keys that Forget couldn't confirm were deleted, and says where to look for them. */
export function describeUnconfirmedKeys(providers: KeyedProvider[]): string {
  const labels = providers.map((provider) => MODEL_PROVIDER_OPTION_BY_ID[provider].label);
  const list = new Intl.ListFormat('en', { type: 'conjunction' }).format(labels);
  return `Your keychain wouldn’t let Mosaic clear any ${list} keys left there from before. Look for Mosaic in your keychain app and delete what you find.`;
}

/** "an OpenAI", "a Google". */
export const withArticle = (label: string) => `${/^[AEIOU]/.test(label) ? 'an' : 'a'} ${label}`;

function describeWhere(saved: SavedKey, keychain: SecretsStatus['keychain']): string {
  if (saved.where === 'keychain') return 'in your keychain';
  // If there is no keychain, the user didn't choose this, so the text doesn't say they did.
  return keychain === 'unavailable'
    ? 'until Mosaic closes'
    : 'for this session, forgotten when Mosaic closes';
}

function describeChecked({ checkedAt, refusedAt }: SavedKey, label: string, now: number): string {
  if (refusedAt !== undefined) return `${label} refused it ${formatRelativeTime(refusedAt, now)}`;
  return checkedAt === null ? 'Not checked yet' : `Checked ${formatRelativeTime(checkedAt, now)}`;
}

/** Returns two lines about a saved key: when and where it was saved, and its last check result. */
export function describeSavedKey(
  saved: SavedKey,
  keychain: SecretsStatus['keychain'],
  label: string,
  now: number = Date.now()
): { savedLine: string; checkedLine: string } {
  return {
    savedLine: `Saved ${formatRelativeTime(saved.savedAt, now)} ${describeWhere(saved, keychain)}`,
    checkedLine: describeChecked(saved, label, now),
  };
}
