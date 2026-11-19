import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyWorkspace } from '../.test-build/src/types.js';
import { closePages, removePages, undoRemoval, migrateWorkspace, retentionReasons } from '../.test-build/src/lifecycle.js';
import { mutateWorkspace } from '../.test-build/src/workspace.js';
import { researchTracks } from '../.test-build/src/research.js';
import { parseBackup, exportBackup } from '../.test-build/src/backup.js';

const page = (id, patch = {}) => ({ id, kind: 'page', title: id, url: `https://example.com/${id}`, position: { x: 0, y: 0 },
  manuallyPositioned: false, saved: false, status: 'open', tabId: 1, note: '', tags: [], createdAt: 1, updatedAt: 1, ...patch });
const space = (...pages) => ({ ...emptyWorkspace('granted'), pages: Object.fromEntries(pages.map((item) => [item.id, item])) });

test('legacy workspaces require recording consent before new capture', () => {
  const migrated = migrateWorkspace({ version: 6, pages: {}, drills: {}, topics: {}, tabTrails: {}, groups: {}, relations: {}, undo: [], sessions: {}, excludedTabs: {} });
  assert.equal(migrated.recording.consent, 'pending');
});

test('closing a temporary page parks the step; explicit removal remains undoable', () => {
  const w = space(page('a'));
  closePages(w, ['a']); assert.equal(w.pages.a.status, 'closed'); assert.equal(w.undo.length, 0);
  removePages(w, ['a']); assert.equal(w.undo.length, 1);
  undoRemoval(w); assert.equal(w.pages.a.status, 'closed'); assert.equal(w.pages.a.tabId, undefined); assert.equal(w.pages.a.saved, false);
});
test('closing preserves both annotated and unannotated navigation steps', () => {
  for (const patch of [{ saved: true }, { note: 'Evidence' }, { tags: ['read'] }]) {
    const w = space(page('a', patch)); closePages(w, ['a']); assert.equal(w.pages.a.status, 'closed');
  }
  const w = space(page('a', { manuallyPositioned: true })); closePages(w, ['a']); assert.equal(w.pages.a.status, 'closed');
});
test('group membership and manual links protect both endpoints', () => {
  const w = space(page('a'), page('b'));
  mutateWorkspace(w, { type: 'relation:create', sourceId: 'a', targetId: 'b' });
  closePages(w, ['a', 'b']); assert.equal(Object.keys(w.pages).length, 2);
  const v = space(page('a')); mutateWorkspace(v, { type: 'group:create', memberIds: ['a'] }); closePages(v, ['a']); assert.ok(v.pages.a);
});
test('batch removal cleans relationships and empty groups; undo reconstructs them', () => {
  const w = space(page('a'), page('b', { openerNodeId: 'a' }), page('c', { openerNodeId: 'a' }));
  mutateWorkspace(w, { type: 'group:create', memberIds: ['a', 'b'] });
  mutateWorkspace(w, { type: 'relation:create', sourceId: 'a', targetId: 'b' });
  removePages(w, ['a', 'b', 'a']);
  assert.equal(Object.keys(w.groups).length, 0); assert.equal(Object.keys(w.relations).length, 0); assert.equal(w.pages.c.openerNodeId, undefined);
  w.pages.c.note = 'New edit after removal';
  undoRemoval(w); assert.equal(w.pages.c.note, 'New edit after removal'); assert.equal(w.pages.c.openerNodeId, 'a');
  assert.equal(Object.values(w.groups)[0].memberIds.length, 2); assert.equal(Object.keys(w.relations).length, 1);
});
test('migration preserves legacy closed records while open unannotated tabs stay temporary', () => {
  const old = space(page('a', { saved: undefined }), page('b', { saved: undefined, status: 'closed' })); old.version = 2; delete old.undo; delete old.sessions;
  const w = migrateWorkspace(old); assert.equal(w.version, 6); assert.equal(w.pages.a.saved, false); assert.equal(w.pages.b.saved, true); assert.equal(w.pages.b.saveSource, 'legacy');
});
test('releasing the last star does not erase a parked navigation step', () => {
  const w = space(page('a', { saved: true, status: 'closed' }));
  mutateWorkspace(w, { type: 'pages:save', ids: ['a'], saved: false }); assert.equal(w.pages.a.status, 'closed'); assert.equal(w.pages.a.saved, false); assert.equal(w.undo.length, 0);
});
test('releasing explicit save does not erase notes', () => {
  const w = space(page('a', { saved: true, status: 'closed', note: 'Keep this' }));
  mutateWorkspace(w, { type: 'pages:save', ids: ['a'], saved: false }); assert.equal(w.pages.a.note, 'Keep this'); assert.deepEqual(retentionReasons(w, w.pages.a), ['Has a note']);
});
test('session snapshot remains independent of live edits; restore merges and deduplicates', () => {
  const w = space(page('a', { note: 'Original' }), page('b', { openerNodeId: 'a' }));
  mutateWorkspace(w, { type: 'group:create', memberIds: ['a', 'b'] });
  mutateWorkspace(w, { type: 'session:save', title: 'Research' });
  const id = Object.keys(w.sessions)[0]; w.pages.a.note = 'New';
  assert.equal(w.sessions[id].pages.a.note, 'Original');
  removePages(w, ['b']); mutateWorkspace(w, { type: 'session:restore', id });
  assert.equal(Object.keys(w.pages).length, 2); assert.equal(w.pages.a.note, 'New\n\nOriginal');
  const b = Object.values(w.pages).find((item) => item.url.endsWith('/b')); assert.equal(b.status, 'closed'); assert.equal(b.openerNodeId, 'a');
  mutateWorkspace(w, { type: 'session:restore', id }); assert.equal(Object.keys(w.pages).length, 2); assert.equal(w.pages.a.note, 'New\n\nOriginal');
});
test('selected session excludes unrelated pages and relationships', () => {
  const w = space(page('a'), page('b'));
  mutateWorkspace(w, { type: 'relation:create', sourceId: 'a', targetId: 'b' });
  mutateWorkspace(w, { type: 'session:save', title: 'A', ids: ['a'] });
  const saved = Object.values(w.sessions)[0]; assert.deepEqual(Object.keys(saved.pages), ['a']); assert.equal(Object.keys(saved.relations).length, 0);
});
test('deleting a session can be undone without changing canvas content', () => {
  const w = space(page('a')); mutateWorkspace(w, { type: 'session:save', title: 'A' }); const id = Object.keys(w.sessions)[0];
  mutateWorkspace(w, { type: 'session:delete', id }); assert.equal(Object.keys(w.sessions).length, 0);
  undoRemoval(w); assert.ok(w.sessions[id]); assert.equal(w.pages.a.status, 'open');
});
test('backup roundtrip preserves annotations and groups without live tab bindings', () => {
  const w = space(page('a', { note: '笔记', tags: ['证据'] })); mutateWorkspace(w, { type: 'group:create', memberIds: ['a'] });
  mutateWorkspace(w, { type: 'session:save', title: '研究' });
  const parsed = parseBackup(JSON.parse(exportBackup(w)));
  assert.equal(parsed.pages.a.note, '笔记'); assert.equal(parsed.pages.a.tabId, undefined); assert.equal(parsed.pages.a.status, 'closed');
  assert.equal(Object.keys(parsed.sessions).length, 1); assert.equal(Object.keys(parsed.groups).length, 1);
});
test('import rejects executable URLs, unsupported versions and prototype IDs', () => {
  assert.throws(() => parseBackup({ ...space(page('a')), version: 99 }));
  assert.throws(() => parseBackup(space(page('a', { url: 'javascript:alert(1)' }))));
  assert.throws(() => parseBackup(JSON.parse('{"version":3,"pages":{"__proto__":{}}}')));
});
test('import preserves existing records without automatically starring imported pages', () => {
  const w = space(page('a', { note: 'Local' })); const backup = space(page('b', { note: 'Imported' }));
  mutateWorkspace(w, { type: 'workspace:import', data: backup });
  assert.equal(w.pages.a.note, 'Local'); const imported = Object.values(w.pages).find((item) => item.note === 'Imported');
  assert.equal(imported.saved, false); assert.equal(imported.status, 'closed');
});
test('undo history is bounded and layout changes do not move manually placed pages', () => {
  const w = space(page('anchor', { manuallyPositioned: true, position: { x: 900, y: 100 } }));
  for (let i = 0; i < 25; i++) { w.pages[`p${i}`] = page(`p${i}`); removePages(w, [`p${i}`]); }
  assert.equal(w.undo.length, 20); mutateWorkspace(w, { type: 'workspace:organize' }); assert.deepEqual(w.pages.anchor.position, { x: 900, y: 100 });
});

