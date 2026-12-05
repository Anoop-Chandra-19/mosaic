import { describe, expect, it } from 'vitest';
import { chooseWindowFrame } from '../windowFrame';

describe('chooseWindowFrame', () => {
  it('keeps the system buttons on Windows and macOS, whatever the setting', () => {
    expect(chooseWindowFrame('win32', false)).toBe('system-buttons');
    expect(chooseWindowFrame('darwin', true)).toBe('system-buttons');
  });

  it('draws the buttons on Linux unless the system title bar is asked for', () => {
    expect(chooseWindowFrame('linux', false)).toBe('app-buttons');
    expect(chooseWindowFrame('linux', true)).toBe('system-title-bar');
  });

  it('leaves the frame to the system on other platforms', () => {
    expect(chooseWindowFrame('freebsd', false)).toBe('system-title-bar');
  });
});
