import { useEffect, useSyncExternalStore } from 'react';
import {
  applyDensityClass,
  applyThemeClass,
  isSystemDark,
  subscribeToSystemTheme,
} from '@/lib/appearance';
import { appService } from '@/lib/services/appService';
import { useUiStore } from '@/stores/uiStore';

export function useIsDarkTheme(): boolean {
  const theme = useUiStore((s) => s.theme);
  const systemDark = useSyncExternalStore(subscribeToSystemTheme, isSystemDark);
  return theme === 'system' ? systemDark : theme === 'dark';
}

/** Applies the theme to the page, and tells main so the window and its buttons match. */
export function useApplyTheme(): void {
  const isDark = useIsDarkTheme();
  useEffect(() => {
    applyThemeClass(isDark);
    void appService.setWindowTheme(isDark ? 'dark' : 'light');
  }, [isDark]);
}

export function useApplyDensity(): void {
  const density = useUiStore((s) => s.interfaceDensity);
  useEffect(() => applyDensityClass(density), [density]);
}
