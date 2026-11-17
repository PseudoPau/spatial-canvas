import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyWorkspace } from '../.test-build/src/types.js';
import { initialPosition, mutateWorkspace } from '../.test-build/src/workspace.js';
import { cardSize, overlaps, resolvePositions, topicLayout } from '../.test-build/src/layout.js';
import { researchTracks } from '../.test-build/src/research.js';
import { ensureDrills } from '../.test-build/src/drills.js';
import { isResearchPage } from '../.test-build/src/lifecycle.js';

const page = (id, extra = {}) => ({ id, kind: 'page', title: id, url: `https://example.com/${id}`, position: { x: 0, y: 0 }, manuallyPositioned: false, saved: false, status: 'closed', note: '', tags: [], createdAt: 1, updatedAt: 1, ...extra });
const space = (...pages) => { const w = emptyWorkspace(); w.pages = Object.fromEntries(pages.map((p) => [p.id, p])); ensureDrills(w); return w; };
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
