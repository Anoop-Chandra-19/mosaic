import { useEffect, useState } from 'react';
import { UploadSimpleIcon, InfoIcon, WarningIcon, DownloadSimpleIcon } from '@phosphor-icons/react';
import {
  AppButton,
  AppTooltip,
  AppSelect,
  AppSelectContent,
  AppSelectItem,
  AppSelectTrigger,
  AppSelectValue,
  Note,
  Text,
} from '@/components/ui-kit';
import { backUpNow, chooseBackup, fileFailure } from '@/features/backup/backupFiles';
import { formatRelativeTime } from '@shared/time/formatTime';
import { formatCount } from '@/lib/formatCount';
import { runTaskWithCleanup } from '@/lib/runTaskWithCleanup';
import { filesService } from '@/lib/services/filesService';
import { useOverlayStore } from '@/stores/overlayStore';
import { explainFailure, showToast } from '@/stores/toastStore';
import { saveDraftOrStop, useResumeStore } from '@/stores/resumeStore';
import type { BackupFrequency, BackupStatus } from '@shared/types/backup';
import { SettingRow } from '../SettingRow';

const FREQUENCY_OPTIONS: { value: BackupFrequency; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
];

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Export and Import open their own dialogs, so Settings closes first. */
export function ImportExportSection({ onCloseSettings }: { onCloseSettings: () => void }) {
  const hasOpenTemplate = useResumeStore((s) => s.templateId !== null);
  const openDialog = useOverlayStore((s) => s.openDialog);
  const [backup, setBackup] = useState<BackupStatus | null>(null);
  const [backingUp, setBackingUp] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    void filesService.backupStatus().then((status) => {
      if (isCurrent) setBackup(status);
    });
    return () => {
      isCurrent = false;
    };
  }, []);

  const backUp = async () => {
    setBackingUp(true);
    await runTaskWithCleanup({
      run: async () => {
        const saved = await backUpNow();
        if (!saved) return;
        if (saved === 'empty') {
          showToast('Nothing to back up yet');
          return;
        }
        setBackup(saved.status);
        showToast(`Backed up to ${saved.fileName}`);
      },
      onFailure: (error) => showToast(explainFailure(error, 'Could not write the backup'), 'error'),
      onSettled: () => setBackingUp(false),
    });
  };

  // Main may ask for a folder first. If a backup is due, main writes it straight away.
  const changeSchedule = async (change: () => Promise<BackupStatus>) => {
    try {
      await saveDraftOrStop();
      setBackup(await change());
    } catch (error) {
      showToast(explainFailure(error, 'Could not change the backup schedule'), 'error');
    }
  };

  const chooseRestore = async () => {
    try {
      const backup = await chooseBackup();
      if (!backup) return;
      onCloseSettings();
      openDialog({ kind: 'restoreBackup', backup });
    } catch (error) {
      showToast(fileFailure(error, 'Could not open the file'), 'error');
    }
  };

  const isScheduled = backup !== null && backup.frequency !== 'off';
  const last = backup?.last ?? null;
  // A failure stays shown until a later backup succeeds.
  const failure = backup?.failure && (!last || backup.failure.at > last.at) ? backup.failure : null;

  return (
    <>
      <SettingRow
        label="Export this resume"
        description="PDF for applications; Markdown or plain text for anything else; JSON for other tools."
      >
        <AppButton
          variant="outline"
          size="sm"
          onClick={() => {
            onCloseSettings();
            if (hasOpenTemplate) openDialog({ kind: 'export', version: null });
            else showToast('Nothing to export yet');
          }}
        >
          <UploadSimpleIcon />
          Export…
        </AppButton>
      </SettingRow>

      <SettingRow
        label="Import a resume"
        description="Read a Markdown or text resume into the content model, or restore a Mosaic backup."
      >
        <AppButton
          variant="outline"
          size="sm"
          onClick={() => {
            onCloseSettings();
            openDialog({ kind: 'import', asNewOnly: !hasOpenTemplate });
          }}
        >
          <DownloadSimpleIcon />
          Import…
        </AppButton>
      </SettingRow>

      <SettingRow
        label="Full backup"
        description="Every template and its version history in one JSON file. Restoring it rebuilds this app exactly."
      >
        <AppButton variant="outline" size="sm" onClick={() => void chooseRestore()}>
          Restore…
        </AppButton>
        <AppButton size="sm" disabled={backingUp} onClick={() => void backUp()}>
          Back up now
        </AppButton>
      </SettingRow>

      <SettingRow
        label="Scheduled backup"
        description="Writes a dated JSON file to the folder below."
      >
        <AppSelect
          value={backup?.frequency ?? 'off'}
          disabled={!backup}
          onValueChange={(value) =>
            void changeSchedule(() => filesService.setBackupFrequency(value as BackupFrequency))
          }
        >
          <AppSelectTrigger className="w-28" aria-label="Scheduled backup">
            <AppSelectValue />
          </AppSelectTrigger>
          <AppSelectContent>
            {FREQUENCY_OPTIONS.map((option) => (
              <AppSelectItem key={option.value} value={option.value}>
                {option.label}
              </AppSelectItem>
            ))}
          </AppSelectContent>
        </AppSelect>
      </SettingRow>

      {isScheduled && (
        <SettingRow
          label="Backup folder"
          description="A synced folder works. Backups are plain files, separate from the app’s own data."
        >
          {backup.folder && (
            <AppTooltip content={backup.folder}>
              {/* The path is cut off from the left, so the folder's own name stays in view.
                  `<bdi>` isolates the path, because otherwise the right-to-left direction would
                  move its leading "/" or "~" to the end. */}
              <Text variant="meta" className="max-w-55 truncate text-ink-soft [direction:rtl]">
                <bdi>{backup.folder}</bdi>
              </Text>
            </AppTooltip>
          )}
          <AppButton
            variant="outline"
            size="sm"
            onClick={() => void changeSchedule(() => filesService.chooseBackupFolder())}
          >
            Change…
          </AppButton>
        </SettingRow>
      )}

      {failure ? (
        <Note icon={WarningIcon} tone="error" className="mt-4">
          The scheduled backup {formatRelativeTime(failure.at)} couldn’t be written.{' '}
          {failure.message}
        </Note>
      ) : (
        last && (
          <Note icon={InfoIcon} className="mt-4 tabular-nums">
            Last backup:{' '}
            <b className="font-strong text-foreground">{formatRelativeTime(last.at)}</b> ·{' '}
            {formatCount(last.templates, 'template')}, {formatCount(last.versions, 'version')} ·{' '}
            {formatSize(last.bytes)}
          </Note>
        )
      )}
    </>
  );
}
