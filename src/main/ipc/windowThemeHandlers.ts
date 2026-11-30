import { WINDOW_THEMES, type WindowTheme } from '@shared/ipc/appChannels';

/** Returns the theme the renderer sent, or throws if it isn't `light` or `dark`. */
export function validateWindowTheme(theme: unknown): WindowTheme {
  if (WINDOW_THEMES.includes(theme as WindowTheme)) return theme as WindowTheme;
  throw new Error(
    `Expected a window theme of ${WINDOW_THEMES.join(' or ')}, received ${describeRefusedValue(theme)}`
  );
}

/** Names a refused value for the error, quoting at most 20 characters of a string. */
function describeRefusedValue(value: unknown): string {
  if (typeof value === 'string') return `"${value.slice(0, 20)}"`;
  return value === null ? 'null' : typeof value;
}
