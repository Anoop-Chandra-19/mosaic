import { useEffect, useRef } from 'react';
import { WarningIcon } from '@phosphor-icons/react';
import { Text, AppToggleGroup, AppToggleGroupItem } from '@/components/ui-kit';
import { PageZoomControl } from '@/features/preview/PageZoomControl';
import { ResumePreview } from '@/features/preview/ResumePreview';
import { useFitPreviewForHandoff } from '@/features/preview/useFitPreviewForHandoff';
import { useIsSidePanelMoving } from '@/features/preview/useIsSidePanelMoving';
import { useStoredPreviewZoom } from '@/features/preview/pageZoom';
import { usePreviewCanvas } from '@/features/preview/usePreviewCanvas';
import { cn } from '@/lib/utils';
import type { PaperSize } from '@/types/paper';
import { CurrentChange, useChangeCursor } from '@/features/document-diff/changeCursor';
import { decorateChanges } from '@/features/document-diff/changeDecorations';
import { putGoneBack } from '@/features/document-diff/pageMarks';
import {
  useVersionComparison,
  type VersionPreviewComparison,
} from '@/features/history/useVersionPreviewComparison';
import { easeHeightChanges } from '@/lib/motion/easeHeightChanges';
import { foldAway } from '@/lib/motion/presenceMotions';
import { usePresenceMotion } from '@/lib/motion/usePresenceMotion';
import { VersionPreviewBanner } from '@/features/history/VersionPreviewBanner';
import { useIsPageHandedOff } from '@/features/view-transitions/pageHandoff';
import { tourTargetProps } from '@/features/onboarding/tourTargets';
import { useIsSurfaceAround } from '@/features/view-transitions/surfaceAround';
import { transitionClasses } from '@/features/view-transitions/transitionClasses';
import { usePreviewStore } from '@/stores/previewStore';
import { useUiStore } from '@/stores/uiStore';

// This is a part of the bar that hides as the preview narrows. It fades while its width and
// the margin after it close, so the parts beside it slide over. Once it is hidden, it can't be
// focused.
const COLLAPSIBLE =
  'max-w-40 overflow-hidden transition-[max-width,margin,opacity,visibility] duration-180 ease-settle motion-reduce:transition-none';
const COLLAPSE_BELOW_MD = `${COLLAPSIBLE} @max-md/preview:invisible @max-md/preview:mr-0 @max-md/preview:max-w-0 @max-md/preview:opacity-0`;
const COLLAPSE_BELOW_SM = `${COLLAPSIBLE} @max-sm/preview:invisible @max-sm/preview:mr-0 @max-sm/preview:max-w-0 @max-sm/preview:opacity-0`;

/** Returns the version's page, with what differs from the draft marked when marks are on. */
function readVersionPage({ preview, draft, diff }: VersionPreviewComparison, isMarked: boolean) {
  const versionDoc = preview.version.doc;
  if (!isMarked || diff.all.length === 0) return { doc: versionDoc };
  return {
    doc: putGoneBack(versionDoc, draft, diff.all),
    decorations: decorateChanges(diff.all, 'your draft'),
  };
}

