import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyWorkspace } from '../.test-build/src/types.js';
import { recordNavigation, captureTab } from '../.test-build/src/navigation.js';
import { drillState, splitDrill, mergeDrills } from '../.test-build/src/drills.js';
import { closePages, migrateWorkspace, undoRemoval } from '../.test-build/src/lifecycle.js';
import { mutateWorkspace } from '../.test-build/src/workspace.js';
import { planCleanup, applyCleanup } from '../.test-build/src/cleanup.js';
import { exportBackup, parseBackup } from '../.test-build/src/backup.js';
let document = 0;
const go = (w, url, extra = {}, tab = {}) => recordNavigation(w, { id: 1, windowId: 1, url, title: url, ...tab }, { url, transitionType: 'link', documentId: `doc-${document++}`, ...extra });
const safe = { scope: 'workspace', target: 'all', status: 'closed', preserveResearch: true, preserveStarred: false, closeTabs: false };

test('same-tab navigation preserves every step under one drill and closure parks the entire trail', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a'), b = go(w, 'https://test/b'), c = go(w, 'https://test/c');
  assert.equal(Object.keys(w.pages).length, 3); assert.equal(Object.keys(w.drills).length, 1);
  assert.equal(b.openerNodeId, a.id); assert.equal(c.openerNodeId, b.id);
  assert.equal(a.status, 'closed'); assert.equal(c.status, 'open'); assert.equal(drillState(w, a.drillId), 'active');
  closePages(w, [c.id]); assert.equal(drillState(w, a.drillId), 'parked'); assert.equal(Object.keys(w.pages).length, 3);
});
test('address-bar navigation starts a new drill without fabricating a source edge', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a'), b = go(w, 'https://www.google.com/search?q=urban+heat', { transitionType: 'typed', transitionQualifiers: ['from_address_bar'] });
  assert.notEqual(a.drillId, b.drillId); assert.equal(b.openerNodeId, undefined);
  assert.equal(w.drills[b.drillId].question, 'urban heat'); assert.equal(drillState(w, a.drillId), 'parked');
});
test('a new tab inherits its opener drill while independent tabs get separate visits', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a');
  const b = go(w, 'https://test/b', {}, { id: 2, openerTabId: 1 });
  const c = go(w, 'https://test/b', { transitionType: 'typed' }, { id: 3 });
  assert.equal(b.drillId, a.drillId); assert.equal(b.openerNodeId, a.id); assert.notEqual(c.id, b.id); assert.notEqual(c.drillId, b.drillId);
  closePages(w, [b.id]); assert.equal(drillState(w, a.drillId), 'active');
});
test('back and forward reuse steps; branching after back preserves the abandoned forward branch', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a'), b = go(w, 'https://test/b'), c = go(w, 'https://test/c');
  const back = go(w, b.url, { transitionQualifiers: ['forward_back'], documentId: b.documentId });
  assert.equal(back.id, b.id);
  assert.equal(go(w, c.url, { transitionQualifiers: ['forward_back'], documentId: c.documentId }).id, c.id);
  go(w, b.url, { transitionQualifiers: ['forward_back'] });
  const f = go(w, 'https://test/f');
  assert.equal(f.openerNodeId, b.id); assert.equal(w.pages[c.id].openerNodeId, b.id); assert.ok(w.pages[a.id]); assert.equal(Object.keys(w.pages).length, 4);
});
test('reload and provisional tab capture do not create duplicate steps', () => {
  const w = emptyWorkspace('granted'); captureTab(w, { id: 1, url: 'https://test/a', title: 'A' });
  const original = Object.keys(w.pages)[0];
  assert.equal(go(w, 'https://test/a', { transitionType: 'typed' }).id, original);
  assert.equal(go(w, 'https://test/a', { transitionType: 'reload' }).id, original);
  assert.equal(Object.keys(w.pages).length, 1);
});
test('a fresh tab visiting a parked URL starts a separate drill; restart restoration can relink it', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a'); closePages(w, [a.id]);
  captureTab(w, { id: 2, url: a.url }, false, false);
  const b = Object.values(w.pages).find((page) => page.tabId === 2); assert.notEqual(b.id, a.id);
  closePages(w, [b.id]); captureTab(w, { id: 3, url: a.url }, false, true); assert.equal(Object.keys(w.pages).length, 2);
});
test('question-first exploration binds the next independent navigation exactly once', () => {
  const w = emptyWorkspace('granted'); const result = mutateWorkspace(w, { type: 'drill:create', question: 'Why?', summary: 'Initial evidence' });
  assert.equal(w.drills[result.drillId].summary, 'Initial evidence');
  const a = go(w, 'https://test/a', { transitionType: 'typed' }); assert.equal(a.drillId, result.drillId); assert.equal(w.pendingDrillId, undefined);
  const b = go(w, 'https://test/b', { transitionType: 'typed' }); assert.notEqual(b.drillId, a.drillId);
});
test('splitting and merging preserves branches and the original question', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a'), b = go(w, 'https://test/b'), c = go(w, 'https://test/c');
  splitDrill(w, b.id, 'A subquestion'); assert.notEqual(b.drillId, a.drillId); assert.equal(b.drillId, c.drillId); assert.equal(b.openerNodeId, a.id);
  mergeDrills(w, b.drillId, a.drillId); assert.equal(b.drillId, a.drillId); assert.match(w.drills[a.drillId].summary, /A subquestion/); assert.equal(Object.keys(w.drills).length, 1);
});
test('v4 migration groups existing paths and is repeatable without changing stars', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a'), b = go(w, 'https://test/b');
  w.version = 4; delete w.drills; delete w.tabTrails; delete a.drillId; delete b.drillId;
  const migrated = migrateWorkspace(w); assert.equal(migrated.version, 6); assert.equal(a.drillId, b.drillId);
  assert.deepEqual(migrateWorkspace(structuredClone(migrated)), migrated); assert.equal(a.saved, false);
});
test('cleanup keeps named question roots and undo restores unnamed drills and paths', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a'), b = go(w, 'https://test/b', { transitionType: 'typed' });
  w.drills[a.drillId].question = 'Keep this question'; closePages(w, [b.id]);
  applyCleanup(w, safe); assert.ok(w.drills[a.drillId]); assert.equal(w.drills[b.drillId], undefined);
  undoRemoval(w); assert.ok(w.drills[b.drillId]); assert.ok(w.pages[b.id]);
});
test('backup and repeated restore preserve equal URLs as separate steps and preserve questions', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a'); go(w, 'https://test/b'); go(w, 'https://test/a');
  w.drills[a.drillId].question = 'Why A again?';
  const portable = parseBackup(JSON.parse(exportBackup(w))); assert.equal(Object.keys(portable.pages).length, 3);
  const restored = emptyWorkspace('granted'); mutateWorkspace(restored, { type: 'workspace:import', data: portable }); mutateWorkspace(restored, { type: 'workspace:import', data: portable });
  assert.equal(Object.keys(restored.pages).length, 3); assert.equal(Object.values(restored.drills)[0].question, 'Why A again?'); assert.deepEqual(portable.tabTrails, {});
});
test('duplicate cleanup never removes meaningful revisits along navigation paths', () => {
  const w = emptyWorkspace('granted'); go(w, 'https://test/a'); go(w, 'https://test/b'); go(w, 'https://test/a');
  assert.deepEqual(planCleanup(w, { ...safe, target: 'duplicates', status: 'all' }).ids, []);
});