test('deleting a topic removes every node in it and undo restores the whole topic', () => {
  const w = space(page('a'), page('b', { openerNodeId: 'a' }));
  mutateWorkspace(w, { type: 'workspace:resolve-layout' });
  const ids = Object.values(w.pages).map((item) => item.drillId);
  for (const id of ids) w.drills[id].topic = '城市研究';
  mutateWorkspace(w, { type: 'group:create', memberIds: ['a', 'b'] });
  mutateWorkspace(w, { type: 'relation:create', sourceId: 'a', targetId: 'b' });
  const topic = researchTracks(w).find((track) => track.topic === '城市研究');
  const result = mutateWorkspace(w, { type: 'topic:delete', key: topic.topicKey });
  assert.equal(result.removedCount, 2); assert.equal(Object.keys(w.pages).length, 0); assert.equal(Object.keys(w.drills).length, 0);
  assert.equal(Object.keys(w.groups).length, 0); assert.equal(Object.keys(w.relations).length, 0);
  mutateWorkspace(w, { type: 'workspace:undo' });
  assert.equal(Object.keys(w.pages).length, 2); assert.equal(Object.keys(w.drills).length, 1);
});

test('explicit closed cleanup protects each research signal and all open pages', () => {
  const w = space(
    page('plain', { status: 'closed' }),
    page('starred', { status: 'closed', saved: true }),
    page('note', { status: 'closed', note: 'Keep evidence' }),
    page('tag', { status: 'closed', tags: ['read'] }),
    page('grouped', { status: 'closed' }),
    page('source', { status: 'closed' }),
    page('target', { status: 'closed' }),
    page('open'),
  );
  w.groups.g = { id: 'g', memberIds: ['grouped'] };
  w.relations.r = { id: 'r', sourceId: 'source', targetId: 'target' };
  const result = mutateWorkspace(w, { type: 'workspace:cleanup-closed' });
  assert.equal(result.removedCount, 2);
  assert.deepEqual(Object.keys(w.pages).sort(), ['grouped', 'note', 'open', 'source', 'tag', 'target']);
  assert.equal(w.pages.open.status, 'open');
  assert.deepEqual(w.groups.g.memberIds, ['grouped']);
  assert.equal(w.relations.r.sourceId, 'source');
  assert.equal(w.undo.length, 1);
  mutateWorkspace(w, { type: 'workspace:undo' });
  assert.ok(w.pages.plain); assert.ok(w.pages.starred);
  assert.equal(w.pages.plain.saved, false);
});

