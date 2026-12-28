import { describe, expect, it } from 'vitest';
import type { SavedKey, SecretsStatus } from '@shared/types/secrets';
import { readKeyState } from '../readKeyState';

const CHECKED: SavedKey = { where: 'keychain', savedAt: 1, checkedAt: 1 };

const status = (saved?: SavedKey): SecretsStatus => ({
  keychain: 'available',
  saved: saved ? { openai: saved } : {},
});

describe('readKeyState', () => {
  it('tells a missing, unchecked, checked and session-only key apart', () => {
    expect(readKeyState('openai', status())).toBe('none');
    expect(readKeyState('openai', status({ ...CHECKED, checkedAt: null }))).toBe('unchecked');
    expect(readKeyState('openai', status(CHECKED))).toBe('saved');
    expect(readKeyState('openai', status({ ...CHECKED, where: 'session' }))).toBe(
      'savedForSession'
    );
  });

  it('says a key was refused in a run, even if its last check passed', () => {
    expect(readKeyState('openai', status({ ...CHECKED, refusedAt: 2 }))).toBe('refused');
  });

  it('returns null before the status loads, except for Ollama, which needs no key', () => {
    expect(readKeyState('openai', null)).toBeNull();
    expect(readKeyState('ollama', null)).toBe('local');
  });
});
