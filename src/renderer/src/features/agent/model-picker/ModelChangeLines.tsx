import { ClockIcon } from '@phosphor-icons/react';
import { Fold } from '@/components/Fold';
import { AppButton, Text } from '@/components/ui-kit';
import { cn } from '@/lib/utils';
import { undoModelPick } from '@/stores/agentPaneStore';
import { useTargetStore } from '@/stores/targetStore';
import { useLastModelChange, useModelChange } from './useModelChange';

/** Undoes the pick and puts the cursor in the prompt box, because this button then disappears. */
function UndoButton() {
  const requestTarget = useTargetStore((s) => s.requestTarget);
  return (
    <AppButton
      variant="link"
      size="xs"
      onClick={() => {
        undoModelPick();
        requestTarget('assistantPrompt');
      }}
      className="h-auto shrink-0 rounded-sm px-0.75 font-regular text-ink-soft underline-offset-2 hover:text-foreground"
    >
      Undo
    </AppButton>
  );
}

/**
 * Shown inside the prompt box when a different model is picked during a run. The run doesn't
 * change its model, so this says when the new one starts.
 */
export function NextModelInBox() {
  const change = useModelChange();
  const isShown = change?.isRunning === true;
  const shown = useLastModelChange(isShown ? change : null);
  return (
    <div role="status">
      <Fold isOpen={isShown} className="duration-180">
        {shown && (
          <Text
            as="p"
            variant="secondary"
            className="flex items-start gap-1.75 border-b border-line px-2.5 pt-1.75 pb-1.5 text-ink-muted"
          >
            <ClockIcon aria-hidden className="mt-0.75 size-2.75 shrink-0" />
            <span className="min-w-0 flex-1 text-pretty">
              Your next message will use{' '}
              <b className="font-control text-foreground">{shown.next}</b>. This reply still uses{' '}
              {shown.runModel}.
            </span>
            {shown.canUndo && <UndoButton />}
          </Text>
        )}
      </Fold>
    </div>
  );
}

const RULE_CLASSES = 'h-px min-w-2 flex-1 self-center bg-line';

/**
 * Shown at the end of the conversation when the next message will use a different model from
 * the last reply. It disappears when a message is sent or the last reply's model is chosen
 * again. During a run, `NextModelInBox` is shown instead.
 */
export function NextModelInTranscript() {
  const change = useModelChange();
  const isShown = change?.isRunning === false;
  const shown = useLastModelChange(isShown ? change : null);
  return (
    <div role="status">
      <Fold isOpen={isShown}>
        {shown && (
          <Text
            as="p"
            variant="secondary"
            className={cn(
              'flex items-baseline gap-1.5 pt-2.5 pb-1 text-ink-muted transition-opacity duration-140 motion-reduce:transition-none starting:opacity-0',
              !isShown && 'opacity-0'
            )}
          >
            <span aria-hidden className={RULE_CLASSES} />
            <span className="text-center text-balance">
              Next message uses <b className="font-control text-ink-soft">{shown.next}</b>
            </span>
            {shown.canUndo && <UndoButton />}
            <span aria-hidden className={RULE_CLASSES} />
          </Text>
        )}
      </Fold>
    </div>
  );
}
