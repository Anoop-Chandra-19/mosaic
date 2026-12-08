import { useRef, useState } from 'react';
import { SquareIcon } from '@phosphor-icons/react';
import { AppButton, AppTextarea, Text } from '@/components/ui-kit';
import { runTaskWithCleanup } from '@/lib/runTaskWithCleanup';
import { dismissNotice, type NoticeSource } from '@/stores/agentNoticeStore';
import { startNewConversation, useConversationStore } from '@/stores/conversationStore';
import { useOverlayStore } from '@/stores/overlayStore';
import { useTargetRequest } from '@/stores/targetStore';
import { explainFailure, showToast } from '@/stores/toastStore';
import { AgentNoticeSlot, type NoticeHandledAction } from './notices/AgentNotice';
import { RetryOverBox } from './notices/RetryNotice';
import { useAgentNotice } from './notices/useAgentNotice';
import { canSendMessage, sendAgain, sendMessage } from './sendMessage';
import { stopAgentRun, useRunningHere } from './useRunningRun';

/**
 * The message input for the assistant. Enter sends; Shift+Enter adds a new line.
 * While this conversation has an active run, Send becomes Stop. Escape also stops
 * the run from anywhere in the pane. A notice above the input (`notices/`) explains
 * why a message could not start a run or why a run stopped. Unsent text stays in the input.
 */
export function AgentPromptBox() {
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const running = useRunningHere();
  const conversationId = useConversationStore((s) => s.conversationId);
  const choice = useAgentNotice();
  const openSettings = useOverlayStore((s) => s.openSettings);
  const shown = choice.notice;
  useTargetRequest('assistantPrompt', () => boxRef.current?.focus());
  const canSend = !isSending && canSendMessage(draft, running !== null);

  const attemptSend = async (send: () => Promise<boolean>, clearsBox: boolean) => {
    setIsSending(true);
    await runTaskWithCleanup({
      run: async () => {
        if ((await send()) && clearsBox) setDraft('');
      },
      onFailure: (error) => showToast(explainFailure(error, 'Couldn’t send your message'), 'error'),
      onSettled: () => setIsSending(false),
    });
  };

  /** Track the result of retrying a "Can’t run" notice; dismiss a "Run stopped" notice. */
  const send = () => {
    if (!canSend) return;
    const answering = shown?.words.level === 'cantRun' ? shown.source : null;
    void attemptSend(() => sendMessage(draft, answering), true);
  };

  /** Resend the draft if the run could not start, or resume a stopped conversation. */
  const sendNoticeAgain = (source: NoticeSource) => {
    if (source.type === 'refusal') {
      if (canSend) void attemptSend(() => sendMessage(draft, source), true);
    } else if (!isSending && !running && conversationId !== null) {
      void attemptSend(() => sendAgain(conversationId, source), false);
    }
  };

  const runAction = (source: NoticeSource, action: NoticeHandledAction) => {
    const handlers: Record<NoticeHandledAction['kind'], () => void> = {
      again: () => sendNoticeAgain(source),
      settings: () => openSettings('ai'),
      ask: () => {
        dismissNotice(source);
        boxRef.current?.focus();
      },
      newConversation: startNewConversation,
    };
    handlers[action.kind]();
  };

  return (
    <>
      <AgentNoticeSlot
        choice={choice}
        onAction={(action) => shown && runAction(shown.source, action)}
        onDismiss={() => shown && dismissNotice(shown.source)}
      />
      <RetryOverBox />
      <div className="shrink-0 border-t border-line bg-pane px-2.75 pt-1.75 pb-2 [[data-notice-slot]+&]:border-t-0">
        <div className="rounded-[0.5625rem] border border-line-strong bg-pane-sunken transition-colors duration-150 focus-within:border-line-heavy">
          <AppTextarea
            ref={boxRef}
            variant="bare"
            aria-label="Message"
            placeholder="Ask for a change, or paste a posting…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              send();
            }}
            className="block max-h-[40vh] min-h-9.5 px-2.5 pt-2 pb-0.5"
          />
          <div className="flex items-center justify-end gap-1.75 pt-1.25 pr-1.75 pb-1.5 pl-2.25">
            <Text variant="meta">{running ? 'Esc' : 'Enter'}</Text>
            {running ? (
              <AppButton size="xs" variant="outline" onClick={() => stopAgentRun(running.runId)}>
                <SquareIcon className="size-2.5" weight="fill" />
                Stop
              </AppButton>
            ) : (
              <AppButton size="xs" variant="solid" disabled={!canSend} onClick={send}>
                Send
              </AppButton>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
