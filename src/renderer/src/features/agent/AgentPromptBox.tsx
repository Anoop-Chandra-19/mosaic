import { useRef, useState } from 'react';
import { SquareIcon } from '@phosphor-icons/react';
import {
  AppButton,
  AppPopover,
  AppPopoverAnchor,
  AppPopoverTrigger,
  AppTextarea,
  Text,
} from '@/components/ui-kit';
import { runTaskWithCleanup } from '@/lib/runTaskWithCleanup';
import { dismissNotice, type NoticeSource } from '@/stores/agentNoticeStore';
import { startNewConversation, useConversationStore } from '@/stores/conversationStore';
import { useIsNextModelLoading, useNextModel } from '@/stores/nextModel';
import { useOverlayStore } from '@/stores/overlayStore';
import { useTargetRequest } from '@/stores/targetStore';
import { explainFailure, showToast } from '@/stores/toastStore';
import { NextModelInBox } from './model-picker/ModelChangeLines';
import { ModelChip } from './model-picker/ModelChip';
import { ModelMenu } from './model-picker/ModelMenu';
import { AgentNoticeSlot, type NoticeHandledAction } from './notices/AgentNotice';
import { RetryOverBox } from './notices/RetryNotice';
import { useAgentNotice } from './notices/useAgentNotice';
import { canSendMessage, sendAgain, sendMessage } from './sendMessage';
import { stopAgentRun, useRunningHere } from './useRunningRun';

/** Typing this and pressing Enter opens the model menu. It is never sent as a message. */
const MODEL_COMMAND = '/model';

/**
 * The message input for the assistant. Enter sends; Shift+Enter adds a new line.
 * While this conversation has an active run, Send becomes Stop. Escape also stops
 * the run from anywhere in the pane. A notice above the input (`notices/`) explains
 * why a message could not start a run or why a run stopped. Unsent text stays in the input.
 * The model for the next message is shown under the text, and its menu (`model-picker/`) opens
 * over the box. Nothing can be sent until a model is chosen.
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
  const { model } = useNextModel();
  const isModelLoading = useIsNextModelLoading();
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
  const isModelCommand = draft.trim() === MODEL_COMMAND;
  const hasModel = model !== null && !isModelLoading;
  const canSend = !isSending && hasModel && canSendMessage(draft, running !== null);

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

  /** Runs the command in the box, or sends the message if it isn't a command. */
  const submit = () => {
    if (!isModelCommand) return send();
    setDraft('');
    setIsModelMenuOpen(true);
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
      model: () => setIsModelMenuOpen(true),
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
        <AppPopover open={isModelMenuOpen} onOpenChange={setIsModelMenuOpen}>
          <AppPopoverAnchor asChild>
            <div className="@container/box rounded-[0.5625rem] border border-line-strong bg-pane-sunken transition-colors duration-150 focus-within:border-line-heavy">
              <NextModelInBox />
              <AppTextarea
                ref={boxRef}
                variant="bare"
                aria-label="Message"
                placeholder="Ask for a change, or paste a posting…"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) {
                    return;
                  }
                  event.preventDefault();
                  submit();
                }}
                className="block max-h-[40vh] min-h-9.5 px-2.5 pt-2 pb-0.5"
              />
              <div className="flex flex-wrap items-center justify-end gap-x-1.75 gap-y-px pt-1.25 pr-1.75 pb-1.5 pl-2.25">
                {/* The model has its own line, and shares Send's line only in a wide pane. */}
                <div className="-ml-1.25 flex min-w-0 basis-full @min-[30rem]/box:ml-0 @min-[30rem]/box:flex-1">
                  <AppPopoverTrigger asChild>
                    <ModelChip />
                  </AppPopoverTrigger>
                </div>
                <Text variant="meta" className="@max-[21.875rem]/box:hidden">
                  {running ? 'Esc' : 'Enter'}
                </Text>
                {running ? (
                  <AppButton
                    size="xs"
                    variant="outline"
                    onClick={() => stopAgentRun(running.runId)}
                  >
                    <SquareIcon className="size-2.5" weight="fill" />
                    Stop
                  </AppButton>
                ) : (
                  <AppButton
                    size="xs"
                    variant="solid"
                    disabled={!canSend && !isModelCommand}
                    onClick={submit}
                  >
                    Send
                  </AppButton>
                )}
              </div>
            </div>
          </AppPopoverAnchor>
          <ModelMenu
            isOpen={isModelMenuOpen}
            onClose={() => setIsModelMenuOpen(false)}
            onFocusBox={() => boxRef.current?.focus()}
          />
        </AppPopover>
      </div>
    </>
  );
}
