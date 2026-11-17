import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAppearance, defaultAppearance, readAppearance, applyAppearance, resolveTheme } from '../.test-build/src/appearance.js';

test('invalid or outdated appearance preferences recover without breaking the workspace', () => {
  assert.deepEqual(parseAppearance(null), defaultAppearance);
  assert.deepEqual(parseAppearance({ theme: 'purple', fontScale: Infinity, minimap: 'yes', density: 'tiny' }), defaultAppearance);
  assert.equal(parseAppearance({ theme: 'dark', unknownSetting: 123 }).theme, 'dark');
});
test('system mode follows the system while explicit themes remain fixed', () => {
  assert.equal(resolveTheme('system', true), 'dark'); assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('light', true), 'light'); assert.equal(resolveTheme('dark', false), 'dark');
});
test('corrupt or unavailable storage falls back to usable appearance defaults', () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => '{bad json' } });
  assert.deepEqual(readAppearance(), defaultAppearance);
  globalThis.localStorage.getItem = () => { throw new Error('Storage blocked'); };
  assert.deepEqual(readAppearance(), defaultAppearance);
  delete globalThis.localStorage;
});
test('persisted appearance is restored and applied without modifying canvas coordinates', () => {
  const stored = { ...defaultAppearance, theme: 'dark', fontScale: 150, background: 'lines', density: 'compact', accent: 'blue' };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => JSON.stringify(stored) } });
  const properties = {};
  globalThis.document = { documentElement: { dataset: {}, style: { setProperty: (key, value) => { properties[key] = value; } } } };
  applyAppearance(readAppearance(), false);
  assert.equal(document.documentElement.dataset.theme, 'dark');
  assert.equal(document.documentElement.dataset.density, 'compact');
  assert.equal(document.documentElement.dataset.accent, 'blue');
  assert.deepEqual(properties, { '--font-scale': '1.5' });
  assert.equal(document.documentElement.style.colorScheme, 'dark');
  delete globalThis.document; delete globalThis.localStorage;
});
