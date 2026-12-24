import { CaretLeftIcon, WarningIcon } from '@phosphor-icons/react';
import { AppButton, AppToggleGroup, AppToggleGroupItem, Text } from '@/components/ui-kit';
import { TitleBar } from '@/components/TitleBar';
import { WindowButtons } from '@/components/WindowButtons';
import { transitionClasses } from '@/features/view-transitions/transitionClasses';
import { formatCount } from '@/lib/formatCount';
import { cn } from '@/lib/utils';
import type { ResumePreviewMeta } from '@/types/preview';
import type { Proposal } from '@/types/agentProposal';
import { acceptProposals, rejectProposals } from '../proposals/proposalActions';
import { readActiveVersion } from '@/lib/proposals/proposalVersions';
import type { PreviewLook } from './preview/suggestionPreview';
import type { ReviewMode } from './ReviewInspector';
import { readSuggestionState, type SuggestionState } from '../suggestionState';

/** The labels on the view toggle. The short label shows when the window is narrow. */
const MODE_LABELS: Record<ReviewMode, { wide: string; narrow: string }> = {
  page: { wide: 'On the page', narrow: 'Page' },
  cards: { wide: 'Compare all', narrow: 'Compare' },
  preview: { wide: 'Preview', narrow: 'Preview' },
};

const REVIEW_MODES = Object.keys(MODE_LABELS) as ReviewMode[];

const LOOK_LABELS: Record<PreviewLook, { wide: string; narrow: string }> = {
  all: { wide: 'All suggested', narrow: 'All' },
  kept: { wide: 'What you kept', narrow: 'Kept' },
};

const PREVIEW_LOOKS = Object.keys(LOOK_LABELS) as PreviewLook[];

/** The controls the bar shows while the review is in Preview. */
export interface PreviewBarControls {
  look: PreviewLook;
  onLookChange: (look: PreviewLook) => void;
  meta: ResumePreviewMeta;
  notShownCount: number;
  /** Opens the first suggestion that isn't on the page. */
  onShowNotShown: () => void;
}

interface ReviewBarProps {
  proposals: Proposal[];
  mode: ReviewMode;
  onModeChange: (mode: ReviewMode) => void;
  onBack: () => void;
  /** Called after Drop all with the ids it dropped, so one reason can cover them all. */
  onDroppedAll: (ids: string[]) => void;
  /**
   * How many suggestions the last Apply wrote, out of how many there were. While it is set,
   * the bar reports the count and shows no other controls.
   */
  applied: { landed: number; total: number } | null;
  preview: PreviewBarControls | null;
}

const countSuggestions = (count: number) => formatCount(count, 'suggestion');

/**
 * Returns the bar's title and second line: after Apply, with nothing waiting, or while reviewing.
 */
function describeReview(proposals: Proposal[], applied: ReviewBarProps['applied']) {
  if (applied) {
    return {
      title: `Applied ${applied.landed} of ${countSuggestions(applied.total)}`,
      sub: 'Your page now. Undo puts it back in one step.',
    };
  }
  if (!proposals.length) {
    return { title: 'Suggestions', sub: 'Nothing waiting for this template' };
  }
  const newest = proposals.at(-1);
  const request = newest && readActiveVersion(newest).requestText.trim();
  return {
    title: `Reviewing ${countSuggestions(proposals.length)}`,
    sub: `${request ? `“${request}” · ` : ''}your draft is unchanged until you apply`,
  };
}

/**
 * The review's top bar. It shows Back, what is being reviewed, the view toggle, the tally,
 * and Keep all and Drop all.
 */