test('deleting a drill includes its question and notes, keeps other drills, and is undoable', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a'), b = go(w, 'https://test/b', { transitionType: 'typed' });
  w.drills[a.drillId].question = 'A question'; a.note = 'Evidence';
  mutateWorkspace(w, { type: 'drill:delete', id: a.drillId });
  assert.equal(w.pages[a.id], undefined); assert.equal(w.drills[a.drillId], undefined); assert.ok(w.pages[b.id]);
  undoRemoval(w); assert.equal(w.pages[a.id].note, 'Evidence'); assert.equal(w.drills[a.drillId].question, 'A question');
});
test('empty question-only drills can be deleted and restored', () => {
  const w = emptyWorkspace('granted'), created = mutateWorkspace(w, { type: 'drill:create', question: 'Why?' });
  mutateWorkspace(w, { type: 'drill:delete', id: created.drillId }); assert.equal(w.pendingDrillId, undefined); assert.equal(Object.keys(w.drills).length, 0);
  undoRemoval(w); assert.equal(w.drills[created.drillId].question, 'Why?');
});

test('archiving survives metadata updates and reactivates on a real navigation', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a');
  w.drills[a.drillId].archived = true;
  captureTab(w, { id: 1, url: a.url, title: 'Updated title' });
  assert.equal(drillState(w, a.drillId), 'archived');
  go(w, 'https://test/b'); assert.equal(drillState(w, a.drillId), 'active');
});

test('back to an uncaptured document never fabricates a link from the current page', () => {
  const w = emptyWorkspace('granted'), a = go(w, 'https://test/a');
  const older = go(w, 'https://test/before-capture', { transitionQualifiers: ['forward_back'] });
  assert.equal(older.openerNodeId, undefined); assert.notEqual(older.drillId, a.drillId);
});
