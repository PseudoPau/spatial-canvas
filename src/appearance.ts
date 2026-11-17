export type Appearance = {
  theme: 'system' | 'light' | 'dark';
  fontScale: number;
  fontFamily: 'sans' | 'serif';
  density: 'comfortable' | 'compact';
  accent: 'sage' | 'blue' | 'amber';
  background: 'dots' | 'lines' | 'none';
  minimap: boolean;
  reduceMotion: boolean;
};
export const APPEARANCE_KEY = 'spatial-canvas-appearance-v1';
export const defaultAppearance: Appearance = {
  theme: 'system', fontScale: 100, fontFamily: 'sans', density: 'comfortable',
  accent: 'sage', background: 'dots', minimap: true, reduceMotion: false,
};
export function parseAppearance(raw: unknown): Appearance {
  const value = raw && typeof raw === 'object' ? raw as Partial<Appearance> : {};
  const choice = <T extends string>(item: unknown, values: readonly T[], fallback: T): T => values.includes(item as T) ? item as T : fallback;
  return {
    theme: choice(value.theme, ['system', 'light', 'dark'], defaultAppearance.theme),
    fontScale: [90, 100, 115, 130, 150].includes(value.fontScale!) ? value.fontScale! : defaultAppearance.fontScale,
    fontFamily: choice(value.fontFamily, ['sans', 'serif'], defaultAppearance.fontFamily),
    density: choice(value.density, ['comfortable', 'compact'], defaultAppearance.density),
    accent: choice(value.accent, ['sage', 'blue', 'amber'], defaultAppearance.accent),
    background: choice(value.background, ['dots', 'lines', 'none'], defaultAppearance.background),
    minimap: typeof value.minimap === 'boolean' ? value.minimap : defaultAppearance.minimap,
    reduceMotion: typeof value.reduceMotion === 'boolean' ? value.reduceMotion : defaultAppearance.reduceMotion,
  };
}
export const resolveTheme = (theme: Appearance['theme'], systemDark: boolean) => theme === 'system' ? systemDark ? 'dark' : 'light' : theme;
export function readAppearance(): Appearance {
  try { return parseAppearance(JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? 'null')); }
  catch { return { ...defaultAppearance }; }
}
export function applyAppearance(value: Appearance, systemDark = matchMedia('(prefers-color-scheme: dark)').matches): void {
  const root = document.documentElement;
  root.dataset.theme = resolveTheme(value.theme, systemDark);
  root.dataset.density = value.density;
  root.dataset.accent = value.accent;
  root.dataset.font = value.fontFamily;
  root.dataset.motion = value.reduceMotion ? 'reduced' : 'system';
  root.style.setProperty('--font-scale', String(value.fontScale / 100));
  root.style.colorScheme = root.dataset.theme;
}