export function ReviewBar({
  proposals,
  mode,
  onModeChange,
  onBack,
  onDroppedAll,
  applied,
  preview,
}: ReviewBarProps) {
  const hasControls = proposals.length > 0 && !applied;
  const { title, sub } = describeReview(proposals, applied);
  const current = proposals.filter((p) => !p.isStale);
  const dropAll = () => {
    const ids = current.map((p) => p.id);
    rejectProposals(ids);
    onDroppedAll(ids);
  };
  return (
    <TitleBar
      className={cn(
        'flex items-center justify-between gap-3.5 py-2.25',
        transitionClasses({ name: 'bar', motion: 'lockstep' })
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <WindowButtons side="left" />
        <AppButton
          variant="ghost"
          size="sm"
          shape="square"
          aria-label="Back to draft"
          iconMotion="left"
          title="Back to draft  Esc"
          onClick={onBack}
        >
          <CaretLeftIcon />
        </AppButton>
        <div className="min-w-0">
          <Text as="h2" variant="title" className="whitespace-nowrap">
            {title}
          </Text>
          <Text
            as="p"
            variant="secondary"
            className="mt-0.5 truncate text-ink-muted @max-[62.5rem]/review:hidden"
          >
            {sub}
          </Text>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {hasControls && (
          <>
            <AppToggleGroup
              type="single"
              aria-label="Show the suggestions"
              value={mode}
              onValueChange={(value) => value && onModeChange(value as ReviewMode)}
            >
              {REVIEW_MODES.map((each) => (
                <AppToggleGroupItem key={each} value={each}>
                  <WideOrNarrow labels={MODE_LABELS[each]} />
                </AppToggleGroupItem>
              ))}
            </AppToggleGroup>
            {preview ? (
              <PreviewControls {...preview} />
            ) : (
              <>
                <Tally proposals={proposals} />
                <div className="flex items-center gap-1.5">
                  <AppButton variant="outline" size="sm" onClick={dropAll}>
                    Drop all
                  </AppButton>
                  <AppButton
                    variant="outline"
                    size="sm"
                    onClick={() => acceptProposals(current.map((p) => p.id))}
                  >
                    Keep all
                  </AppButton>
                </div>
              </>
            )}
          </>
        )}
        <WindowButtons side="right" />
      </div>
    </TitleBar>
  );
}

function WideOrNarrow({ labels }: { labels: { wide: string; narrow: string } }) {
  return (
    <>
      <span className="@max-[62.5rem]/review:hidden">{labels.wide}</span>
      <span className="hidden @max-[62.5rem]/review:inline">{labels.narrow}</span>
    </>
  );
}

/**
 * Preview's controls: the choice between All suggested and What you kept, how many pages
 * the resume prints on, and how many suggestions aren't on them.
 */
function PreviewControls({
  look,
  onLookChange,
  meta,
  notShownCount,
  onShowNotShown,
}: PreviewBarControls) {
  const runsLong = meta.totalPages > 1 || meta.hasMorePages;
  return (
    <div className="flex shrink-0 items-center gap-2 border-l border-line pl-3 @max-[62.5rem]/review:gap-1.5 @max-[62.5rem]/review:pl-2">
      <AppToggleGroup
        type="single"
        aria-label="Preview"
        value={look}
        onValueChange={(value) => value && onLookChange(value as PreviewLook)}
      >
        {PREVIEW_LOOKS.map((each) => (
          <AppToggleGroupItem key={each} value={each}>
            <WideOrNarrow labels={LOOK_LABELS[each]} />
          </AppToggleGroupItem>
        ))}
      </AppToggleGroup>
      <span
        title="As it will print"
        className={cn(
          'inline-flex h-5.5 shrink-0 items-center gap-1.25 rounded-sm border px-2 font-mono text-meta whitespace-nowrap tabular-nums',
          runsLong
            ? 'border-warn-line bg-warn-soft text-warn'
            : 'border-line-strong bg-pane-raised text-ink-soft'
        )}
      >
        {runsLong && <WarningIcon className="size-3" />}
        {meta.totalPages}
        {meta.hasMorePages && '+'} {meta.totalPages === 1 ? 'page' : 'pages'}
      </span>
      {notShownCount > 0 && (
        <AppButton
          variant="quiet"
          size="xs"
          title="Open the first one that isn't on this page"
          onClick={onShowNotShown}
        >
          {notShownCount} not shown
        </AppButton>
      )}
    </div>
  );
}

/**
 * Shows how many suggestions are kept and dropped, as a bar and as counts. It is hidden when
 * the window is narrow.
 */
function Tally({ proposals }: { proposals: Proposal[] }) {
  const counts: Record<SuggestionState, number> = {
    waiting: 0,
    kept: 0,
    held: 0,
    dropped: 0,
    stale: 0,
  };
  for (const proposal of proposals) counts[readSuggestionState(proposal)]++;
  const kept = counts.kept + counts.held;
  const share = (count: number) => `${(count / proposals.length) * 100}%`;
  return (
    <div className="flex items-center gap-1 whitespace-nowrap @max-[77.5rem]/review:hidden">
      <div className="flex h-1.5 w-22 overflow-hidden rounded-full bg-line-strong">
        <span className="bg-add" style={{ width: share(kept) }} />
        <span className="bg-ink-faint" style={{ width: share(counts.dropped) }} />
      </div>
      <Text variant="meta" className="ml-1.5 text-ink-muted">
        {kept} kept · {counts.dropped} dropped · {counts.waiting} waiting
        {counts.stale > 0 && ` · ${counts.stale} out of date`}
      </Text>
    </div>
  );
}
