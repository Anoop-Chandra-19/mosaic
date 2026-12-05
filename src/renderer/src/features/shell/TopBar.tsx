import {
  UploadSimpleIcon,
  ArrowUUpRightIcon,
  FloppyDiskIcon,
  GearSixIcon,
  ArrowUUpLeftIcon,
  DownloadSimpleIcon,
} from '@phosphor-icons/react';
import { AppButton, Text } from '@/components/ui-kit';
import { MosaicMark } from '@/components/MosaicMark';
import { TitleBar } from '@/components/TitleBar';
import { WindowButtons } from '@/components/WindowButtons';
import { redoShortcutLabel, shortcutLabel } from '@/lib/keyboardShortcuts';
import { useOverlayStore } from '@/stores/overlayStore';
import { usePreviewStore } from '@/stores/previewStore';
import { showToast } from '@/stores/toastStore';
import { useResumeStore } from '@/stores/resumeStore';
import { cn } from '@/lib/utils';
import { useActiveTemplate } from '@/stores/useActiveTemplate';
import { useTemplateStatus } from '@/features/templates/useTemplateStatus';
import { TemplateStatusBadge } from '@/features/templates/TemplateStatusBadge';
import { tourTargetProps } from '@/features/onboarding/tourTargets';
import { useShortcutLabel } from '@/stores/shortcutBindings';
import { DevToolsWrench } from '@/features/dev-tools/DevToolsWrench';

/*
 * As the bar gets narrower, its contents shrink in this order (`TitleBar` is the `titlebar`
 * container that these widths refer to):
 * 1. The "Mosaic" wordmark is hidden, and the logo stays.
 * 2. Import becomes an icon button.
 * 3. "Name version…" becomes an icon button.
 * 4. The "edited" badge becomes a dot (`TemplateStatusBadge`).
 * 5. The template name truncates.
 * The window buttons, Export and the empty space that drags the window keep their size.
 */
const NARROW_CLASSES = {
  hideWordmark: '@max-[62rem]/titlebar:hidden',
  importIconOnly: '@max-[57rem]/titlebar:w-8 @max-[57rem]/titlebar:px-0',
  hideImportLabel: '@max-[57rem]/titlebar:hidden',
  nameVersionIconOnly: '@max-[53rem]/titlebar:w-[1.625rem] @max-[53rem]/titlebar:px-0',
  hideNameVersionLabel: '@max-[53rem]/titlebar:hidden',
};

/** Reading an older version is a read-only mode, so the draft can't be edited from it. */
export const READING_A_VERSION = 'Go back to your draft to edit it.';

export function TopBar() {
  const openSettings = useOverlayStore((s) => s.openSettings);
  const openDialog = useOverlayStore((s) => s.openDialog);
  const activeTemplate = useActiveTemplate();
  const templateStatus = useTemplateStatus();
  const undoLabel = useResumeStore((s) => s.undoLabel);
  const redoLabel = useResumeStore((s) => s.redoLabel);
  const undo = useResumeStore((s) => s.undo);
  const redo = useResumeStore((s) => s.redo);
  const nameVersionKeys = useShortcutLabel('nameVersion');
  const settingsKeys = useShortcutLabel('openSettings');
  const previewing = usePreviewStore((s) => s.preview !== null);

  return (
    <TitleBar className="flex h-[3.125rem] items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.25">
        <WindowButtons side="left" />
        <MosaicMark size="sm" />
        <Text variant="editor" className={NARROW_CLASSES.hideWordmark}>
          Mosaic
        </Text>
        <Text variant="body" className={cn('text-ink-faint', NARROW_CLASSES.hideWordmark)}>
          /
        </Text>
        <div className="flex min-w-0 items-center gap-2">
          <Text variant="body" className="max-w-[28vw] truncate font-control text-foreground">
            {activeTemplate?.name ?? 'No resume open'}
          </Text>
          <TemplateStatusBadge status={templateStatus} />
          {activeTemplate && (
            <AppButton
              variant="outline"
              size="xs"
              onClick={() => openDialog({ kind: 'nameVersion' })}
              {...tourTargetProps('nameVersion')}
              aria-label="Name version…"
              className={NARROW_CLASSES.nameVersionIconOnly}
              title={`${
                templateStatus === 'edited'
                  ? 'Give this state a name so you can find it in history'
                  : 'Name the newest version so you can find it in history'
              }  ${nameVersionKeys}`.trim()}
            >
              <FloppyDiskIcon className="size-3" />
              <span className={NARROW_CLASSES.hideNameVersionLabel}>Name version…</span>
            </AppButton>
          )}
        </div>
      </div>

      {/* The build fixes `MODE`, so a release build leaves the developer tools out entirely. */}
      {import.meta.env.MODE !== 'release' && <DevToolsWrench />}

      {/* The buttons are in this order: Undo and Redo, Settings, then the file actions. The
          theme is set in Settings or with its shortcut. */}
      <div className="flex shrink-0 items-center gap-1.5">
        <AppButton
          variant="ghost"
          size="sm"
          shape="square"
          iconMotion="left"
          onClick={undo}
          disabled={previewing || undoLabel === null}
          aria-label="Undo"
          title={
            previewing
              ? READING_A_VERSION
              : `${undoLabel ? `Undo ${undoLabel}` : 'Nothing to undo'}  ${shortcutLabel('Z')}`
          }
        >
          <ArrowUUpLeftIcon className="h-4 w-4" />
        </AppButton>
        <AppButton
          variant="ghost"
          size="sm"
          shape="square"
          iconMotion="right"
          onClick={redo}
          disabled={previewing || redoLabel === null}
          aria-label="Redo"
          title={
            previewing
              ? READING_A_VERSION
              : `${redoLabel ? `Redo ${redoLabel}` : 'Nothing to redo'}  ${redoShortcutLabel()}`
          }
        >
          <ArrowUUpRightIcon className="h-4 w-4" />
        </AppButton>
        <span aria-hidden className="mx-0.5 h-4.5 w-px bg-line-strong" />

        <AppButton
          variant="ghost"
          size="sm"
          shape="square"
          iconMotion="turn60"
          onClick={() => openSettings()}
          {...tourTargetProps('settings')}
          aria-label="Open settings"
          title={`Settings  ${settingsKeys}`.trim()}
        >
          <GearSixIcon className="h-4 w-4" />
        </AppButton>

        <AppButton
          variant="outline"
          size="sm"
          iconMotion="down"
          onClick={() => openDialog({ kind: 'import', asNewOnly: !activeTemplate })}
          aria-label="Import resume"
          title="Import"
          className={NARROW_CLASSES.importIconOnly}
        >
          <DownloadSimpleIcon />
          <span className={NARROW_CLASSES.hideImportLabel}>Import</span>
        </AppButton>

        <AppButton
          size="sm"
          iconMotion="up"
          onClick={() =>
            activeTemplate
              ? openDialog({ kind: 'export', version: null })
              : showToast('Nothing to export yet')
          }
          aria-label="Open export dialog"
          {...tourTargetProps('export')}
        >
          <UploadSimpleIcon className="h-4 w-4" />
          Export
        </AppButton>
        <WindowButtons side="right" />
      </div>
    </TitleBar>
  );
}
