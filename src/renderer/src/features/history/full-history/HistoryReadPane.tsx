import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CopyIcon, UploadSimpleIcon, ClockCounterClockwiseIcon } from '@phosphor-icons/react';
import { AppButton, AppTooltip, Text } from '@/components/ui-kit';
import { ChangeList } from '@/features/document-diff/ChangeList';
import { CurrentChange, useChangeCursor } from '@/features/document-diff/changeCursor';
import { tourTargetProps } from '@/features/onboarding/tourTargets';
import { MarkedVersionText } from '@/features/document-diff/MarkedVersionText';
import { decorateChanges } from '@/features/document-diff/changeDecorations';
import { putGoneBack } from '@/features/document-diff/pageMarks';
import { revealChangeMark } from '@/features/document-diff/revealChangeMark';
import { UnifiedDiff } from '@/features/document-diff/UnifiedDiff';
import { PAPER_SIZE_PT } from '@/lib/resume/resumeLayout';
import { useOwnPageZoom, type PageZoom } from '@/features/preview/pageZoom';
import { ResumePreview } from '@/features/preview/ResumePreview';
import { usePreviewCanvas, type PreviewCanvas } from '@/features/preview/usePreviewCanvas';
import { startPaneResize } from '@/lib/paneResize';
import { transitionClasses } from '@/features/view-transitions/transitionClasses';
import { matchesAction } from '@/stores/shortcutBindings';
import { formatDay, formatTimeOfDay } from '@shared/time/formatTime';
import { isTypingField } from '@/lib/keyboardShortcuts';
import type { ShortcutId } from '@/lib/shortcutCatalog';
import { easeHeightChanges } from '@/lib/motion/easeHeightChanges';
import { cn } from '@/lib/utils';
import { HISTORY_READ_WIDTH, PREVIEW_DEFAULT_ZOOM, useUiStore } from '@/stores/uiStore';
import type { ResumeDiff } from '@/lib/resume/changes/diffResumes';
import type { Version, VersionMeta, VersionSource } from '@shared/types/db';
import type { ResumeData } from '@shared/types/resume';
import type { HistoryComparison, ReadPaneView } from '@/types/history';
import type { VersionPair } from './prepareHistoryOpening';
import { ReadPaneControls } from './ReadPaneControls';
import { findReadingPlace, restoreReadingPlace, type ReadingPlace } from './readingPlace';
import type { VersionComparison } from './useVersionComparison';
import { useVersionStepMotion, type VersionStep } from './useVersionStepMotion';
import { VersionAsText } from './VersionAsText';

/** Below this width the page is too small to read, so the pane shows text instead. */
export const LEGIBLE_PAGE_SCALE = 0.66;
/** This is the body's padding on each side of the page. */
const PAGE_GUTTER_PX = 24;

const EXAMPLE_HINT = 'An example history: it can be read, not changed.';

const AUTOMATIC_REASONS: Partial<Record<VersionSource, string>> = {
  import: 'import',
  'before-import': 'before import',
  restore: 'restore',
  'before-restore': 'before restore',
  create: 'new template',
  duplicate: 'duplicate',
  switched: 'left off',
  closed: 'left off',
  assistant: 'assistant',
  'before-apply': 'before apply',
};

interface HistoryReadPaneProps {
  version: VersionMeta;
  label: string;
  /** This is "v11" when the version is one of v11's revisions. It is used for "All of v11". */
  numberLabel: string | null;
  isHead: boolean;
  /** True for the tour's example, which can be read and compared but not restored or copied. */
  isReadOnly: boolean;
  /**
   * This compares the version with the one before it or with the draft, as the user picked.
   * The list uses the same comparison.
   */
  comparison: VersionComparison;
  onComparisonChange: (comparison: HistoryComparison) => void;
  /** This is the widest the pane may get. It is used to say whether widening would help. */
  maxWidthCss: string;
  canWidenToPage: boolean;
  onRestore: (version: VersionMeta) => void;
  onDuplicate: (version: VersionMeta) => void;
  onExport: (version: Version, label: string) => void;
  /**
   * These are the version's document and the document it is compared with. They are read
   * before the version is selected.
   */
  docs: VersionPair;
  /** This is the step that led to this version. The version's content animates in with it. */
  step: VersionStep | null;
  /**
   * True when the user steps through versions faster than a step can be watched. Then
   * nothing moves, and the marks are off.
   */
  isSkimming: boolean;
  /**
   * This says whether the pane shows the page or only what changed. The choice stays the
   * same from one version to the next.
   */
  view: ReadPaneView;
  onViewChange: (view: ReadPaneView) => void;
}

