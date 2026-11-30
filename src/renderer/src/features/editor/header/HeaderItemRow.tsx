import { useRef, useState } from 'react';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  DotsThreeIcon,
  EyeIcon,
  EyeSlashIcon,
  LinkIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import {
  AppButton,
  AppTooltip,
  Badge,
  AppMenu,
  AppMenuContent,
  AppMenuItem,
  AppMenuSeparator,
  AppMenuTrigger,
} from '@/components/ui-kit';
import { resolveHeaderItemHref, getHeaderKindInfo } from '@shared/resume/resumeHeader';
import { useSwapMotion } from '@/lib/motion/useListMotion';
import { cn } from '@/lib/utils';
import { useResumeStore } from '@/stores/resumeStore';
import { useUiStore } from '@/stores/uiStore';
import type { HeaderItem, HeaderLine } from '@shared/types/resume';
import { HIDDEN_WHILE_READING } from '../editorClasses';
import { HEADER_ICONS } from './headerIcons';
import { HeaderItemEditor, LEAVE_OFF_HINT, type HeaderItemField } from './HeaderItemEditor';

/** A link as a short label: no scheme, no "www.", no trailing slash. */
const shortLink = (link: string) =>
  link
    .trim()
    .replace(/^(?:[a-z][a-z\d+.-]*:(?:\/\/)?)?(?:www\.)?/i, '')
    .replace(/\/$/, '');

interface HeaderItemRowProps {
  item: HeaderItem;
  line: HeaderLine;
  lines: HeaderLine[];
  /** Open for editing when first shown: an item just added. */
  shouldStartEditing?: boolean;
}

/**
 * One item at rest: its text, its link, whether it is on the page. Hidden text is struck
 * through; an item with a link but no text prints nothing, and says so.
 */
