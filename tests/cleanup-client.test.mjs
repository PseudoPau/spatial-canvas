import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanupExtension, acceptsWorkspace } from '../.test-build/src/cleanupClient.js';
import { planCleanup } from '../.test-build/src/cleanup.js';
import { mutateWorkspace } from '../.test-build/src/workspace.js';
import { emptyWorkspace } from '../.test-build/src/types.js';

const options = { scope: 'workspace', target: 'all', status: 'closed', preserveResearch: true, preserveStarred: false, closeTabs: false };
const receipt = { revision: 8, pageIds: ['removed'], groupIds: [], sessionIds: [] };
const result = { ok: true, removedCount: 1, removedGroupCount: 0, removedSessionCount: 0, cleanupReceipt: receipt };
const ready = { ok: true, cleanupProtocol: 2 };

test('old background success without cleanup support is rejected before mutation', async () => {
  const calls = [];
  const response = await cleanupExtension(options, async (request) => { calls.push(request.type); return { ok: true, workspace: emptyWorkspace('granted') }; }, () => assert.fail('must not install'));
  assert.equal(response.ok, false); assert.match(response.error, /版本不一致/);
  assert.deepEqual(calls, ['workspace:get']);
});
test('missing acknowledgement does not report zero removals as success', async () => {
  const responses = [ready, { ok: true }];
  const response = await cleanupExtension(options, async () => responses.shift(), () => {});
  assert.equal(response.ok, false); assert.match(response.error, /有效的清理结果/);
});
test('lost storage notification still updates canvas from committed readback', async () => {
  const actual = { ...emptyWorkspace('granted'), revision: 8 }; let installed;
  const responses = [ready, result, { ok: true, workspace: actual }];
  const response = await cleanupExtension(options, async () => responses.shift(), (w) => { installed = w; });
  assert.equal(response.ok, true); assert.equal(installed, actual);
});
test('unchanged storage and stale revisions cannot pass cleanup verification', async () => {
  for (const actual of [{ ...emptyWorkspace('granted'), revision: 7 }, { ...emptyWorkspace('granted'), revision: 9, pages: { removed: {} } }]) {
    const responses = [ready, result, { ok: true, workspace: actual }]; let installed;
    const response = await cleanupExtension(options, async () => responses.shift(), (w) => { installed = w; });
    assert.equal(response.ok, false); assert.equal(installed, actual);
  }
});
test('a zero-removal result remains in the dialog with an explanation', async () => {
  const responses = [ready, { ...result, removedCount: 0, cleanupReceipt: { ...receipt, pageIds: [] } }, { ok: true, workspace: { ...emptyWorkspace('granted'), revision: 8 } }];
  const response = await cleanupExtension(options, async () => responses.shift(), () => {});
  assert.equal(response.ok, false); assert.match(response.error, /没有移除任何内容/);
});
test('delayed storage events cannot restore the older canvas', () => {
  const current = { ...emptyWorkspace('granted'), revision: 8 };
  assert.equal(acceptsWorkspace(current, { ...emptyWorkspace('granted'), revision: 7 }), false);
  assert.equal(acceptsWorkspace(current, { ...emptyWorkspace('granted'), revision: 9 }), true);
});
test('unknown runtime requests explicitly fail', () => {
  assert.equal(mutateWorkspace(emptyWorkspace('granted'), { type: 'workspace:future-cleanup' }).ok, false);
});
test('stale plan is preserved in the request and refreshed without reporting success', async () => {
  const previous = { ...emptyWorkspace('granted'), revision: 6 }, current = { ...emptyWorkspace('granted'), revision: 7 };
  const plan = planCleanup(previous, options), requests = []; let installed;
  const responses = [{ ...ready, workspace: current }, { ok: false, errorCode: 'stale_plan', error: '数据已变化' }, { ok: true, workspace: current }];
  const response = await cleanupExtension(options, async (request) => { requests.push(request); return responses.shift(); }, (w) => { installed = w; }, plan);
  assert.equal(response.ok, false); assert.equal(requests[1].plan, plan); assert.equal(installed, current);
});
