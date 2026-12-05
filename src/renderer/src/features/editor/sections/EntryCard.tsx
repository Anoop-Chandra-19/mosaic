import { useState, type KeyboardEvent } from 'react';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  DotsThreeIcon,
  EyeIcon,
  EyeSlashIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import {
  AppButton,
  AppMenu,
  AppMenuContent,
  AppMenuItem,
  AppMenuSeparator,
  AppMenuTrigger,
  Text,
} from '@/components/ui-kit';
import { ConfirmDeleteDialog } from '@/components/ConfirmDeleteDialog';
import { SuggestionDot } from '@/features/suggestions/SuggestionDot';
import { useSuggestionDot } from '@/features/suggestions/useSuggestionDot';
import { matchesAction } from '@/stores/shortcutBindings';
import { isTypingField } from '@/lib/keyboardShortcuts';
import { ListMotionContext, useSwapMotion } from '@/lib/motion/useListMotion';
import { cn } from '@/lib/utils';
import { formatEntryHeading } from '@/lib/resume/entryHeading';
import type { ResumeEntry, SectionLayout } from '@shared/types/resume';
import { useResumeStore } from '@/stores/resumeStore';
import { useUiStore } from '@/stores/uiStore';
import { AddBulletButton } from '../bullets/AddBulletButton';
import { BulletEditor } from '../bullets/BulletEditor';
import { BulletItem } from '../bullets/BulletItem';
import { useSplitAndMergeBullets } from '../bullets/useSplitAndMergeBullets';
import { EditorCheckbox } from '../EditorCheckbox';
import { EDITOR_CONTROL_REVEAL_CLASSES, HIDDEN_WHILE_READING } from '../editorClasses';
import { useEditorMenu } from '../useEditorMenu';
import { useRowInUse } from '../useRowInUse';
import { Fold } from '@/components/Fold';
import { InlineEditField } from '../InlineEditField';
import { showEntryFields, showNewBullet } from '../liveEdits';
import { swapNeighbours } from '../sort-list/listOrder';
import { countHeadingLines } from './countHeadingLines';
import { SortGripHandle, SortList, type SortGrip } from '../sort-list/SortList';

interface EntryCardProps {
  entry: ResumeEntry;
  sectionId: string;
  layout: SectionLayout;
  /** True when the whole section is left off, so its entries are toned down too. */
  isSectionHidden?: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  /** The entry's place in the section's list, which dragging the card by its heading uses. */
  grip: SortGrip;
}

/** These are the design's `.emeta` fields, which are only as wide as their text. */
const META_FIELD = 'max-w-full flex-none';

/**
 * Shows an entry in the outline, attached to its section's rail: its checkbox, its heading's
 * parts and its bullets. On hover, its menu floats at the top-right.
 */
