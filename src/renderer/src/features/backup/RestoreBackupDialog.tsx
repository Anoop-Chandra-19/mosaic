import { useState } from 'react';
import { WarningIcon, ArchiveIcon, FileCodeIcon } from '@phosphor-icons/react';
import {
  AppButton,
  AppDialog,
  AppDialogContent,
  AppDialogDescription,
  AppRadioGroup,
  AppRadioGroupItem,
  DialogFrameBody,
  DialogFrameFooter,
  DialogFrameHeader,
  Note,
  Text,
} from '@/components/ui-kit';
import { CHOICE_CARD_CLASSES } from '@/components/kit/controlStyles';
import { formatRelativeTime } from '@shared/time/formatTime';
import { formatCount } from '@/lib/formatCount';
import { easeHeightChanges } from '@/lib/motion/easeHeightChanges';

import { cn } from '@/lib/utils';
import { useAgentSettingsStore } from '@/stores/agentSettingsStore';
import { useDialog, useOverlayStore } from '@/stores/overlayStore';
import { attempt, showToast } from '@/stores/toastStore';
import { useTemplateStore } from '@/stores/templateStore';
import type { ImportMode, OpenedBackup } from '@shared/types/bundle';
import { countBundle } from './backupFiles';

/** "Backend, Frontend, and 2 more" */
function listNames(names: string[], shown = 3): string {
  if (names.length <= shown) return names.join(', ');
  return `${names.slice(0, shown).join(', ')}, and ${names.length - shown} more`;
}

/**
 * Confirm what a backup holds before anything is written. With templates already here,
 * the user chooses: add the backup's beside them, or replace everything with it. Open
 * once a file is chosen — from Settings, the Import dialog, or Start.
 */
export function RestoreBackupDialog() {
  const { isOpen, request } = useDialog('restoreBackup');
  const closeDialog = useOverlayStore((s) => s.closeDialog);
  const close = () => closeDialog('restoreBackup');
  const backup = isOpen ? (request?.backup ?? null) : null;

  return (
    <AppDialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <AppDialogContent
        ref={easeHeightChanges}
        showCloseButton={false}
        className="w-[min(35rem,96vw)] gap-0 p-0"
      >
        {/* Mounted per file, so the choice starts on the safe option each time. */}
        {backup && <RestoreForm backup={backup} onDone={close} />}
      </AppDialogContent>
    </AppDialog>
  );
}

function RestoreForm({ backup, onDone }: { backup: OpenedBackup; onDone: () => void }) {
  const localCount = useTemplateStore((s) => s.templates.length);
  const importBundle = useTemplateStore((s) => s.importBundle);
  const closeSurface = useOverlayStore((s) => s.closeSurface);
  // While the assistant is off, nothing in the app mentions suggestions.
  const isAssistantOn = useAgentSettingsStore((s) => s.enabled);
  const [mode, setMode] = useState<ImportMode>('as-new-template');
  const [restoring, setRestoring] = useState(false);

  const { templates, versions } = countBundle(backup.bundle);
  const exportedAt = Date.parse(backup.bundle.exportedAt);
  // Nothing here to keep or lose: restore it exactly, ids and all.
  const effectiveMode: ImportMode = localCount === 0 ? 'restore-all' : mode;
  const replacing = effectiveMode === 'restore-all' && localCount > 0;

  const restore = async () => {
    setRestoring(true);
    const restored = await attempt(
      importBundle(backup.text, effectiveMode),
      'Could not restore the backup'
    );
    setRestoring(false);
    if (!restored) return;
    // Chosen from the Start panel: there is a template open now.
    closeSurface('start');
    showToast(
      effectiveMode === 'restore-all'
        ? `Restored ${formatCount(templates, 'template')} from the backup`
        : `Added ${formatCount(templates, 'template')} from the backup`
    );
    onDone();
  };

  return (
    <>
      <DialogFrameHeader
        icon={ArchiveIcon}
        title="Restore a backup"
        closeLabel="Close"
        onClose={onDone}
      />
      <DialogFrameBody>
        <AppDialogDescription>
          {localCount === 0
            ? 'Mosaic has no templates, so the backup’s become yours, with their history.'
            : 'Check what the file holds, then choose what happens to the templates here.'}
        </AppDialogDescription>

        <div className="flex items-start gap-3 rounded-[0.5625rem] border border-line bg-pane p-3">
          <FileCodeIcon className="mt-0.5 size-4 shrink-0 text-ink-muted" />
          <div className="min-w-0">
            <Text as="p" variant="meta" className="truncate text-foreground">
              {backup.fileName}
            </Text>
            <Text as="p" variant="secondary" className="tabular-nums">
              {Number.isNaN(exportedAt) ? '' : `Backed up ${formatRelativeTime(exportedAt)} · `}
              {formatCount(templates, 'template')}, {formatCount(versions, 'version')}
            </Text>
            <Text as="p" variant="secondary" className="mt-1">
              {listNames(backup.bundle.templates.map((entry) => entry.template.name))}
            </Text>
          </div>
        </div>

        {localCount > 0 && (
          <AppRadioGroup
            value={mode}
            onValueChange={(value) => setMode(value as ImportMode)}
            aria-label="What happens to the templates here"
            className="gap-2"
          >
            <ModeOption
              value="as-new-template"
              selected={mode}
              label="Add as new templates"
              description={`Keeps everything here and adds the backup’s ${formatCount(templates, 'template')} beside it.`}
            />
            <ModeOption
              value="restore-all"
              selected={mode}
              label="Replace everything"
              description={`Deletes the ${formatCount(localCount, 'template')} here, ${isAssistantOn ? 'history and suggestions' : 'history'} included, and rebuilds Mosaic from the backup.`}
            />
          </AppRadioGroup>
        )}

        <Note isShown={replacing} icon={WarningIcon} tone="warn" size="sm">
          Replacing can’t be undone. Back up first if you might want what’s here.
        </Note>
      </DialogFrameBody>

      <DialogFrameFooter>
        <AppButton variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </AppButton>
        <AppButton
          variant={replacing ? 'destructive' : 'solid'}
          size="sm"
          disabled={restoring}
          onClick={() => void restore()}
        >
          {replacing
            ? 'Replace everything'
            : effectiveMode === 'restore-all'
              ? 'Restore'
              : `Add ${formatCount(templates, 'template')}`}
        </AppButton>
      </DialogFrameFooter>
    </>
  );
}

function ModeOption({
  value,
  selected,
  label,
  description,
}: {
  value: ImportMode;
  selected: ImportMode;
  label: string;
  description: string;
}) {
  const id = `restore-mode-${value}`;
  return (
    <label
      htmlFor={id}
      className={cn(
        CHOICE_CARD_CLASSES.base,
        value === selected ? CHOICE_CARD_CLASSES.chosen : CHOICE_CARD_CLASSES.idle
      )}
    >
      <AppRadioGroupItem id={id} value={value} className="mt-0.5" />
      <span className="min-w-0">
        <Text variant="strong" className="block">
          {label}
        </Text>
        <Text variant="secondary" className="mt-0.5 block">
          {description}
        </Text>
      </span>
    </label>
  );
}