const ignorePreviewMeta = () => {};

/** The page being read uses the live preview's zoom keys. */
const ZOOM_SHORTCUTS: { id: ShortcutId; run: (canvas: PreviewCanvas) => void }[] = [
  { id: 'zoomIn', run: (canvas) => canvas.zoomByStep(1) },
  { id: 'zoomOut', run: (canvas) => canvas.zoomByStep(-1) },
  { id: 'fitPage', run: (canvas) => canvas.resetZoom() },
];

function describeDraftDistance(changeCount: number, hasFormatting: boolean): string {
  if (changeCount > 0) {
    return `${changeCount} printed ${changeCount === 1 ? 'line differs' : 'lines differ'} from your draft`;
  }
  return hasFormatting ? 'same words as your draft, formatting differs' : 'identical to your draft';
}

function describeRestore(isHead: boolean, isIdentical: boolean): string {
  if (isHead) return 'This is the newest version';
  if (isIdentical) return 'Your draft already matches this version';
  return 'Restore this version. Your current draft is saved to history first.';
}

function TextReadNote({ text, onShowPage }: { text: string; onShowPage: () => void }) {
  return (
    <Text
      as="p"
      variant="meta"
      className="mt-1 mb-3.5 flex flex-wrap items-center gap-2.5 rounded-sm border border-line px-2.5 py-2"
    >
      <span className="min-w-40 flex-1">{text}</span>
      <AppButton variant="outline" size="2xs" onClick={onShowPage}>
        Show the page
      </AppButton>
    </Text>
  );
}

interface VersionPageProps {
  version: Version;
  /**
   * These are what the version is compared with and what changed. With marks on, the
   * changes are drawn on the page.
   */
  base: ResumeData | null;
  diff: ResumeDiff | null;
  otherSide: string;
  isMarked: boolean;
  isTextRead: boolean;
  textReadNote: string;
  onShowPage: () => void;
  zoom: number;
  onLaidOut: () => void;
}

/** Returns the version's page, with what differs from `base` marked. */
function markVersionPage(
  doc: ResumeData,
  base: ResumeData | null,
  diff: ResumeDiff | null,
  otherSide: string
) {
  if (!base || !diff || diff.all.length === 0) return { doc };
  return {
    doc: putGoneBack(doc, base, diff.all),
    decorations: decorateChanges(diff.all, otherSide),
  };
}

/** Shows the version as the printed page, or as text when the pane is too narrow for one. */
function VersionPage({
  version,
  base,
  diff,
  otherSide,
  isMarked,
  isTextRead,
  textReadNote,
  onShowPage,
  zoom,
  onLaidOut,
}: VersionPageProps) {
  const paperSize = useUiStore((s) => s.paperSize);
  const markedDiff = isMarked ? diff : null;
  // This is memoised by hand because a new page object lays the page out again. The compiler
  // would rebuild it whenever the note changes.
  const page = useMemo(
    () => markVersionPage(version.doc, base, markedDiff, otherSide),
    [version.doc, base, markedDiff, otherSide]
  );
  const note = <TextReadNote text={textReadNote} onShowPage={onShowPage} />;
  if (isTextRead) {
    return markedDiff && page.decorations ? (
      <MarkedVersionText diff={markedDiff} otherSide={otherSide} note={note} />
    ) : (
      <VersionAsText resume={version.doc} note={note} />
    );
  }
  return (
    <div style={{ paddingInline: PAGE_GUTTER_PX }}>
      <ResumePreview
        paperSize={paperSize}
        previewZoom={zoom}
        doc={page.doc}
        decorations={page.decorations}
        onMetaChange={ignorePreviewMeta}
        onLaidOut={onLaidOut}
      />
    </div>
  );
}

