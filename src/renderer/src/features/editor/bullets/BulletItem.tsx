import { useContext, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  DotsThreeIcon,
  EyeIcon,
  EyeSlashIcon,
  ArrowsMergeIcon,
  PencilSimpleIcon,
  ArrowsSplitIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import {
  AppButton,
  AppTooltip,
  AppMenu,
  AppMenuContent,
  AppMenuItem,
  AppMenuSeparator,
  AppMenuTrigger,
} from '@/components/ui-kit';
import { SuggestionDot } from '@/features/suggestions/SuggestionDot';
import { useSuggestionDot } from '@/features/suggestions/useSuggestionDot';
import { matchesAction } from '@/stores/shortcutBindings';
import { carryTint, travelFrom } from '@/lib/motion/rowMotions';
import { ListMotionContext, useSwapMotion } from '@/lib/motion/useListMotion';
import { cn } from '@/lib/utils';
import { useResumeStore } from '@/stores/resumeStore';
import type { Bullet } from '@shared/types/resume';
import { BulletEditor, type BulletMerge } from './BulletEditor';
import { EditorCheckbox } from '../EditorCheckbox';
import {
  EDITOR_CONTROL_REVEAL_CLASSES,
  HIDDEN_WHILE_READING,
  MENU_BUTTON_SPACE,
} from '../editorClasses';
import { useEditorMenu } from '../useEditorMenu';
import { useRowInUse } from '../useRowInUse';
import { showBulletText } from '../liveEdits';
import { SortGripHandle, type SortGrip } from '../sort-list/SortList';
import { canSplitText } from './splitAndMergeBullets';
import type { BulletTint } from './useSplitAndMergeBullets';

interface EditorOpening {
  startsSplitting?: boolean;
  cursorAt?: 'start' | 'end';
}

interface BulletItemProps {
  bullet: Bullet;
  sectionId: string;
  entryId: string;
  /** True when the bullet's section is left off the resume, so the bullet is toned down too. */
  isDimmed?: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  /** Opens an empty bullet editor right below this bullet. */
  onAddBelow: () => void;
  /** The bullet's place in the entry's list, which dragging uses. */
  grip: SortGrip;
  onSplit: (text: string, at: number) => void;
  onStartMerge: (text: string) => void;
  /** Set while merging with the bullet below. The editor shows both bullets joined. */
  merge?: BulletMerge & { text: string; onCancel: () => void };
  /**
   * True when the bullet came from a split. It opens in the editor with the cursor at its
   * start.
   */
  opensAfterSplit?: boolean;
  onEditorClose?: () => void;
  tint?: BulletTint;
}

/**
 * Shows a bullet: its checkbox, and its text, which opens the bullet editor when clicked. On
 * hover, its menu floats at the text's top-right in a raised card.
 */
export function BulletItem({
  bullet,
  sectionId,
  entryId,
  isDimmed = false,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  onAddBelow,
  grip,
  onSplit,
  onStartMerge,
  merge,
  opensAfterSplit = false,
  onEditorClose,
  tint,
}: BulletItemProps) {
  const toggleBullet = useResumeStore((s) => s.toggleBullet);
  const updateBullet = useResumeStore((s) => s.updateBullet);
  const removeBullet = useResumeStore((s) => s.removeBullet);
  const duplicateBullet = useResumeStore((s) => s.duplicateBullet);
  const [editing, setEditingNow] = useState<EditorOpening | null>(
    opensAfterSplit ? { cursorAt: 'start' } : null
  );
  const { isMenuOpen, isMenuVisible, setMenuOpen, finishMenuClose } = useEditorMenu();
  const { isInUse, rowProps } = useRowInUse(isMenuVisible || grip.lifted);
  // Runs once the menu has closed, so the closing menu can't take focus from an editor.
  const afterMenu = useRef<(() => void) | null>(null);
  const motion = useContext(ListMotionContext);
  const beginSwap = useSwapMotion(editing !== null);
  const suggestion = useSuggestionDot(bullet.id);

  const setEditing = (next: EditorOpening | null) => {
    if ((next === null) !== (editing === null)) beginSwap();
    setEditingNow(next);
  };
  const toggle = () => toggleBullet(sectionId, entryId, bullet.id);
  // The duplicate slides out from under the original.
  const duplicate = () => {
    const box = motion?.getBox();
    const original = box?.querySelector(`[data-sort-id="${CSS.escape(bullet.id)}"]`);
    const fromTop = original?.getBoundingClientRect().top;
    motion?.expect({
      arrive: (row) => {
        if (fromTop !== undefined) travelFrom(row, fromTop);
        carryTint(row.querySelector('[data-bullet-text]') ?? row);
      },
    });
    duplicateBullet(sectionId, entryId, bullet.id);
  };
  const remove = () => removeBullet(sectionId, entryId, bullet.id);
  const closeEditor = () => {
    setEditing(null);
    onEditorClose?.();
  };
  const saveText = (text: string) => {
    closeEditor();
    if (text !== bullet.text) updateBullet(sectionId, entryId, bullet.id, text);
  };
  const startMerge = isLast ? undefined : onStartMerge;

  if (merge) {
    return (
      <BulletEditor
        // The duplicate gets its own editing session, so an editor already open on this
        // bullet doesn't carry over into it.
        key="merge"
        initial={merge.text}
        merge={merge}
        onSave={() => {}}
        onCancel={merge.onCancel}
      />
    );
  }

  if (editing) {
    return (
      <BulletEditor
        key="edit"
        initial={bullet.text}
        startsSplitting={editing.startsSplitting}
        cursorAt={editing.cursorAt}
        isOff={!bullet.selected}
        startsTinted={tint === 'carried'}
        livePreview={(text) => showBulletText(entryId, bullet.id, text)}
        saveNote={
          suggestion && !suggestion.isStale
            ? 'A suggestion is waiting on this bullet. Saving your edit puts it out of date; an undo brings it back.'
            : undefined
        }
        onSave={saveText}
        onCancel={closeEditor}
        onAddBelow={(text) => {
          saveText(text);
          onAddBelow();
        }}
        onMove={(direction) => {
          if (direction < 0 && !isFirst) onMoveUp();
          if (direction > 0 && !isLast) onMoveDown();
        }}
        onDelete={remove}
        onSplit={(text, at) => {
          closeEditor();
          onSplit(text, at);
        }}
        onMergeBelow={
          startMerge &&
          ((text) => {
            closeEditor();
            startMerge(text);
          })
        }
      />
    );
  }

  // This handles keys while focus is anywhere in the row: its checkbox, grip or menu button.
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = event.nativeEvent;
    let run: (() => void) | undefined;
    if (matchesAction(keys, 'moveBulletUp') && !isFirst) run = onMoveUp;
    else if (matchesAction(keys, 'moveBulletDown') && !isLast) run = onMoveDown;
    else if (matchesAction(keys, 'newBulletBelow')) run = onAddBelow;
    else if (matchesAction(keys, 'deleteBullet')) run = remove;
    else if (matchesAction(keys, 'mergeBullets') && startMerge) {
      run = () => startMerge(bullet.text);
    }
    if (!run) return;
    event.preventDefault();
    event.stopPropagation();
    run();
  };

  return (
    <div
      onKeyDown={handleKeyDown}
      {...rowProps}
      className={cn(
        'group/bullet relative flex items-start gap-2 py-(--density-bullet) text-body text-pretty',
        // The line-through is added only while the bullet is off, because a text selection
        // paints the line even when it is transparent.
        'transition-colors duration-200',
        bullet.selected ? 'text-ink-soft' : 'text-ink-faint line-through decoration-line-heavy'
      )}
    >
      <SortGripHandle
        grip={grip}
        label="Drag bullet to reorder"
        isInUse={isInUse}
        className={cn('mt-px', EDITOR_CONTROL_REVEAL_CLASSES.bullet)}
      />
      <EditorCheckbox
        small
        dimmed={isDimmed}
        checked={bullet.selected}
        onCheckedChange={toggle}
        className="mt-[0.15625rem]"
        aria-label="Toggle bullet visibility"
      />
      <AppTooltip content={bullet.text ? 'Click to edit' : undefined} shouldFollowPointer>
        <div
          onClick={() => setEditing({})}
          data-bullet-text=""
          className={cn(
            '-mx-1 -my-px min-w-0 flex-1 cursor-text rounded-[0.3125rem] px-1 py-px hover:bg-line',
            tint === 'fresh' && 'animate-fresh-wash',
            tint === 'carried' && 'animate-carry-tint'
          )}
        >
          <span
            onClick={(event) => event.stopPropagation()}
            className={cn(
              'relative z-10 float-right -mt-0.5 -mr-0.5 ml-2 flex rounded-[0.4375rem] border border-line-strong bg-pane-raised p-0.5 shadow-floating',
              isMenuVisible ? 'visible' : EDITOR_CONTROL_REVEAL_CLASSES.bullet
            )}
          >
            {isInUse ? (
              <AppMenu open={isMenuOpen} onOpenChange={setMenuOpen}>
                <AppMenuTrigger asChild>
                  <AppButton
                    variant="ghost"
                    size="xs"
                    shape="square"
                    aria-label="Bullet actions"
                    className={HIDDEN_WHILE_READING}
                  >
                    <DotsThreeIcon />
                  </AppButton>
                </AppMenuTrigger>
                <AppMenuContent
                  align="end"
                  onCloseAutoFocus={(event) => {
                    finishMenuClose();
                    const open = afterMenu.current;
                    if (!open) return;
                    afterMenu.current = null;
                    event.preventDefault();
                    open();
                  }}
                >
                  <AppMenuItem onSelect={toggle}>
                    {bullet.selected ? <EyeSlashIcon /> : <EyeIcon />}
                    {bullet.selected ? 'Leave off the resume' : 'Put on the resume'}
                  </AppMenuItem>
                  <AppMenuItem
                    onSelect={() => {
                      afterMenu.current = () => setEditing({});
                    }}
                  >
                    <PencilSimpleIcon />
                    Edit text
                  </AppMenuItem>
                  <AppMenuItem onSelect={duplicate}>
                    <CopyIcon />
                    Duplicate
                  </AppMenuItem>
                  <AppMenuSeparator />
                  <AppMenuItem
                    disabled={!canSplitText(bullet.text)}
                    onSelect={() => {
                      afterMenu.current = () => setEditing({ startsSplitting: true });
                    }}
                  >
                    <ArrowsSplitIcon />
                    Split bullet
                  </AppMenuItem>
                  <AppMenuItem
                    disabled={!startMerge}
                    onSelect={() => {
                      afterMenu.current = () => startMerge?.(bullet.text);
                    }}
                  >
                    <ArrowsMergeIcon />
                    Merge with bullet below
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
                  <AppMenuItem variant="destructive" onSelect={remove}>
                    <TrashIcon />
                    Delete bullet
                  </AppMenuItem>
                </AppMenuContent>
              </AppMenu>
            ) : (
              <span className={MENU_BUTTON_SPACE} />
            )}
          </span>
          {suggestion && <SuggestionDot dot={suggestion} className="float-left mr-0.5" />}
          {bullet.text || <span className="text-ink-faint no-underline">Empty bullet</span>}
        </div>
      </AppTooltip>
    </div>
  );
}
