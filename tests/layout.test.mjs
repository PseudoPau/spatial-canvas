import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyWorkspace } from '../.test-build/src/types.js';
import { initialPosition, mutateWorkspace } from '../.test-build/src/workspace.js';
import { cardSize, overlaps, resolvePositions, topicLayout, resolveHierarchy, layoutRegions } from '../.test-build/src/layout.js';
import { researchTracks } from '../.test-build/src/research.js';
import { ensureDrills } from '../.test-build/src/drills.js';
import { isResearchPage } from '../.test-build/src/lifecycle.js';
import { exportBackup, parseBackup } from '../.test-build/src/backup.js';

const page = (id, extra = {}) => ({ id, kind: 'page', title: id, url: `https://example.com/${id}`, position: { x: 0, y: 0 }, manuallyPositioned: false, saved: false, status: 'closed', note: '', tags: [], createdAt: 1, updatedAt: 1, ...extra });
const space = (...pages) => { const w = emptyWorkspace('granted'); w.pages = Object.fromEntries(pages.map((p) => [p.id, p])); ensureDrills(w); return w; };
function assertClear(w, positions, sizes = {}) {
  const boxes = Object.values(w.pages).map((p) => ({ id: p.id, ...positions[p.id], ...cardSize(p.id, sizes) }));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.equal(overlaps(boxes[i], boxes[j], 20), false, `${boxes[i].id} overlaps ${boxes[j].id}`);
}
test('new children and independent roots avoid existing descendants and hand placed cards', () => {
  const w = space(page('root'), page('obstacle', { position: { x: 350, y: 0 }, manuallyPositioned: true }));
  for (let i = 0; i < 12; i++) { const p = page(`child${i}`, { openerNodeId: 'root' }); p.position = initialPosition(w, 'root'); w.pages[p.id] = p; }
  const next = page('independent'); next.position = initialPosition(w); w.pages[next.id] = next;
  assertClear(w, Object.fromEntries(Object.values(w.pages).map((p) => [p.id, p.position])));
});
test('collision repair handles measured tall cards and is idempotent', () => {
  const w = space(page('a', { manuallyPositioned: true }), page('b'), page('c', { position: { x: 300, y: 200 } }));
  const sizes = { a: { width: 250, height: 510 }, b: { width: 310, height: 420 } };
  const positions = resolvePositions(Object.values(w.pages), sizes); assertClear(w, positions, sizes);
  assert.deepEqual(positions.a, { x: 0, y: 0 });
  assert.deepEqual(resolvePositions(Object.values(w.pages).map((p) => ({ ...p, position: positions[p.id] })), sizes), positions);
});
test('topic layout keeps branch identities and never turns automatic clusters into research groups', () => {
  const w = space(page('a', { tags: ['城市气候'] }), page('b', { openerNodeId: 'a' }), page('c', { openerNodeId: 'a' }), page('d', { openerNodeId: 'b' }), page('e', { tags: ['城市气候'] }), page('f'));
  const before = Object.fromEntries(Object.values(w.pages).map((p) => [p.id, { parent: p.openerNodeId, drill: p.drillId }]));
  mutateWorkspace(w, { type: 'workspace:organize', includeManual: true });
  assertClear(w, Object.fromEntries(Object.values(w.pages).map((p) => [p.id, p.position])));
  assert.deepEqual(Object.fromEntries(Object.values(w.pages).map((p) => [p.id, { parent: p.openerNodeId, drill: p.drillId }])), before);
  assert.equal(Object.keys(w.groups).length, 0); assert.equal(isResearchPage(w, w.pages.b), false);
  const tracks = researchTracks(w); assert.equal(tracks.find((t) => t.pages.some((p) => p.id === 'a')).topicKey, tracks.find((t) => t.pages.some((p) => p.id === 'e')).topicKey);
});
test('organize can include manual positions and undo restores layout without dropping newly captured nodes', () => {
  const w = space(page('a', { position: { x: 900, y: 700 }, manuallyPositioned: true }), page('b'));
  mutateWorkspace(w, { type: 'workspace:organize', includeManual: true });
  assert.equal(w.pages.a.manuallyPositioned, false);
  w.pages.new = page('new');
  mutateWorkspace(w, { type: 'workspace:undo-layout' });
  assert.deepEqual(w.pages.a.position, { x: 900, y: 700 }); assert.equal(w.pages.a.manuallyPositioned, true); assert.ok(w.pages.new);
});
test('view-scoped layout leaves parked nodes and their positions untouched', () => {
  const w = space(page('open', { status: 'open', position: { x: 20, y: 20 } }), page('parked', { status: 'closed', position: { x: 900, y: 700 } }));
  const before = structuredClone(w.pages.parked.position);
  mutateWorkspace(w, { type: 'workspace:resolve-layout', ids: ['open'] });
  assert.deepEqual(w.pages.parked.position, before);
});
test('thousands of old nodes and long cyclic paths produce finite collision-free positions', () => {
  const nodes = Array.from({ length: 2200 }, (_, i) => page(`p${i}`, { openerNodeId: i ? `p${i - 1}` : undefined }));
  const w = space(...nodes); w.pages.p0.openerNodeId = 'p2199';
  const positions = topicLayout(w); assertClear(w, positions);
  for (const p of Object.values(positions)) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
});
test('research suggestions cite observable gaps and require a conclusion before suggesting archive', () => {
  const w = space(page('a'), page('b', { openerNodeId: 'a' }), page('c', { openerNodeId: 'a' }));
  let track = researchTracks(w)[0]; assert.equal(track.branches, 1); assert.equal(track.sources, 1); assert.equal(track.canArchive, false);
  assert.ok(track.suggestions.some((s) => s.includes('第二个来源')));
  w.pages.b.note = 'Evidence'; w.drills[track.id].summary = 'Provisional conclusion';
  track = researchTracks(w)[0]; assert.equal(track.evidence, 1); assert.equal(track.canArchive, true);
  w.pages.c.status = 'open'; assert.equal(researchTracks(w)[0].canArchive, false);
});