export function EntryCard({
  entry,
  sectionId,
  layout,
  isSectionHidden = false,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  grip,
}: EntryCardProps) {
  const toggleEntry = useResumeStore((s) => s.toggleEntry);
  const updateEntry = useResumeStore((s) => s.updateEntry);
  const removeEntry = useResumeStore((s) => s.removeEntry);
  const duplicateEntry = useResumeStore((s) => s.duplicateEntry);
  const addBullet = useResumeStore((s) => s.addBullet);
  const reorderBullets = useResumeStore((s) => s.reorderBullets);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // The confirmation mounts the first time it is asked for, then stays mounted so it can
  // animate closed.
  const [isConfirmMounted, setIsConfirmMounted] = useState(false);
  const { isMenuOpen, isMenuVisible, setMenuOpen, finishMenuClose } = useEditorMenu();
  const { isInUse, rowProps } = useRowInUse(isMenuVisible || grip.lifted);
  // Alt+Enter on a bullet opens an empty editor under it, which adds a bullet there once
  // saved.
  const [addingAfterId, setAddingAfterIdNow] = useState<string | null>(null);
  const isTextOnly = layout === 'lines';
  // The design fades a left-off entry. The project uses tones instead of opacity, so every
  // text colour in it drops to the faintest.
  const isDimmed = !entry.selected || isSectionHidden;
  const update = (patch: Partial<ResumeEntry>) => updateEntry(sectionId, entry.id, patch);
  const paperSize = useUiStore((s) => s.paperSize);
  const headingLines = isTextOnly ? null : countHeadingLines(entry, paperSize);
  // This is a suggestion for a line or for the entry: leaving the page, coming back, or a new
  // bullet.
  const suggestion = useSuggestionDot(entry.id);

  const { motion, listRef, shownIds, isMerging, bulletRowProps } = useSplitAndMergeBullets(
    sectionId,
    entry
  );
  const beginAddSwap = useSwapMotion(addingAfterId, motion);
  const setAddingAfterId = (id: string | null) => {
    if (id !== addingAfterId) beginAddSwap();
    setAddingAfterIdNow(id);
  };

  const bulletIds = entry.bullets.map((bullet) => bullet.id);
  const moveBullet = (index: number, direction: -1 | 1) => {
    const next = swapNeighbours(bulletIds, index, direction);
    if (next) reorderBullets(sectionId, entry.id, next);
  };

  // This handles keys while focus is anywhere in the entry, except a field being typed in.
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isTypingField(event.target)) return;
    if (!matchesAction(event.nativeEvent, 'duplicateEntry')) return;
    event.preventDefault();
    event.stopPropagation();
    duplicateEntry(sectionId, entry.id);
  };

  return (
    // Off screen, the browser skips the entry's style and layout. A long resume holds
    // thousands of elements here, and a change that reaches the whole page (such as a
    // dialog blocking the pointer) would otherwise visit every one. The entry keeps the
    // height it last had.
    <div
      onKeyDown={handleKeyDown}
      {...rowProps}
      className={cn(
        'group/entry relative ml-3.5 rounded-sm border-l border-line pt-1.75 pr-1.5 pb-2.25 pl-2.25 [contain-intrinsic-size:auto_20rem] [content-visibility:auto] hover:bg-line dense:px-2 dense:py-1.75',
        isDimmed && '**:text-ink-faint'
      )}
    >
      <div className="flex items-start gap-2">
        {/* The controls align to the heading line, not the card. An entry grows downward with
            its meta and bullets, so centring them on the box would move them away from the
            heading. */}
        <SortGripHandle
          grip={grip}
          label="Drag entry to reorder"
          isInUse={isInUse}
          className={cn('mt-1', EDITOR_CONTROL_REVEAL_CLASSES.entry)}
        />
        <EditorCheckbox
          dimmed={isDimmed}
          checked={entry.selected}
          onCheckedChange={() => toggleEntry(sectionId, entry.id)}
          className="mt-0.5"
          aria-label="Toggle entry visibility"
        />

        <div className="min-w-0 flex-1">
          {isTextOnly ? (
            <div className="flex pr-8.5">
              {suggestion && <SuggestionDot dot={suggestion} className="shrink-0" />}
              <InlineEditField
                value={entry.text ?? ''}
                onSave={(v) => update({ text: v })}
                livePreview={(text) => showEntryFields(entry.id, { text })}
                placeholder="Click to edit..."
              />
            </div>
          ) : (
            <div className="flex flex-col gap-0.5 pr-8.5">
              <div className="flex min-w-0">
                {suggestion && <SuggestionDot dot={suggestion} className="shrink-0" />}
                <InlineEditField
                  value={entry.title ?? ''}
                  onSave={(v) => update({ title: v })}
                  livePreview={(title) => showEntryFields(entry.id, { title })}
                  placeholder="Role or title"
                  label="Title"
                  variant="editor"
                />
              </div>
              <div className="flex min-w-0">
                <InlineEditField
                  value={entry.organization ?? ''}
                  onSave={(v) => update({ organization: v })}
                  livePreview={(organization) => showEntryFields(entry.id, { organization })}
                  placeholder="Company or context"
                  label="Organization"
                />
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-ink-faint">
                <InlineEditField
                  value={entry.location ?? ''}
                  onSave={(v) => update({ location: v })}
                  livePreview={(location) => showEntryFields(entry.id, { location })}
                  placeholder="Location or Remote"
                  label="Location"
                  variant="secondary"
                  className={META_FIELD}
                />
                <Text aria-hidden variant="secondary" className="text-ink-faint">
                  ·
                </Text>
                <InlineEditField
                  value={entry.dates ?? ''}
                  onSave={(v) => update({ dates: v })}
                  livePreview={(dates) => showEntryFields(entry.id, { dates })}
                  placeholder="Dates"
                  label="Dates"
                  variant="secondary"
                  className={META_FIELD}
                />
              </div>
              {!isDimmed && headingLines !== null && headingLines > 1 && (
                <Text as="p" variant="secondary" className="mt-1 text-warn">
                  The heading prints on {headingLines} lines beside the dates. Shorten the title,
                  organization or location to keep it on one.
                </Text>
              )}
            </div>
          )}

          {/* A left-off entry keeps its bullets, but they stay folded until it is back on. */}
          {!isTextOnly && (
            <Fold isOpen={entry.selected}>
              <ListMotionContext value={motion}>
                <div
                  ref={listRef}
                  className="relative mt-(--density-gap) flex flex-col gap-(--density-row)"
                >
                  <SortList
                    ids={shownIds}
                    kind="bullet"
                    className="flex flex-col gap-(--density-row)"
                    // During a merge, the list lacks the merged bullet, and an order would drop
                    // it.
                    onReorder={(ids) => isMerging || reorderBullets(sectionId, entry.id, ids)}
                    renderRow={(id, grip) => {
                      const index = entry.bullets.findIndex((bullet) => bullet.id === id);
                      const row = (
                        <BulletItem
                          bullet={entry.bullets[index]}
                          sectionId={sectionId}
                          entryId={entry.id}
                          grip={grip}
                          isDimmed={isSectionHidden}
                          isFirst={index === 0}
                          isLast={index === entry.bullets.length - 1}
                          onMoveUp={() => moveBullet(index, -1)}
                          onMoveDown={() => moveBullet(index, 1)}
                          onAddBelow={() => setAddingAfterId(id)}
                          {...bulletRowProps(entry.bullets[index])}
                        />
                      );
                      if (addingAfterId !== id) return row;
                      return (
                        <div className="flex flex-col gap-(--density-row)">
                          {row}
                          <BulletEditor
                            initial=""
                            livePreview={(text) => showNewBullet(entry.id, text, id)}
                            onSave={(text) => {
                              if (text) addBullet(sectionId, entry.id, text, id);
                              setAddingAfterId(null);
                            }}
                            onCancel={() => setAddingAfterId(null)}
                            onAddBelow={(text) => {
                              setAddingAfterId(
                                text ? addBullet(sectionId, entry.id, text, id) : null
                              );
                            }}
                            onPasteLines={(lines) => {
                              lines.reduce(
                                (after, line) => addBullet(sectionId, entry.id, line, after),
                                id
                              );
                              setAddingAfterId(null);
                            }}
                          />
                        </div>
                      );
                    }}
                  />
                  <AddBulletButton
                    onAdd={(text) => addBullet(sectionId, entry.id, text)}
                    livePreview={(text) => showNewBullet(entry.id, text)}
                  />
                </div>
              </ListMotionContext>
            </Fold>
          )}
        </div>

        {/* On hover, the menu floats over the heading's top-right corner in a raised card. */}
        {isInUse && (
          <div
            className={cn(
              'absolute top-1.25 right-1.25 z-10 flex rounded-[0.4375rem] border border-line-strong bg-pane-raised p-0.5 shadow-floating',
              isMenuVisible ? 'visible' : EDITOR_CONTROL_REVEAL_CLASSES.entry
            )}
          >
            <AppMenu open={isMenuOpen} onOpenChange={setMenuOpen}>
              <AppMenuTrigger asChild>
                <AppButton
                  variant="ghost"
                  size="xs"
                  shape="square"
                  aria-label="Entry actions"
                  className={HIDDEN_WHILE_READING}
                >
                  <DotsThreeIcon />
                </AppButton>
              </AppMenuTrigger>
              <AppMenuContent align="end" onCloseAutoFocus={finishMenuClose}>
                <AppMenuItem onSelect={() => toggleEntry(sectionId, entry.id)}>
                  {entry.selected ? <EyeSlashIcon /> : <EyeIcon />}
                  {entry.selected ? 'Leave off the resume' : 'Put on the resume'}
                </AppMenuItem>
                <AppMenuItem onSelect={() => duplicateEntry(sectionId, entry.id)}>
                  <CopyIcon />
                  Duplicate entry
                </AppMenuItem>
                <AppMenuSeparator />
                <AppMenuItem disabled={isFirst} onSelect={onMoveUp}>
                  <ArrowUpIcon />
                  Move up
                </AppMenuItem>
                <AppMenuItem disabled={isLast} onSelect={onMoveDown}>
                  <ArrowDownIcon />
                  Move down
                </AppMenuItem>
                <AppMenuSeparator />
                <AppMenuItem
                  variant="destructive"
                  onSelect={() => {
                    setIsConfirmMounted(true);
                    setConfirmOpen(true);
                  }}
                >
                  <TrashIcon />
                  Delete entry…
                </AppMenuItem>
              </AppMenuContent>
            </AppMenu>
          </div>
        )}
      </div>

      {isConfirmMounted && (
        <ConfirmDeleteDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title="Delete entry?"
          description={`This will permanently remove “${formatEntryHeading(entry) || entry.text || 'this entry'}” and all its bullets.`}
          onConfirm={() => removeEntry(sectionId, entry.id)}
        />
      )}
    </div>
  );
}
