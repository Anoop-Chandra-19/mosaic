import { describe, expect, it, vi } from 'vitest';

// In the app the store saves through the window's settings storage. This test replaces it
// with storage that keeps nothing.
vi.mock('@/lib/services/settingsStorage', () => ({
  settingsStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}));

const { DEFAULT_INTERFACE, nextPreviewZoomStep, pickHistoryTips, PREVIEW_ZOOM_STEPS, useUiStore } =
  await import('../uiStore');

describe('history tips', () => {
  it('keeps only known tips and counts that make sense from what was stored', () => {
    expect(
      pickHistoryTips({ isOn: false, seen: { named: 'got', auto: 2, fold: -1, rev: 'x', old: 1 } })
    ).toEqual({ isOn: false, seen: { named: 'got', auto: 2 } });
    expect(pickHistoryTips('nonsense')).toEqual({ isOn: true, seen: {} });
  });

  it('counts showings up to seen, and a reset brings every tip back', () => {
    const ui = useUiStore.getState();
    for (let shown = 0; shown < 5; shown += 1) useUiStore.getState().countHistoryTipShown('auto');
    expect(useUiStore.getState().historyTips.seen.auto).toBe(3);
    ui.markHistoryTipsSeen(['named']);
    useUiStore.getState().resetInterface();
    expect(useUiStore.getState().historyTips.seen.named).toBe('got');
    useUiStore.getState().resetHistoryTips();
    expect(useUiStore.getState().historyTips.seen).toEqual({});
  });
});

describe('resetting the interface', () => {
  it('puts the chrome back and keeps the preferences', () => {
    const ui = useUiStore.getState();
    ui.setTheme('light');
    ui.setSidebarWidthPx(500);
    ui.toggleSidebarCollapsed();
    ui.setPaperSize('letter');
    ui.setOpenOnLaunch('start');
    ui.setUndoHistorySteps(500);
    ui.markTourSeen();
    ui.setShouldUseSystemTitleBar(true);
    ui.setShouldAlwaysShowWindowButtons(true);

    useUiStore.getState().resetInterface();

    const after = useUiStore.getState();
    expect(after.theme).toBe(DEFAULT_INTERFACE.theme);
    expect(after.sidebarWidthPx).toBe(DEFAULT_INTERFACE.sidebarWidthPx);
    expect(after.sidebarCollapsed).toBe(false);
    expect(after).toMatchObject({
      paperSize: 'letter',
      openOnLaunch: 'start',
      undoHistorySteps: 500,
      hasSeenTour: true,
      // Main reads these when it opens the window, so Reset interface must not change them. A
      // change only applies after a restart.
      shouldUseSystemTitleBar: true,
      shouldAlwaysShowWindowButtons: true,
    });
  });
});

describe('preview zoom steps', () => {
  const first = PREVIEW_ZOOM_STEPS[0];
  const last = PREVIEW_ZOOM_STEPS[PREVIEW_ZOOM_STEPS.length - 1];

  it('steps to the next one past where the wheel left the zoom', () => {
    expect(nextPreviewZoomStep(1, 1)).toBe(1.15);
    expect(nextPreviewZoomStep(1, -1)).toBe(0.9);
    // From a zoom between two steps, it moves to the next step in either direction.
    expect(nextPreviewZoomStep(1.07, 1)).toBe(1.15);
    expect(nextPreviewZoomStep(1.07, -1)).toBe(1);
  });

  it('stops at each end', () => {
    expect(nextPreviewZoomStep(last, 1)).toBeUndefined();
    expect(nextPreviewZoomStep(first, -1)).toBeUndefined();
    // From a zoom below the smallest step, stepping up lands on the smallest step.
    expect(nextPreviewZoomStep(0.5, 1)).toBe(first);
  });
});