test('out-of-range imported coordinates cannot stall spatial bucket iteration', () => {
  const w = space(page('a', { position: { x: 1e100, y: -1e100 } }), page('b', { position: { x: Infinity, y: NaN } }));
  const positions = resolvePositions(Object.values(w.pages)); assertClear(w, positions);
  assert.ok(Math.abs(positions.a.x) < 1e9);
});

function assertRegionsClear(w, positions, sizes = {}) {
  const regions = layoutRegions(w, positions, sizes);
  for (let i = 0; i < regions.length; i++) for (let j = i + 1; j < regions.length; j++) assert.equal(overlaps(regions[i], regions[j], 20), false, 'topic containers overlap');
  for (const region of regions) for (let i = 0; i < region.lanes.length; i++) for (let j = i + 1; j < region.lanes.length; j++) assert.equal(overlaps(region.lanes[i], region.lanes[j], 20), false, 'question lanes overlap');
  assertClear(w, positions, sizes);
}
test('container boundaries cannot overlap even when their individual cards do not collide', () => {
  const w = space(page('a', { position: { x: 0, y: 0 }, tags: ['one'] }), page('b', { position: { x: 1000, y: 0 }, openerNodeId: 'a' }), page('c', { position: { x: 400, y: 50 }, tags: ['two'] }));
  const positions = resolveHierarchy(w); assertRegionsClear(w, positions);
  const snapshot = structuredClone(w); for (const p of Object.values(snapshot.pages)) p.position = positions[p.id];
  assert.deepEqual(resolveHierarchy(snapshot), positions);
});
test('moving a topic shifts all members together and pushes the other container away', () => {
  const w = space(page('a', { tags: ['one'] }), page('b', { openerNodeId: 'a' }), page('c', { tags: ['two'] }));
  mutateWorkspace(w, { type: 'workspace:organize', includeManual: true });
  const first = researchTracks(w).find((t) => t.pages.some((p) => p.id === 'a'));
  const before = structuredClone(w.pages); const regions = layoutRegions(w, Object.fromEntries(Object.values(w.pages).map((p) => [p.id,p.position])));
  const from = regions.find((r) => r.key === first.topicKey), target = regions.find((r) => r.key !== first.topicKey);
  const delta = { x: target.x-from.x, y: target.y-from.y };
  mutateWorkspace(w, { type: 'topic:move', key: first.topicKey, delta });
  for (const id of ['a','b']) assert.deepEqual(w.pages[id].position, { x: before[id].position.x+delta.x, y: before[id].position.y+delta.y });
  for (const id of ['a','b']) assert.equal(w.pages[id].manuallyPositioned, true);
  assertRegionsClear(w, Object.fromEntries(Object.values(w.pages).map((p) => [p.id,p.position])));
  mutateWorkspace(w, { type: 'workspace:undo-layout' });
  for (const id of ['a','b','c']) assert.deepEqual(w.pages[id].position, before[id].position);
  for (const id of ['a','b']) assert.equal(w.pages[id].manuallyPositioned, false);
});
test('expanding measured cards also separates question lanes and outer containers', () => {
  const w = space(page('a',{tags:['shared']}),page('b',{tags:['shared']}),page('c'));
  mutateWorkspace(w, { type:'workspace:organize',includeManual:true });
  const sizes = Object.fromEntries(Object.keys(w.pages).map(id=>[id,{width:250,height:800}]));
  const positions = resolveHierarchy(w,sizes); assertRegionsClear(w,positions,sizes);
});
test('renaming and moving a question between topics preserve paths and cleanup eligibility', () => {
  const w = space(page('a'), page('b',{openerNodeId:'a'}), page('c'));
  const key = researchTracks(w).find(t=>t.pages.some(p=>p.id==='a')).topicKey;
  mutateWorkspace(w,{type:'topic:rename',key,title:'New topic'});
  mutateWorkspace(w,{type:'drill:topic',id:w.pages.c.drillId,title:'New topic'});
  assert.equal(new Set(researchTracks(w).map(t=>t.topicKey)).size,1);
  assert.equal(w.pages.b.openerNodeId,'a'); assert.equal(isResearchPage(w,w.pages.a),false);
  assertRegionsClear(w,Object.fromEntries(Object.values(w.pages).map(p=>[p.id,p.position])));
  const restored = parseBackup(JSON.parse(exportBackup(w)));
  assert.equal(restored.drills[w.pages.a.drillId].topic,'New topic');
});