export function HeaderItemRow({
  item,
  line,
  lines,
  shouldStartEditing = false,
}: HeaderItemRowProps) {
  const shouldShowIcon = useUiStore((s) => s.shouldShowHeaderIcons);
  const update = useResumeStore((s) => s.updateHeaderItem);
  const move = useResumeStore((s) => s.moveHeaderItem);
  const moveToLine = useResumeStore((s) => s.moveHeaderItemToLine);
  const duplicate = useResumeStore((s) => s.duplicateHeaderItem);
  const remove = useResumeStore((s) => s.removeHeaderItem);
  const [editing, setEditingNow] = useState<HeaderItemField | null>(
    shouldStartEditing ? 'text' : null
  );
  const editAfterMenu = useRef(false);
  const beginSwap = useSwapMotion(editing !== null);

  const setEditing = (next: HeaderItemField | null) => {
    if ((next === null) !== (editing === null)) beginSwap();
    setEditingNow(next);
  };
  const toggleShown = () => update(item.id, { shown: !item.shown });

  if (editing) {
    return (
      <div data-motion-id={item.id}>
        <HeaderItemEditor
          item={item}
          focus={editing}
          onToggleShown={toggleShown}
          onCancel={() => setEditing(null)}
          onSave={(patch) => {
            setEditing(null);
            update(item.id, patch);
          }}
        />
      </div>
    );
  }

  const { label } = getHeaderKindInfo(item.kind);
  const Icon = HEADER_ICONS[item.kind];
  const index = line.items.indexOf(item);
  const href = resolveHeaderItemHref(item);
  const isLinkSameAsText = shortLink(item.url) === shortLink(item.text);
  const isUnprinted = item.shown && !item.text;

  return (
    <div
      data-motion-id={item.id}
      className={cn(
        'flex min-h-8.5 items-center gap-1.75 py-px',
        // The text's hover fill bleeds left, so its words line up with the caption above.
        !shouldShowIcon && '-ml-1.5'
      )}
    >
      {shouldShowIcon && <Icon className="-mr-1.5 size-3.25 shrink-0 text-ink-faint" aria-hidden />}
      <AppButton
        variant="ghost"
        size="sm"
        shape="text"
        onClick={() => setEditing('text')}
        title="Edit text and link"
        className={cn(
          // Sized by its words, so a short item keeps them whole beside a long link.
          // Struck only while off: a selection paints even a transparent line.
          'flex-auto transition-colors duration-200',
          !item.shown && 'text-ink-faint line-through decoration-line-heavy',
          isUnprinted && 'text-ink-faint'
        )}
      >
        {item.text || <span className="text-ink-faint">{label}</span>}
      </AppButton>

      {item.url ? (
        <AppButton
          variant="outline"
          size="2xs"
          shape="pill"
          onClick={() => setEditing('url')}
          title={`Links to ${href || item.url}`}
          aria-label="Edit link"
          className={cn(
            // In a narrow pane the link shows as its glyph alone, so the text keeps its words.
            'max-w-28 min-w-5.5 shrink-8 font-regular text-ink-muted @max-[20rem]/pane:w-5.5 @max-[20rem]/pane:px-0',
            !item.shown && 'border-line text-ink-faint',
            isLinkSameAsText && 'w-5.5 px-0'
          )}
        >
          <LinkIcon className="size-2.5" />
          {!isLinkSameAsText && (
            <span className="truncate @max-[20rem]/pane:hidden">{shortLink(item.url)}</span>
          )}
        </AppButton>
      ) : (
        <AppButton
          variant="dashed"
          size="2xs"
          shape="pill"
          onClick={() => setEditing('url')}
          title="Add a link"
          className={cn('border-line-strong font-regular text-ink-faint', HIDDEN_WHILE_READING)}
        >
          <PlusIcon className="size-2.5" />
          <span>link</span>
        </AppButton>
      )}

      {isUnprinted && item.url && (
        <AppTooltip content="Nothing prints without text. The link is kept.">
          <Badge size="sm">no text</Badge>
        </AppTooltip>
      )}

      <AppButton
        variant="ghost"
        size="xs"
        shape="square"
        onClick={toggleShown}
        aria-label={item.shown ? 'Leave off the page' : 'Put back on the page'}
        title={item.shown ? LEAVE_OFF_HINT : undefined}
      >
        {item.shown ? <EyeIcon /> : <EyeSlashIcon />}
      </AppButton>
      <AppMenu>
        <AppMenuTrigger asChild>
          <AppButton
            variant="ghost"
            size="xs"
            shape="square"
            aria-label={`${label} actions`}
            className={HIDDEN_WHILE_READING}
          >
            <DotsThreeIcon />
          </AppButton>
        </AppMenuTrigger>
        <AppMenuContent
          align="end"
          onCloseAutoFocus={(event) => {
            // The editor opens once the menu has closed: while open, the menu holds focus
            // and would take it back from the text field.
            if (!editAfterMenu.current) return;
            editAfterMenu.current = false;
            event.preventDefault();
            setEditing('text');
          }}
        >
          <AppMenuItem
            onSelect={() => {
              editAfterMenu.current = true;
            }}
          >
            <PencilSimpleIcon />
            Edit text and link
          </AppMenuItem>
          <AppMenuItem onSelect={toggleShown}>
            {item.shown ? <EyeSlashIcon /> : <EyeIcon />}
            {item.shown ? 'Leave off the page' : 'Put back on the page'}
          </AppMenuItem>
          <AppMenuSeparator />
          <AppMenuItem disabled={!item.text} onSelect={() => update(item.id, { text: '' })}>
            <XIcon />
            Clear text
          </AppMenuItem>
          <AppMenuItem disabled={!item.url} onSelect={() => update(item.id, { url: '' })}>
            <XIcon />
            Clear link
          </AppMenuItem>
          <AppMenuSeparator />
          <AppMenuItem disabled={index === 0} onSelect={() => move(item.id, -1)}>
            <ArrowUpIcon />
            Move up
          </AppMenuItem>
          <AppMenuItem disabled={index === line.items.length - 1} onSelect={() => move(item.id, 1)}>
            <ArrowDownIcon />
            Move down
          </AppMenuItem>
          {lines.map((other, number) =>
            other.id === line.id ? null : (
              <AppMenuItem key={other.id} onSelect={() => moveToLine(item.id, other.id)}>
                <ArrowDownIcon className={cn(number < lines.indexOf(line) && 'rotate-180')} />
                Move to line {number + 1}
              </AppMenuItem>
            )
          )}
          <AppMenuSeparator />
          <AppMenuItem onSelect={() => duplicate(item.id)}>
            <CopyIcon />
            Duplicate
          </AppMenuItem>
          <AppMenuItem variant="destructive" onSelect={() => remove(item.id)}>
            <TrashIcon />
            Remove
          </AppMenuItem>
        </AppMenuContent>
      </AppMenu>
    </div>
  );
}
