import { describe, expect, it } from 'vitest';
import { validateWindowTheme } from '../windowThemeHandlers';

describe('validateWindowTheme', () => {
  it('accepts light and dark', () => {
    expect(validateWindowTheme('light')).toBe('light');
    expect(validateWindowTheme('dark')).toBe('dark');
  });

  it('refuses anything else, naming what it received', () => {
    expect(() => validateWindowTheme('system')).toThrow(
      'Expected a window theme of light or dark, received "system"'
    );
    expect(() => validateWindowTheme(undefined)).toThrow('received undefined');
    expect(() => validateWindowTheme(null)).toThrow('received null');
    expect(() => validateWindowTheme({ theme: 'dark' })).toThrow('received object');
  });
});