test('organizing one topic preserves other non-colliding topics and leaves clear lanes', () => {
  const w = space(page('a',{tags:['one']}),page('b',{openerNodeId:'a',position:{x:1900,y:1000}}),page('c',{tags:['two'],position:{x:5000,y:0}}));
  mutateWorkspace(w,{type:'workspace:resolve-layout'});
  w.pages.c.position = {x:5000,y:0}; const other = {...w.pages.c.position};
  const key=researchTracks(w).find(t=>t.pages.some(p=>p.id==='a')).topicKey;
  mutateWorkspace(w,{type:'topic:organize',key});
  assert.deepEqual(w.pages.c.position,other);
  assertRegionsClear(w,Object.fromEntries(Object.values(w.pages).map(p=>[p.id,p.position])));
});
test('topic edits are explicit, visible, and reversible with layout undo', () => {
  const w = space(page('a', { tags: ['城市'] }), page('b'));
  const track = researchTracks(w).find((item) => item.pages.some((p) => p.id === 'a'));
  assert.equal(track.topicSource, 'tag');
  mutateWorkspace(w, { type: 'topic:rename', key: track.topicKey, title: '城市热环境' });
  assert.equal(researchTracks(w).find((item) => item.pages.some((p) => p.id === 'a')).topicSource, 'manual');
  assert.equal(w.topicUndo[track.id], null);
  const persisted = JSON.parse(JSON.stringify(w));
  mutateWorkspace(persisted, { type: 'workspace:undo-layout' });
  assert.equal(researchTracks(persisted).find((item) => item.pages.some((p) => p.id === 'a')).topicSource, 'tag');
});

test('shared page keywords create explainable automatic topic clusters', () => {
  const w = space(page('a', { title: '城市夜间温度变化' }), page('b', { title: '城市热环境与绿地' }));
  const tracks = researchTracks(w);
  assert.equal(new Set(tracks.map((track) => track.topicKey)).size, 1);
  assert.equal(tracks[0].topicSource, 'keyword');
  assert.equal(tracks[0].topic, '城市');
});
