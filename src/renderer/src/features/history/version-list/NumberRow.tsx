import type { ReactNode } from 'react';
import { usePresenceMotion } from '@/lib/motion/usePresenceMotion';
import { stagger } from '@/lib/motion/staggerPresence';
import type { VersionMeta } from '@shared/types/db';
import type { NumberRowInfo } from './VersionRow';

/** Where a number's row sits: its own row, or an earlier revision listed under it. */
export type NumberRowPlace = { number: NumberRowInfo } | { isRevision: true };

/**
 * A number's title: what its editing did. A session's closing revision says only where it
 * stopped ("Before applying suggestions"), so it never heads the row.
 */
function titleRevisions(revisions: VersionMeta[]): string {
  return (revisions.find((version) => version.source === 'edit') ?? revisions[0]).summary;
}

/**
 * The box of earlier revisions eases its height and bottom margin in CSS, so the rows below
 * it slide down instead of jumping, while `stagger` brings in the revisions and the stretch.
 * The CSS durations match `stretchEnter` and `stretchExit` in `motionTiming.ts`, so the box
 * finishes closing as presence removes it. A transition reverses from where it is, so a
 * quick toggle never jumps.
 *
 * The box starts at the list's left edge, with padding in place of a margin, so the stretch
 * and the revisions' marks sit inside it. It clips while it eases, with room for the marks'
 * outlines.
 */
const EARLIER_REVISIONS_CLASSES =
  'relative mb-2.5 h-auto overflow-clip pl-8.25 [overflow-clip-margin:0.375rem] [interpolate-size:allow-keywords] transition-[height,margin-bottom] duration-180 ease-settle starting:mb-0 starting:h-0 data-[state=closed]:mb-0 data-[state=closed]:h-0 data-[state=closed]:duration-120 data-[state=closed]:ease-in motion-reduce:transition-none';

interface NumberRowProps {
  /** Newest first, at least two. */
  revisions: VersionMeta[];
  /** Inside an open fold, where rows hang off the fold's own line instead of the rail. */
  isNested: boolean;
  isOpen: boolean;
  onToggle: () => void;
  renderRow: (version: VersionMeta, place: NumberRowPlace) => ReactNode;
}

/**
 * A version number and its revisions: the newest is the row, the earlier ones open under it
 * on the number's stretch of rail, newest first. One line, never a fork: history is linear.
 */
export function NumberRow({ revisions, isNested, isOpen, onToggle, renderRow }: NumberRowProps) {
  const [newest, ...earlier] = revisions;
  const { shown, isLeaving, ref } = usePresenceMotion<VersionMeta[], HTMLLIElement>(
    isOpen ? revisions : null,
    newest.number,
    stagger
  );
  const hasStretch = newest.kind !== 'named' && !isNested;
  return (
    <>
      {renderRow(newest, {
        number: {
          title: titleRevisions(revisions),
          earlierCount: earlier.length,
          firstAt: revisions.at(-1)!.createdAt,
          isOpen,
          onToggle,
        },
      })}
      {shown && (
        <li
          key="earlier-revisions"
          ref={ref}
          data-state={isLeaving ? 'closed' : 'open'}
          inert={isLeaving}
          aria-hidden={isLeaving || undefined}
          className={EARLIER_REVISIONS_CLASSES}
        >
          {/* The number's stretch runs as a bounded block: a named number has none. */}
          {hasStretch && (
            <i
              aria-hidden
              data-presence-stretch
              className="absolute -top-px bottom-0.5 left-1 w-0.75 origin-top rounded-b-[0.125rem] bg-line-heavy"
            />
          )}
          <ol data-presence-list>
            {shown.slice(1).map((version) => renderRow(version, { isRevision: true }))}
          </ol>
        </li>
      )}
    </>
  );
}
