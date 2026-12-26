// Colour themes. The choice is per device (not shared with the party) and is
// applied as <html data-theme="..."> before the first render, so there's no flash.

export const THEMES = [
  { id: 'default', label: 'Default' },
  { id: 'nord', label: 'Nord' },
  { id: 'gruvbox', label: 'Gruvbox' },
  { id: 'tokyo-night', label: 'Tokyo Night' },
  { id: 'nyan', label: 'Nyan 🌈' },
] as const;

export type Theme = (typeof THEMES)[number]['id'];

const KEY = 'fh-companion-theme';

export function storedTheme(): Theme {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    // Storage unavailable (private mode): fall back to the default.
  }
  return THEMES.find((t) => t.id === saved)?.id ?? 'default';
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Not saved; it still applies for this visit.
  }
}
