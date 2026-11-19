import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { emptyWorkspace } from '../.test-build/src/types.js';
import { migrateWorkspace, isStarred, isResearchPage } from '../.test-build/src/lifecycle.js';
import { mutateWorkspace } from '../.test-build/src/workspace.js';
import { planCleanup, applyCleanup } from '../.test-build/src/cleanup.js';
import CleanupDialog from '../.test-build/src/CleanupDialog.js';
import { largeClosedWorkspace } from '../.test-build/tests/fixtures/large-closed.js';

const page = (id, patch = {}) => ({ id, kind: 'page', title: id, url: `https://example.com/${id}`, saved: false, status: 'closed',
  position: { x: 0, y: 0 }, manuallyPositioned: false, note: '', tags: [], createdAt: 1, updatedAt: 1, ...patch });
const space = (...pages) => ({ ...emptyWorkspace('granted'), pages: Object.fromEntries(pages.map((item) => [item.id, item])) });
const safe = { scope: 'workspace', target: 'all', status: 'closed', preserveResearch: true, preserveStarred: false, closeTabs: false };
const all = { ...safe, status: 'all', preserveResearch: false };

test('v3 automatic save flags become legacy retention, not manual stars or research', () => {
  const old = space(page('legacy', { saved: true }), page('note', { saved: true, note: 'Evidence' })); old.version = 3;
  const migrated = migrateWorkspace(old);
  assert.equal(migrated.pages.legacy.saveSource, 'legacy');
  assert.equal(isStarred(migrated.pages.legacy), false);
  assert.equal(isResearchPage(migrated, migrated.pages.legacy), false);
  assert.equal(isResearchPage(migrated, migrated.pages.note), true);
  assert.equal(migrated.pages.legacy.saved, true); // no destructive guess about historic intent
  assert.deepEqual(planCleanup(migrated, safe).ids, ['legacy']);
  mutateWorkspace(migrated, { type: 'pages:save', ids: ['legacy'], saved: true });
  assert.equal(isStarred(migrated.pages.legacy), true);
  assert.deepEqual(planCleanup(migrated, { ...safe, preserveStarred: true }).ids, []);
});
test('cleanup preview explains every protection reason', () => {
  const w = space(page('note', { note: 'evidence' }), page('tag', { tags: ['method'] }), page('plain'));
  mutateWorkspace(w, { type: 'group:create', memberIds: ['tag'] });
  const plan = planCleanup(w, safe);
  assert.deepEqual(plan.ids, ['plain']);
  assert.deepEqual(Object.fromEntries(plan.protectedItems.map((item) => [item.id, item.reasons])), { note: ['Has a note'], tag: ['Has tags', 'In a group'] });
});
test('migration is idempotent and v4 explicit stars keep their provenance', () => {
  const w = space(page('a', { saved: true, saveSource: 'manual' }));
  const once = migrateWorkspace(w), twice = migrateWorkspace(structuredClone(once));
  assert.deepEqual(once, twice); assert.equal(isStarred(twice.pages.a), true);
});
test('legacy flags in deleted session snapshots stay legacy after undo and restore', () => {
  const old = space(page('a', { saved: true }));
  mutateWorkspace(old, { type: 'session:save', title: 'Old session' });
  const id = Object.keys(old.sessions)[0];
  mutateWorkspace(old, { type: 'session:delete', id });
  old.pages = {}; old.version = 3;
  const migrated = migrateWorkspace(old);
  mutateWorkspace(migrated, { type: 'workspace:undo' });
  mutateWorkspace(migrated, { type: 'session:restore', id });
  assert.equal(Object.values(migrated.pages)[0].saveSource, 'legacy');
  assert.equal(Object.values(migrated.pages).some(isStarred), false);
});
test('session merge restores explicit stars without promoting legacy retention', () => {
  const w = space(page('a', { saved: true, saveSource: 'manual' }), page('b', { saved: true, saveSource: 'legacy' }));
  mutateWorkspace(w, { type: 'session:save', title: 'Stars' });
  const id = Object.keys(w.sessions)[0];
  for (const item of Object.values(w.pages)) { item.saved = false; delete item.saveSource; }
  mutateWorkspace(w, { type: 'session:restore', id });
  assert.equal(isStarred(w.pages.a), true); assert.equal(isStarred(w.pages.b), false);
});
test('undo does not star restored cards and unrelated edits do not sweep them', () => {
  const w = space(page('a'), page('b', { status: 'open' }));
  applyCleanup(w, safe); mutateWorkspace(w, { type: 'workspace:undo' });
  assert.equal(w.pages.a.saved, false);
  mutateWorkspace(w, { type: 'pages:move', positions: { b: { x: 90, y: 80 } } });
  mutateWorkspace(w, { type: 'entity:update', kind: 'page', id: 'b', patch: { note: 'New note' } });
  assert.ok(w.pages.a); assert.equal(isStarred(w.pages.a), false);
});
test('restoring a session preserves original stars without promoting every page', () => {
  const w = space(page('a'), page('b', { saved: true, saveSource: 'manual' }));
  mutateWorkspace(w, { type: 'session:save', title: 'Snapshot' }); const id = Object.keys(w.sessions)[0];
  applyCleanup(w, all); mutateWorkspace(w, { type: 'session:restore', id });
  assert.equal(Object.values(w.pages).filter(isStarred).length, 1);
  assert.equal(Object.values(w.pages).find((item) => item.url.endsWith('/a')).saved, false);
});
test('safe cleanup retains all research signals and ignores legacy save flags', () => {
  const w = largeClosedWorkspace();
  const plan = planCleanup(w, safe);
  assert.equal(plan.ids.length, 2195); assert.equal(plan.protectedResearchCount, 5); assert.equal(plan.openCount, 0);
  assert.equal(Object.values(w.pages).filter(isStarred).length, 0);
});
test('all-closed cleanup can include research records and stars while keeping live pages', () => {
  const w = largeClosedWorkspace(); const result = applyCleanup(w, { ...safe, preserveResearch: false });
  assert.equal(result.removedCount, 2200); assert.equal(Object.keys(w.pages).length, 12);
  assert.equal(Object.keys(w.groups).length, 0); assert.equal(Object.keys(w.relations).length, 0);
  mutateWorkspace(w, { type: 'workspace:undo' });
  assert.equal(Object.keys(w.pages).length, 2212); assert.equal(w.pages.fixture_10.note, '需要保留的研究笔记');
});
test('selection and view cleanup never affect records outside their scope', () => {
  for (const scope of ['selection', 'view']) {
    const w = space(page('a'), page('b'), page('c'));
    const result = applyCleanup(w, { ...all, scope, ids: ['a', 'b', 'a', 'missing'], excludeIds: ['b'] });
    assert.equal(result.removedCount, 1); assert.deepEqual(Object.keys(w.pages), ['b', 'c']);
  }
});
test('empty scoped selection never falls back to clearing the workspace', () => {
  const w = space(page('a'));
  assert.equal(applyCleanup(w, { ...all, scope: 'selection' }).removedCount, 0);
  assert.equal(w.undo.length, 0); assert.ok(w.pages.a);
});
test('domain and inactivity filters preserve recent and unrelated records', () => {
  const now = Date.now();
  const w = space(page('old', { url: 'https://sub.example.com/a' }), page('recent', { lastActiveAt: now }), page('other', { url: 'https://notexample.com/a' }));
  assert.deepEqual(planCleanup(w, { ...safe, domain: 'example.com', olderThanDays: 30 }, now).ids, ['old']);
  assert.deepEqual(planCleanup(w, { ...safe, domain: 'https://example.com', olderThanDays: 30 }, now).ids, ['old']);
});
test('duplicate cleanup keeps the most valuable copy and preserves distinct queries and fragments', () => {
  const w = space(page('note', { url: 'https://example.com/a', note: 'Evidence' }), page('star', { url: 'https://example.com/a', saved: true }),
    page('plain', { url: 'https://example.com/a' }), page('query', { url: 'https://example.com/a?q=1' }), page('fragment', { url: 'https://example.com/a#chapter' }));
  assert.deepEqual(planCleanup(w, { ...all, target: 'duplicates' }).ids.sort(), ['plain', 'star']);
  assert.deepEqual(planCleanup(w, { ...all, target: 'duplicates', preserveStarred: true }).ids, ['plain']);
});
test('duplicate cleanup leaves one page even when every duplicate is selected', () => {
  const w = space(...Array.from({ length: 4 }, (_, i) => page(`p${i}`, { url: 'https://example.com/shared', updatedAt: i })));
  applyCleanup(w, { ...all, target: 'duplicates' }); assert.deepEqual(Object.keys(w.pages), ['p3']);
});
test('invalid URL cleanup protects annotated incomplete captures when requested', () => {
  const w = space(page('blank', { url: '' }), page('internal', { url: 'edge://newtab/' }), page('note', { url: '', note: 'Keep' }), page('valid'));
  assert.deepEqual(planCleanup(w, { ...safe, target: 'invalid' }).ids.sort(), ['blank', 'internal']);
  assert.equal(applyCleanup(w, { ...all, target: 'invalid' }).removedCount, 3); assert.ok(w.pages.valid);
});
test('full canvas cleanup optionally includes snapshots and restores all content in one undo', () => {
  const w = largeClosedWorkspace();
  w.groups.empty = { id: 'empty', kind: 'group', title: 'Empty frame', memberIds: [], note: 'Plan', tags: [], position: { x: 0, y: 0 }, width: 300, height: 200, createdAt: 1, updatedAt: 1 };
  mutateWorkspace(w, { type: 'session:save', title: 'Snapshot' });
  const originalSessions = structuredClone(w.sessions);
  const result = applyCleanup(w, { ...all, clearSessions: true });
  assert.equal(result.removedCount, 2212); assert.equal(result.removedGroupCount, 2); assert.equal(result.removedSessionCount, 1);
  assert.deepEqual(w.pages, {}); assert.deepEqual(w.groups, {}); assert.deepEqual(w.relations, {}); assert.deepEqual(w.sessions, {}); assert.equal(w.undo.length, 1);
  mutateWorkspace(w, { type: 'workspace:undo' });
  assert.equal(Object.keys(w.pages).length, 2212); assert.equal(w.groups.empty.note, 'Plan'); assert.deepEqual(w.sessions, originalSessions);
});
test('clearing an empty canvas can clean empty frames and snapshots', () => {
  const w = space(page('a')); mutateWorkspace(w, { type: 'session:save', title: 'A' }); w.pages = {};
  w.groups.empty = { id: 'empty', memberIds: [], note: 'Plan' };
  const result = applyCleanup(w, { ...all, clearSessions: true });
  assert.equal(result.removedCount, 0); assert.equal(result.removedGroupCount, 1); assert.equal(result.removedSessionCount, 1);
  mutateWorkspace(w, { type: 'workspace:undo' }); assert.ok(w.groups.empty); assert.equal(Object.keys(w.sessions).length, 1);
});
test('partial browser failures do not erase snapshots or unrelated records', () => {
  const w = space(page('a', { status: 'open' }), page('b', { status: 'open' }));
  mutateWorkspace(w, { type: 'session:save', title: 'Snapshot' });
  const result = applyCleanup(w, { ...all, clearSessions: true }, ['a']);
  assert.equal(result.removedCount, 1); assert.equal(result.removedSessionCount, 0); assert.ok(w.pages.b); assert.equal(Object.keys(w.sessions).length, 1);
});
test('cleanup dialog renders a concrete count and all cleanup modes for thousands of records', () => {
  const html = renderToStaticMarkup(createElement(CleanupDialog, { workspace: largeClosedWorkspace(), viewIds: [], selectionIds: [], initialPreset: 'safe', onClose() {}, onRun() {}, onExport() {} }));
  for (const label of ['清理闲置记录', '删除全部已关闭内容', '清理选中项', '清理当前视图', '清理重复网址', '清理无效网址', '清空画布', '保护研究内容']) assert.ok(html.includes(label));
  assert.ok(html.includes('保护研究内容')); assert.ok(html.includes('同时关闭对应标签页'));
});