test('closed cleanup treats whitespace, layout and automatic paths as non-research', () => {
  const w = space(page('parent'), page('closed', {
    status: 'closed', note: '  \n ', tags: [' ', ''], manuallyPositioned: true, openerNodeId: 'parent',
  }), page('child', { openerNodeId: 'closed' }));
  const result = mutateWorkspace(w, { type: 'workspace:cleanup-closed' });
  assert.equal(result.removedCount, 1);
  assert.equal(w.pages.closed, undefined); assert.ok(w.pages.parent); assert.ok(w.pages.child);
  assert.equal(w.pages.child.openerNodeId, undefined);
  mutateWorkspace(w, { type: 'workspace:undo' });
  assert.equal(w.pages.child.openerNodeId, 'closed'); assert.equal(w.pages.closed.openerNodeId, 'parent');
});

test('closed cleanup rechecks current records and respects filtered scope', () => {
  const w = space(page('a', { status: 'closed' }), page('b', { status: 'closed' }), page('edited', { status: 'closed' }), page('reopened', { status: 'closed' }));
  const requested = ['a', 'a', 'edited', 'reopened', 'missing'];
  w.pages.edited.note = 'Added since the view was rendered';
  w.pages.reopened.status = 'open';
  const result = mutateWorkspace(w, { type: 'workspace:cleanup-closed', ids: requested });
  assert.equal(result.removedCount, 1);
  assert.ok(w.pages.b); assert.ok(w.pages.edited); assert.ok(w.pages.reopened);
  const count = w.undo.length;
  assert.equal(mutateWorkspace(w, { type: 'workspace:cleanup-closed', ids: requested }).removedCount, 0);
  assert.equal(w.undo.length, count);
});

test('closed cleanup can remove empty legacy records without changing saved sessions', () => {
  const old = space(page('legacy', { status: 'closed', saved: undefined })); old.version = 2;
  const w = migrateWorkspace(old);
  mutateWorkspace(w, { type: 'session:save', title: 'Archive' });
  const session = structuredClone(w.sessions);
  assert.equal(w.pages.legacy.saved, true);
  assert.equal(mutateWorkspace(w, { type: 'workspace:cleanup-closed' }).removedCount, 1);
  assert.deepEqual(w.sessions, session);
});

test('v6 keeps new automatic topic suggestions unpersisted and migration freezes by topic key', () => {
  const fresh = space(page('fresh-a'), page('fresh-b'));
  assert.deepEqual(fresh.topics, {});
  const v5 = { ...structuredClone(fresh), version: 5, drills: {
    one: { id: 'one', question: '', topic: undefined, summary: '', archived: false, createdAt: 1, updatedAt: 1 },
    two: { id: 'two', question: '', topic: undefined, summary: '', archived: false, createdAt: 1, updatedAt: 1 },
  } };
  v5.pages['fresh-a'].drillId = 'one'; v5.pages['fresh-b'].drillId = 'two';
  const migrated = migrateWorkspace(v5);
  assert.equal(Object.keys(migrated.topics).length, 2);
  assert.deepEqual(Object.keys(migrateWorkspace(structuredClone(migrated)).topics), Object.keys(migrated.topics));
});

test('deleting a topic with an empty exploration is undoable', () => {
  const w = emptyWorkspace('granted');
  const created = mutateWorkspace(w, { type: 'drill:create', question: '没有网页的探索' });
  mutateWorkspace(w, { type: 'drill:topic', id: created.drillId, title: '待整理主题' });
  const topic = researchTracks(w).find((track) => track.id === created.drillId);
  assert.ok(topic);
  mutateWorkspace(w, { type: 'topic:delete', key: topic.topicKey });
  assert.equal(w.drills[created.drillId], undefined);
  mutateWorkspace(w, { type: 'workspace:undo' });
  assert.ok(w.drills[created.drillId]);
  assert.ok(Object.values(w.topics).some((item) => item.title === '待整理主题'));
});
