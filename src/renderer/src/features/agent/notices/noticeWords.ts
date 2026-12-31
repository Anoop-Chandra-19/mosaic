/*
 * These types describe the text of a notice over the prompt box. A notice is about a message
 * that main refused to start (`startRefusalWords.ts`) or a run that stopped (`stopWords.ts`).
 * `pickNotice.ts` decides which one to show, and `AgentNotice` shows it.
 */

/**
 * A `cantRun` notice can't be dismissed, because no run can start until the user fixes
 * something outside the conversation. A `stopped` notice is about one run and can be dismissed.
 */
export type NoticeLevel = 'cantRun' | 'stopped';

/**
 * `again` sends the conversation again (Send again, Carry on, Try again). `model` opens the
 * model menu over the prompt box. `ask` puts the cursor back in the box.
 */
export type NoticeAction =
  | { kind: 'again'; label: string; isPrimary?: boolean }
  | { kind: 'settings'; label: string }
  | { kind: 'model'; label: string }
  | { kind: 'link'; label: string; url: string }
  | { kind: 'command'; command: string }
  | { kind: 'copy'; label: string; text: string }
  | { kind: 'ask'; label: string }
  | { kind: 'newConversation'; label: string };

/** A message shown exactly as it was received, from the provider, the computer or a check. */
export interface QuotedWords {
  label: string;
  /** The HTTP status, when there was one. */
  code: string | null;
  text: string;
}

export interface NoticeWords {
  /** Identifies the notice, so Send again can tell whether the same problem came back. */
  kind: string;
  level: NoticeLevel;
  /** The provider and model, shown beside the tag. */
  who: string;
  sentence: string;
  quoted: QuotedWords | null;
  /** What Mosaic did about it. */
  did: string | null;
  /** Whether to say the run's suggestions are kept: only a run that started has any. */
  isKeptShown: boolean;
  actions: NoticeAction[];
}

export const NOTICE_TAGS: Record<NoticeLevel, string> = {
  cantRun: 'Can’t run',
  stopped: 'Run stopped',
};