/**
 * Shows the version being read, beside the list. It shows what changed in the version, then
 * the version as the printed page, as text when the pane is too narrow, or as only the lines
 * that differ.
 */
export function HistoryReadPane({
  version,
  label,
  numberLabel,
  isHead,
  isReadOnly,
  comparison,
  onComparisonChange,
  maxWidthCss,
  canWidenToPage,
  onRestore,
  onDuplicate,
  onExport,
  docs,
  step,
  isSkimming,
  view,
  onViewChange,
}: HistoryReadPaneProps) {
  const widthPx = useUiStore((s) => s.historyReadWidthPx);
  const setWidthPx = useUiStore((s) => s.setHistoryReadWidthPx);
  const paperSize = useUiStore((s) => s.paperSize);
  const isDetailed = useUiStore((s) => s.shouldShowHistoryDetails);
  const paneRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [bodyWidth, setBodyWidth] = useState(0);
  const [isMarked, setIsMarked] = useState(true);
  /** True when the user chose the page over the text view in a narrow pane. */
  const [isPageChosen, setIsPageChosen] = useState(false);
  /**
   * This records whether the user opened or closed the change list by hand. The choice is
   * kept through every step. Until the user chooses, the list is one line, and it opens only
   * when formatting is all that changed.
   */
  const [listChoice, setListChoice] = useState<'open' | 'closed' | null>(null);
  const loaded = docs.version?.id === version.id ? docs.version : null;
  const { diff, formatting, otherSide, draftChangeCount, hasDraftFormatting } = comparison;

  // This runs before paint, so the view transition that opens the pane captures the right
  // choice of page or text.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const sync = () => setBodyWidth(body.clientWidth);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  // The current change resets for each version and each comparison.
  const cursorKey = `${version.id}:${otherSide}`;
  const changes = diff?.changes ?? [];
  const changeCursor = useChangeCursor(changes, cursorKey, 0);
  const cursor = changeCursor.index;
  const goToChange = (index: number) => {
    if (changes.length === 0) return;
    const wrapped = (index + changes.length) % changes.length;
    changeCursor.moveTo(wrapped);
    revealChangeMark(bodyRef.current, changes[wrapped]);
  };

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isTypingField(event.target)) return;
    if (matchesAction(event, 'nextChange')) goToChange(cursor + 1);
    if (matchesAction(event, 'previousChange')) goToChange(cursor - 1);
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isIdentical = draftChangeCount === 0 && !hasDraftFormatting;
  const isSameAsBase = diff !== null && changes.length === 0 && formatting.length === 0;
  const pageScale = (bodyWidth - PAGE_GUTTER_PX * 2) / PAPER_SIZE_PT[paperSize].width;
  const isLegible = bodyWidth === 0 || pageScale >= LEGIBLE_PAGE_SCALE;
  const isTextRead = view === 'page' && !isLegible && !isPageChosen;
  const isPageShown = loaded !== null && view === 'page' && !isTextRead;
  const isMarkShown = isMarked && !isSkimming;
  const reason = AUTOMATIC_REASONS[version.source];

  const ownZoom = useOwnPageZoom();
  // Zooming in from the text view shows the page instead. Zooming out keeps the text.
  const pageZoom: PageZoom = {
    ...ownZoom,
    setZoom: (next) => {
      if (!isTextRead) return ownZoom.setZoom(next);
      if (next <= ownZoom.readZoom()) return ownZoom.readZoom();
      setIsPageChosen(true);
      return ownZoom.setZoom(next);
    },
  };
  const canvas = usePreviewCanvas(bodyRef, pageZoom);
  const onZoomKey = useEffectEvent((event: KeyboardEvent) => {
    if (view !== 'page' || event.defaultPrevented || isTypingField(event.target)) return;
    const shortcut = ZOOM_SHORTCUTS.find(({ id }) => matchesAction(event, id));
    if (!shortcut) return;
    event.preventDefault();
    shortcut.run(canvas);
  });
  useEffect(() => {
    window.addEventListener('keydown', onZoomKey);
    return () => window.removeEventListener('keydown', onZoomKey);
  }, []);
  const readAsText = () => {
    setIsPageChosen(false);
    ownZoom.setZoom(PREVIEW_DEFAULT_ZOOM);
  };

  // This is the line at the top of the pane. It stays there when the page under it changes.
  const readingPlace = useRef<ReadingPlace | null>(null);
  const noteReadingPlace = () => {
    readingPlace.current = bodyRef.current ? findReadingPlace(bodyRef.current) : null;
  };
  const keepReadingPlace = () => {
    if (bodyRef.current && readingPlace.current) {
      restoreReadingPlace(bodyRef.current, readingPlace.current);
    }
  };

  // The page animates once it is laid out (`onLaidOut`). Any other view animates once React
  // has committed it.
  const stepMotion = useVersionStepMotion(bodyRef, step, isSkimming);
  const onViewShown = useEffectEvent(() => {
    if (loaded && !isPageShown)
      stepMotion.onShown(loaded.id, false, view === 'page' && isMarkShown);
  });
  useLayoutEffect(() => onViewShown(), [loaded, view, isTextRead, isSkimming]);
  const onPageLaidOut = () => {
    keepReadingPlace();
    if (loaded) stepMotion.onShown(loaded.id, true, isMarkShown);
  };
  return (
    <aside
      ref={paneRef}
      aria-label={`Reading ${label}`}
      className="relative flex min-h-0 shrink-0 flex-col border-l border-line bg-background"
      style={{ width: `max(${HISTORY_READ_WIDTH.minPx}px, min(${widthPx}px, ${maxWidthCss}))` }}
    >
      <AppTooltip side="left" content="Drag to resize · double-click to reset" shouldFollowPointer>
        <div
          onPointerDown={(event) =>
            startPaneResize(event, {
              pane: paneRef.current,
              anchor: 'right',
              limits: HISTORY_READ_WIDTH,
              onDone: setWidthPx,
            })
          }
          onDoubleClick={() => setWidthPx(HISTORY_READ_WIDTH.defaultPx)}
          className="absolute top-0 bottom-0 left-0 z-10 w-1 cursor-col-resize transition-colors hover:bg-amber active:bg-amber-hover"
        />
      </AppTooltip>

      <header className="border-b border-line bg-background px-3.5 pt-3 pb-2.5">
        <Text as="h3" variant="title">
          {version.summary}
        </Text>
        <Text as="p" variant="meta" className="mt-1.25 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{label}</span>
          <span aria-hidden>·</span>
          {version.revision > 0 && (
            <>
              <span>
                revision {version.revision} of v{version.number}
              </span>
              <span aria-hidden>·</span>
            </>
          )}
          {version.kind !== 'named' && (
            <>
              <span>automatic{reason ? `, ${reason}` : ''}</span>
              <span aria-hidden>·</span>
            </>
          )}
          <span>
            {formatDay(version.createdAt)},{formatTimeOfDay(version.createdAt)}
          </span>
          {draftChangeCount !== null && (
            <>
              <span aria-hidden>·</span>
              <span className={cn(draftChangeCount > 0 && 'text-amber')}>
                {describeDraftDistance(draftChangeCount, hasDraftFormatting)}
              </span>
            </>
          )}
        </Text>
        {loaded && (
          <ReadPaneControls
            versionLabel={label}
            numberLabel={numberLabel}
            comparedWith={comparison.comparedWith}
            canCompareWithParent={comparison.canCompareWithParent}
            onComparisonChange={onComparisonChange}
            view={view}
            onViewChange={onViewChange}
            isMarked={isMarked}
            onMarkedChange={setIsMarked}
            canReadAsText={view === 'page' && !isLegible && isPageChosen}
            onReadAsText={readAsText}
            zoom={
              view === 'page'
                ? {
                    value: ownZoom.zoom,
                    isTextRead,
                    onStep: canvas.zoomByStep,
                    onReset: canvas.resetZoom,
                  }
                : null
            }
          />
        )}
      </header>

      {/* The change list's height differs between versions, so its height change is eased. */}
      <div ref={easeHeightChanges} className="shrink-0 overflow-hidden">
        {diff &&
          (isSameAsBase ? (
            <Text
              as="p"
              variant="secondary"
              className="block border-b border-line bg-background px-3.5 py-2.25"
            >
              {comparison.isAgainstDraft
                ? 'Your draft is exactly this version. Nothing to restore.'
                : 'Nothing printed changed in this version.'}
            </Text>
          ) : (
            <ChangeList
              diff={diff}
              formatting={formatting}
              cursor={cursor}
              onPick={(change) => goToChange(changes.indexOf(change))}
              onStep={(direction) => goToChange(cursor + direction)}
              versionLabel={label}
              otherSide={otherSide}
              isAgainstDraft={comparison.isAgainstDraft}
              isDetailed={isDetailed}
              isOpen={listChoice === null ? changes.length === 0 : listChoice === 'open'}
              onOpenChange={(isOpen) => setListChoice(isOpen ? 'open' : 'closed')}
            />
          ))}
        {loaded && !comparison.canCompareWithParent && (
          <Text
            as="p"
            variant="meta"
            className="block border-b border-line bg-background px-3.5 py-2.25"
          >
            {label} is the first version, so it has no changes of its own. It is shown against your
            draft.
          </Text>
        )}
      </div>

      <div
        ref={bodyRef}
        data-skimming={isSkimming || undefined}
        onScroll={noteReadingPlace}
        onPointerDown={isPageShown ? canvas.onPointerDown : undefined}
        className={cn(
          // The reading place keeps the line in view, so the browser's scroll anchoring is off.
          'min-h-0 flex-1 overflow-auto pt-3.5 pb-5 [overflow-anchor:none]',
          isPageShown && canvas.panning && 'cursor-grabbing select-none',
          isPageShown && !canvas.panning && canvas.readyToPan && 'cursor-grab',
          transitionClasses({ name: 'page', motion: 'handoff' })
        )}
      >
        {loaded && view === 'changes' && diff && (
          <UnifiedDiff
            key={cursorKey}
            diff={diff}
            formatting={formatting}
            cursorId={changeCursor.currentId}
            onPick={(change) => goToChange(changes.indexOf(change))}
            otherSide={otherSide}
            isDetailed={isDetailed}
          />
        )}
        {loaded && view === 'page' && (
          <CurrentChange
            value={{
              currentId: changeCursor.currentId,
              // While the page is held to pan, a click ends a drag, so it doesn't pick a change.
              pick: (id) => !canvas.readyToPan && changeCursor.pick(id),
            }}
          >
            <VersionPage
              version={loaded}
              base={comparison.base}
              diff={diff}
              otherSide={otherSide}
              isMarked={isMarkShown}
              isTextRead={isTextRead}
              textReadNote={
                canWidenToPage
                  ? 'Widen this pane to read it as the printed page.'
                  : 'This window is too narrow to show the printed page. Reading it as text instead.'
              }
              onShowPage={() => setIsPageChosen(true)}
              zoom={ownZoom.zoom}
              onLaidOut={onPageLaidOut}
            />
          </CurrentChange>
        )}
      </div>

      <footer className="flex gap-1.5 border-t border-line bg-background px-3 py-2.25">
        <AppButton
          {...tourTargetProps('historyRestore')}
          variant="outline"
          size="sm"
          className="flex-1"
          disabled={isReadOnly || isHead || isIdentical}
          title={isReadOnly ? EXAMPLE_HINT : describeRestore(isHead, isIdentical)}
          onClick={() => onRestore(version)}
        >
          <ClockCounterClockwiseIcon />
          Restore
        </AppButton>
        <AppButton
          variant="outline"
          size="sm"
          disabled={isReadOnly}
          title={isReadOnly ? EXAMPLE_HINT : undefined}
          onClick={() => onDuplicate(version)}
        >
          <CopyIcon />
          Duplicate
        </AppButton>
        <AppButton
          variant="ghost"
          size="sm"
          shape="square"
          aria-label="Export this version"
          disabled={!loaded || isReadOnly}
          onClick={() => loaded && onExport(loaded, label)}
        >
          <UploadSimpleIcon />
        </AppButton>
      </footer>
    </aside>
  );
}
