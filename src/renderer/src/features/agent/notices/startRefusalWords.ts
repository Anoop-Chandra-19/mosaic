import { MODEL_PROVIDER_OPTION_BY_ID } from '@/lib/modelProviderOptions';
import type { NoticeRefusalReason } from '@/stores/agentNoticeStore';
import type { NextModel } from '@/stores/nextModel';
import type { NoticeAction, NoticeWords } from './noticeWords';

/*
 * The text the pane shows when main refuses to start a run. The user has to fix each of these
 * before a run can start, so each is a "Can’t run" notice. The message stays in the box.
 */

interface RefusalWords {
  sentence: string;
  did: string;
  actions: NoticeAction[];
}

const NOT_SENT = 'Not sent. Your message is still in the box.';

const WORDS: Record<NoticeRefusalReason, (provider: string) => RefusalWords> = {
  noApiKey: (provider) => ({
    sentence: `Add your ${provider} API key in Settings to use it.`,
    did: NOT_SENT,
    actions: [{ kind: 'settings', label: 'Add key in Settings' }],
  }),
  keychainRefused: (provider) => ({
    sentence: `Your keychain didn’t give Mosaic your ${provider} API key.`,
    did: `It may be locked, or its prompt was turned down. ${NOT_SENT}`,
    actions: [
      { kind: 'again', label: 'Send again' },
      { kind: 'settings', label: 'Open Settings' },
    ],
  }),
  noModelChosen: (provider) => ({
    sentence: `Choose a model for ${provider} first.`,
    did: NOT_SENT,
    actions: [{ kind: 'model', label: 'Choose a model' }],
  }),
  assistantOff: () => ({
    sentence: 'The assistant is off in Settings.',
    did: NOT_SENT,
    actions: [{ kind: 'settings', label: 'Open Settings' }],
  }),
};

/** `nextModel` is the provider and model the message would have used. */
export function describeStartRefusal(
  refusal: NoticeRefusalReason,
  nextModel: NextModel
): NoticeWords {
  const providerLabel = MODEL_PROVIDER_OPTION_BY_ID[nextModel.provider].label;
  return {
    ...WORDS[refusal](providerLabel),
    kind: refusal,
    level: 'cantRun',
    who: [providerLabel, nextModel.model].filter(Boolean).join(' · '),
    quoted: null,
    isKeptShown: false,
  };
}

/** Describe a repeated refusal as checked, not sent, because no message was sent. */
export const formatCheckedAgain = (time: string): string =>
  `Checked again at ${time}. Same answer.`;
