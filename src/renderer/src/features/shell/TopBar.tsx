import {
  DownloadSimpleIcon,
  MoonIcon,
  ArrowUUpRightIcon,
  FloppyDiskIcon,
  GearIcon,
  SunIcon,
  ArrowUUpLeftIcon,
  UploadSimpleIcon,
} from '@phosphor-icons/react';
import { AppButton, Text } from '@/components/ui-kit';
import { MosaicMark } from '@/components/MosaicMark';
import { redoShortcutLabel, shortcutLabel } from '@/lib/keyboardShortcuts';
import { useOverlayStore } from '@/stores/overlayStore';
import { usePreviewStore } from '@/stores/previewStore';
import { showToast } from '@/stores/toastStore';
import { useResumeStore } from '@/stores/resumeStore';
import { useIsDarkTheme } from './useAppearance';
import { useUiStore } from '@/stores/uiStore';
import { useActiveTemplate } from '@/stores/useActiveTemplate';
import { useTemplateStatus } from '@/features/templates/useTemplateStatus';
import { TemplateStatusBadge } from '@/features/templates/TemplateStatusBadge';
import { tourTargetProps } from '@/features/onboarding/tourTargets';
import { useShortcutLabel } from '@/stores/shortcutBindings';
import { DevToolsWrench } from '@/features/dev-tools/DevToolsWrench';

/** Reading an older version is a read mode: the draft is left where it is. */
export const READING_A_VERSION = 'Go back to your draft to edit it.';

export function TopBar() {
  const isDark = useIsDarkTheme();
  const setTheme = useUiStore((s) => s.setTheme);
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
    <header className="flex h-[3.125rem] shrink-0 items-center justify-between gap-3 border-b border-line bg-background pr-2.5 pl-3">
      <div className="flex min-w-0 items-center gap-2.25">
        <MosaicMark size="sm" />
        <Text variant="editor">Mosaic</Text>
        <Text variant="body" className="text-ink-faint">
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
              title={`${
                templateStatus === 'edited'
                  ? 'Give this state a name so you can find it in history'
                  : 'Name the newest version so you can find it in history'
              }  ${nameVersionKeys}`.trim()}
            >
              <FloppyDiskIcon className="size-3" />
              Name version…
            </AppButton>
          )}
        </div>
      </div>

      {/* A constant per build, so a release build drops the tools entirely. */}
      {import.meta.env.MODE !== 'release' && <DevToolsWrench />}

      {/* As in the design: undo and redo, Settings, then the theme and the file actions. */}
      <div className="flex shrink-0 items-center gap-1.5">
        <AppButton
          variant="ghost"
          size="sm"
          shape="square"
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
          onClick={() => openSettings()}
          {...tourTargetProps('settings')}
          aria-label="Open settings"
          title={`Settings  ${settingsKeys}`.trim()}
        >
          <GearIcon className="h-4 w-4" />
        </AppButton>
        <span aria-hidden className="mx-0.5 h-4.5 w-px bg-line-strong" />

        <AppButton
          variant="ghost"
          size="sm"
          shape="square"
          // A choice made here is a choice: it leaves System for the theme it switches to.
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          aria-label="Toggle theme"
          title={isDark ? 'Light theme' : 'Dark theme'}
        >
          {isDark ? <SunIcon className="h-4 w-4" /> : <MoonIcon className="h-4 w-4" />}
        </AppButton>

        <AppButton
          variant="outline"
          size="sm"
          onClick={() => openDialog({ kind: 'import', asNewOnly: !activeTemplate })}
          aria-label="Import resume"
        >
          <UploadSimpleIcon />
          Import
        </AppButton>

        <AppButton
          size="sm"
          onClick={() =>
            activeTemplate
              ? openDialog({ kind: 'export', version: null })
              : showToast('Nothing to export yet')
          }
          aria-label="Open export dialog"
          {...tourTargetProps('export')}
        >
          <DownloadSimpleIcon className="h-4 w-4" />
          Export
        </AppButton>
      </div>
    </header>
  );
}
