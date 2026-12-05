import { useEffect, useState, type RefObject } from 'react';
import { ArrowDownIcon } from '@phosphor-icons/react';
import { AppButton } from '@/components/ui-kit';
import { fade } from '@/lib/motion/presenceMotions';
import { usePresenceMotion } from '@/lib/motion/usePresenceMotion';
import { returnToNewest, useConversationStore } from '@/stores/conversationStore';
import { useRunStore } from '@/stores/runStore';

type ConversationState = ReturnType<typeof useConversationStore.getState>;

/** This says what happened at the end of the conversation since the user scrolled away. */
type NewestSign = 'quiet' | 'running' | 'written';

const SIGN_WORDS: Record<NewestSign, string | null> = {
  quiet: null,
  running: 'Working',
  written: 'New',
};

const readNewestSeq = ({ hasNewer, lastRun, messages }: ConversationState) =>
  (hasNewer ? lastRun : messages).at(-1)?.seq ?? 0;

/**
 * Returns true when the view is more than one viewport from the bottom, or when newer
 * messages are not loaded.
 */
function isFarFromNewest(scroller: HTMLElement): boolean {
  const { scrollHeight, scrollTop, clientHeight } = scroller;
  return (
    useConversationStore.getState().hasNewer ||
    scrollHeight - scrollTop - clientHeight > clientHeight
  );
}

/** Returns null near the newest messages, or an activity indicator while scrolled away. */
function useNewestSign(
  scrollRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>
): NewestSign | null {
  const [left, setLeft] = useState<{ seq: number } | null>(null);
  const newestSeq = useConversationStore(readNewestSeq);
  const conversationId = useConversationStore((s) => s.conversationId);
  const isRunning = useRunStore(
    (s) => s.live !== null && !s.live.hasEnded && s.live.conversationId === conversationId
  );

  useEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    const check = () =>
      setLeft((before) =>
        isFarFromNewest(scroller)
          ? (before ?? { seq: readNewestSeq(useConversationStore.getState()) })
          : null
      );
    const resizes = new ResizeObserver(check);
    scroller.addEventListener('scroll', check);
    resizes.observe(scroller);
    resizes.observe(content);
    return () => {
      scroller.removeEventListener('scroll', check);
      resizes.disconnect();
    };
  }, [scrollRef, contentRef]);

  if (left === null) return null;
  if (isRunning) return 'running';
  return newestSeq > left.seq ? 'written' : 'quiet';
}

interface NewestButtonProps {
  scrollRef: RefObject<HTMLElement | null>;
  contentRef: RefObject<HTMLElement | null>;
}

/**
 * This button returns to the newest messages after the user scrolls away. It jumps there
 * instead of scrolling through the messages in between, so they don't all have to be drawn.
 * Its label says when a run is in progress or when new messages have arrived.
 */
export function NewestButton({ scrollRef, contentRef }: NewestButtonProps) {
  const sign = useNewestSign(scrollRef, contentRef);
  const { shown, isLeaving, ref } = usePresenceMotion(sign, sign && 'newest', fade);
  if (!shown) return null;
  const words = SIGN_WORDS[shown];
  const goToNewest = () => {
    const { conversationId } = useConversationStore.getState();
    if (conversationId !== null) void returnToNewest(conversationId);
  };
  return (
    <div
      ref={ref}
      inert={isLeaving}
      className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center"
    >
      <AppButton
        variant="floating"
        size="xs"
        shape={words ? 'pill' : 'square'}
        iconMotion="down"
        aria-label={words ? `Go to the newest. ${words}` : 'Go to the newest'}
        onClick={goToNewest}
        className="pointer-events-auto rounded-full"
      >
        <ArrowDownIcon />
        {words}
      </AppButton>
    </div>
  );
}
