import { useState } from 'react';
import {
  AppButton,
  AppInput,
  AppSwitch,
  AppToggleGroup,
  AppToggleGroupItem,
  Text,
} from '@/components/ui-kit';
import { AGENT_PANE_WIDTH, SIDEBAR_WIDTH, useUiStore } from '@/stores/uiStore';
import { attempt } from '@/stores/toastStore';
import { appService } from '@/lib/services/appService';
import type { InterfaceDensity, ThemeChoice } from '@/lib/appearance';
import { clampPaneWidth, type PaneWidthLimits } from '@/lib/paneResize';
import { SettingRow } from '../SettingRow';

export function AppearanceSection() {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const interfaceDensity = useUiStore((s) => s.interfaceDensity);
  const setInterfaceDensity = useUiStore((s) => s.setInterfaceDensity);
  const shouldShowPreview = useUiStore((s) => s.shouldShowPreview);
  const setShouldShowPreview = useUiStore((s) => s.setShouldShowPreview);
  const sidebarWidthPx = useUiStore((s) => s.sidebarWidthPx);
  const setSidebarWidthPx = useUiStore((s) => s.setSidebarWidthPx);
  const agentPaneWidthPx = useUiStore((s) => s.agentPaneWidthPx);
  const setAgentPaneWidthPx = useUiStore((s) => s.setAgentPaneWidthPx);

  return (
    <>
      <SettingRow
        label="Theme"
        description="System follows your operating system, and changes when it does."
      >
        <AppToggleGroup
          type="single"
          value={theme}
          // A single-choice group reports '' when the pressed item is pressed again.
          onValueChange={(value) => value && setTheme(value as ThemeChoice)}
          aria-label="Theme"
        >
          <AppToggleGroupItem value="dark">Dark</AppToggleGroupItem>
          <AppToggleGroupItem value="light">Light</AppToggleGroupItem>
          <AppToggleGroupItem value="system">System</AppToggleGroupItem>
        </AppToggleGroup>
      </SettingRow>
      {window.mosaic.platform === 'linux' && <SystemTitleBarRow />}
      <SettingRow
        label="Interface density"
        description="Tightens the content sidebar, lists and dialogs. The resume page never changes."
      >
        <AppToggleGroup
          type="single"
          value={interfaceDensity}
          onValueChange={(value) => value && setInterfaceDensity(value as InterfaceDensity)}
          aria-label="Interface density"
        >
          <AppToggleGroupItem value="comfortable">Comfortable</AppToggleGroupItem>
          <AppToggleGroupItem value="compact">Compact</AppToggleGroupItem>
        </AppToggleGroup>
      </SettingRow>
      <SettingRow
        label="Show live preview"
        description="Turn off to edit content full-width on a small screen."
      >
        <AppSwitch
          checked={shouldShowPreview}
          onCheckedChange={setShouldShowPreview}
          aria-label="Show live preview"
        />
      </SettingRow>
      <SettingRow
        label="Sidebar width"
        description={`The content and templates pane, in pixels (${SIDEBAR_WIDTH.minPx} to ${SIDEBAR_WIDTH.maxPx}). Dragging its edge sets this too. On a small window it narrows to leave the preview room.`}
      >
        <PaneWidthField
          label="Sidebar width"
          widthPx={sidebarWidthPx}
          limits={SIDEBAR_WIDTH}
          onChange={setSidebarWidthPx}
        />
      </SettingRow>
      <SettingRow
        label="Assistant width"
        description={`The assistant pane, in pixels (${AGENT_PANE_WIDTH.minPx} to ${AGENT_PANE_WIDTH.maxPx}), while AI is on.`}
      >
        <PaneWidthField
          label="Assistant width"
          widthPx={agentPaneWidthPx}
          limits={AGENT_PANE_WIDTH}
          onChange={setAgentPaneWidthPx}
        />
      </SettingRow>
    </>
  );
}

/**
 * The Linux-only switch between the desktop's own title bar and Mosaic's. The open window
 * keeps the title bar it opened with, so after a change the row offers a restart. The switch
 * keeps its new value either way, and the next launch uses it.
 */
function SystemTitleBarRow() {
  const shouldUseSystemTitleBar = useUiStore((s) => s.shouldUseSystemTitleBar);
  const setShouldUseSystemTitleBar = useUiStore((s) => s.setShouldUseSystemTitleBar);
  const isUsingSystemTitleBar = window.mosaic.windowFrame === 'system-title-bar';
  const needsRestart = shouldUseSystemTitleBar !== isUsingSystemTitleBar;
  return (
    <SettingRow
      label="Use the system title bar"
      description={
        <>
          Show your desktop’s own title bar and window buttons instead of Mosaic’s.
          {needsRestart && (
            <span className="mt-2.25 flex items-center gap-2.5 text-ink-soft">
              Restart Mosaic to switch title bars.
              <AppButton
                variant="outline"
                size="xs"
                onClick={() => void attempt(appService.relaunch(), 'Could not restart Mosaic')}
              >
                Restart now
              </AppButton>
            </span>
          )}
        </>
      }
    >
      <AppSwitch
        checked={shouldUseSystemTitleBar}
        onCheckedChange={setShouldUseSystemTitleBar}
        aria-label="Use the system title bar"
      />
    </SettingRow>
  );
}

/**
 * A field for a pane's width in pixels. It is applied when the field is left or Enter is pressed,
 * clamped to the pane's limits, and the field then shows the width actually used.
 */
function PaneWidthField({
  label,
  widthPx,
  limits,
  onChange,
}: {
  label: string;
  widthPx: number;
  limits: PaneWidthLimits;
  onChange: (px: number) => void;
}) {
  // This holds the text being typed. It is null while the field shows the stored width.
  const [draft, setDraft] = useState<string | null>(null);

  const apply = () => {
    if (draft === null) return;
    const typed = Number(draft);
    onChange(draft.trim() === '' ? widthPx : clampPaneWidth(typed, limits));
    setDraft(null);
  };

  return (
    <div className="flex items-center gap-1.5">
      <AppInput
        type="number"
        inputMode="numeric"
        min={limits.minPx}
        max={limits.maxPx}
        step={10}
        value={draft ?? String(widthPx)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={apply}
        onKeyDown={(event) => {
          if (event.key === 'Enter') apply();
          if (event.key === 'Escape') setDraft(null);
        }}
        aria-label={label}
        className="w-20 text-right font-mono"
      />
      <Text variant="secondary" className="text-ink-faint">
        px
      </Text>
      <AppButton
        variant="ghost"
        size="sm"
        disabled={widthPx === limits.defaultPx && draft === null}
        onClick={() => {
          setDraft(null);
          onChange(limits.defaultPx);
        }}
      >
        Reset
      </AppButton>
    </div>
  );
}