export function PreviewPanel() {
  const paperSize = useUiStore((s) => s.paperSize);
  const setPaperSize = useUiStore((s) => s.setPaperSize);
  const previewZoom = useUiStore((s) => s.previewZoom);
  const meta = usePreviewStore((s) => s.previewMeta);
  const setMeta = usePreviewStore((s) => s.setPreviewMeta);
  const isMarked = usePreviewStore((s) => s.arePreviewMarksShown);
  // The banner keeps showing the version while it folds closed, after the store has cleared it.
  // Everything else shows the draft as soon as the reading ends.
  const {
    shown: bannerPreview,
    isLeaving: isBannerLeaving,
    ref: bannerRef,
  } = usePresenceMotion(
    usePreviewStore((s) => s.preview),
    'version-preview',
    foldAway
  );
  const bannerComparison = useVersionComparison(bannerPreview);
  const comparison = isBannerLeaving ? null : bannerComparison;
  const preview = comparison?.preview;
  // No place is being read until the first step or click.
  const changeCursor = useChangeCursor(
    comparison?.diff.changes ?? [],
    preview?.version.id ?? '',
    -1
  );
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const canvas = usePreviewCanvas(scrollRef, useStoredPreviewZoom());
  const shown = useFitPreviewForHandoff(scrollRef);
  const isPageHandedOff = useIsPageHandedOff();
  const isSidePanelMoving = useIsSidePanelMoving();
  // When only the sidebar or the assistant pane opens or closes, the bar's two ends glide and
  // the page stays one image. When a view such as history opens or closes, the bar moves with
  // the workspace and the page moves into that view.
  const isOnlySidesMoving = !useIsSurfaceAround(() => true);

  useEffect(() => {
    // This exposes the paper size to global CSS for page-specific print and preview styles.
    document.documentElement.dataset.paperSize = paperSize;
  }, [paperSize]);

  // A resume should fit on one page, so a longer one gets a warning style, not just a count.
  const runsLong = meta.totalPages > 1;

  return (
    <main
      data-shortcut-place="preview"
      className="@container/preview flex flex-1 flex-col overflow-hidden bg-background"
      {...tourTargetProps('preview')}
    >
      {/* The panel eases its height as the banner arrives or changes, so the page below
          moves down instead of jumping. */}
      <div ref={easeHeightChanges} className="shrink-0 overflow-clip">
        {bannerComparison && (
          <div
            ref={bannerRef}
            inert={isBannerLeaving}
            aria-hidden={isBannerLeaving || undefined}
            className="flow-root overflow-clip animate-in fade-in-0 duration-200 motion-reduce:animate-none"
          >
            <VersionPreviewBanner
              key={bannerComparison.preview.version.id}
              comparison={bannerComparison}
              pageRef={scrollRef}
              cursor={changeCursor.index}
              onCursorChange={changeCursor.moveTo}
            />
          </div>
        )}
      </div>
      <div className="flex h-10 shrink-0 items-center justify-between gap-2.5 border-b border-line bg-background px-3">
        <div
          className={cn(
            'flex min-w-0 items-center',
            transitionClasses({
              name: 'preview-bar-start',
              motion: 'glide',
              isActive: isOnlySidesMoving,
            })
          )}
        >
          {/* "Reading v7" shows at any width, because it tells the user this isn't the draft. */}
          <Text variant="eyebrow" className={cn('mr-2 truncate', !preview && COLLAPSE_BELOW_MD)}>
            {preview ? `Reading ${preview.label}` : 'Live Preview'}
          </Text>
          <span
            className={cn(
              'inline-flex h-5.5 shrink-0 items-center gap-1.25 rounded-sm border px-2 font-mono text-meta whitespace-nowrap tabular-nums',
              runsLong
                ? 'border-warn-line bg-warn-soft text-warn'
                : 'border-transparent bg-line text-ink-soft'
            )}
          >
            {runsLong && <WarningIcon className="size-3" />}
            {meta.totalPages}
            {meta.hasMorePages && '+'} {meta.totalPages === 1 ? 'page' : 'pages'}
          </span>
        </div>

        <div
          className={cn(
            'flex items-center',
            transitionClasses({
              name: 'preview-bar-end',
              motion: 'glide at-end',
              isActive: isOnlySidesMoving,
            })
          )}
        >
          {/* A narrow preview hides the zoom control, so the page gets all the room there is. */}
          <div className={cn('mr-1.5', COLLAPSE_BELOW_SM)}>
            <PageZoomControl
              value={previewZoom}
              size="xs"
              onStep={canvas.zoomByStep}
              onReset={canvas.resetZoom}
            />
          </div>

          <AppToggleGroup
            type="single"
            value={paperSize}
            // A single-choice group reports '' when the pressed item is pressed again.
            onValueChange={(value) => value && setPaperSize(value as PaperSize)}
            aria-label="Paper size"
          >
            {(['a4', 'letter'] as PaperSize[]).map((size) => (
              <AppToggleGroupItem
                key={size}
                value={size}
                aria-label={`Switch paper size to ${size === 'a4' ? 'A4' : 'US Letter'}`}
              >
                {size === 'a4' ? 'A4' : 'Letter'}
              </AppToggleGroupItem>
            ))}
          </AppToggleGroup>
        </div>
      </div>

      <div
        ref={scrollRef}
        onPointerDown={canvas.onPointerDown}
        className={cn(
          // `will-change-scroll` lets Chromium scroll the pages as their own layer. Without
          // it, every scroll step repainted the whole window. An opaque background would do
          // the same, but it would also change the page's view transition images.
          'flex-1 overflow-auto overscroll-contain px-3 py-4 will-change-scroll md:px-6 md:py-6',
          canvas.panning ? 'cursor-grabbing select-none' : canvas.readyToPan && 'cursor-grab',
          transitionClasses({
            name: 'page',
            motion: isOnlySidesMoving ? 'handoff in-place' : 'handoff',
            isActive: !isPageHandedOff,
          })
        )}
      >
        <CurrentChange
          value={{
            currentId: changeCursor.currentId,
            // While the page is held to pan, a click ends a drag and doesn't pick a change.
            pick: (id) => !canvas.readyToPan && changeCursor.pick(id),
          }}
        >
          <ResumePreview
            paperSize={paperSize}
            previewZoom={shown.zoom}
            isZoomEased={shown.isZoomEased || isSidePanelMoving}
            onMetaChange={setMeta}
            {...(comparison && readVersionPage(comparison, isMarked))}
          />
        </CurrentChange>
      </div>
    </main>
  );
}
