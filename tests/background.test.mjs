import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyWorkspace, STORAGE_KEY } from '../.test-build/src/types.js';
import { cleanupExtension } from '../.test-build/src/cleanupClient.js';
import { planCleanup } from '../.test-build/src/cleanup.js';
import { researchTracks } from '../.test-build/src/research.js';
import { recordNavigation } from '../.test-build/src/navigation.js';

const event = () => { const callbacks = []; return { addListener(fn) { callbacks.push(fn); }, emit(...args) { for (const callback of callbacks) callback(...args); }, callbacks }; };
let moduleId = 0;
async function setup(initialTabs = [], initialWorkspace = emptyWorkspace('granted'), navigation = false) {
  const tabs = new Map(initialTabs.map((tab) => [tab.id, { windowId: 1, active: false, title: tab.url, ...tab }]));
  // Existing behavior tests start after real navigation, not by backfilling an untracked startup.
  if (initialWorkspace.recording.consent === 'granted' && !Object.keys(initialWorkspace.pages).length && !Object.keys(initialWorkspace.tabTrails).length && !Object.keys(initialWorkspace.excludedTabs).length) {
    for (const tab of tabs.values()) recordNavigation(initialWorkspace, tab, { url: tab.url ?? '', transitionType: 'typed' });
  }
  let data = { [STORAGE_KEY]: structuredClone(initialWorkspace) };
  let nextTab = 1000;
  const failureIds = new Set();
  const chrome = {
    runtime: { id: 'test', getURL: (path) => `chrome-extension://test/${path}`, onInstalled: event(), onStartup: event(), onMessage: event() },
    action: { onClicked: event() }, windows: { update: async () => ({}) },
    storage: { local: { get: async () => structuredClone(data), set: async (values) => { data = { ...data, ...structuredClone(values) }; } } },
    tabs: {
      onCreated: event(), onUpdated: event(), onActivated: event(), onRemoved: event(), onReplaced: event(),
      query: async () => structuredClone([...tabs.values()]),
      get: async (id) => { if (!tabs.has(id)) throw new Error('No tab'); return structuredClone(tabs.get(id)); },
      update: async (id, patch) => { if (!tabs.has(id)) throw new Error('No tab'); Object.assign(tabs.get(id), patch); return tabs.get(id); },
      remove: async (id) => { if (failureIds.has(id)) throw new Error('Close failed'); tabs.delete(id); chrome.tabs.onRemoved.emit(id, {}); },
      create: async ({ url, active }) => { const tab = { id: nextTab++, url, active, windowId: 1, title: url }; tabs.set(tab.id, tab); chrome.tabs.onCreated.emit(tab); return structuredClone(tab); },
    },
  };
  if (navigation) chrome.webNavigation = { onCommitted: event(), onHistoryStateUpdated: event() };
  globalThis.chrome = chrome;
  await import(`../.test-build/src/background.js?run=${moduleId++}`);
  const request = (value) => new Promise((resolve) => chrome.runtime.onMessage.callbacks[0](value, { id: 'test' }, resolve));
  const state = async () => (await request({ type: 'workspace:get' })).workspace;
  await state();
  return { chrome, tabs, request, state, failureIds };
}

test('browser close parks both temporary and saved pages', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }, { id: 2, url: 'https://b.test/' }]);
  const initial = await h.state(); const a = Object.values(initial.pages).find((page) => page.tabId === 1); const b = Object.values(initial.pages).find((page) => page.tabId === 2);
  await h.request({ type: 'pages:save', ids: [b.id], saved: true });
  await h.chrome.tabs.remove(1); await h.chrome.tabs.remove(2);
  const w = await h.state(); assert.equal(w.pages[a.id].status, 'closed'); assert.equal(w.pages[b.id].status, 'closed');
});
test('reopen binds original node before creation event and repeated opens do not duplicate', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }]); const id = Object.keys((await h.state()).pages)[0];
  await h.request({ type: 'pages:save', ids: [id], saved: true }); await h.request({ type: 'pages:close', ids: [id] });
  await Promise.all([h.request({ type: 'page:reopen', id }), h.request({ type: 'page:reopen', id })]);
  const w = await h.state(); assert.equal(Object.keys(w.pages).length, 1); assert.equal(w.pages[id].status, 'open'); assert.equal(h.tabs.size, 1);
});
test('saved source survives same-tab navigation with notes and lineage intact', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }]); const id = Object.keys((await h.state()).pages)[0];
  await h.request({ type: 'entity:update', kind: 'page', id, patch: { note: 'Evidence A' } });
  h.tabs.get(1).url = 'https://b.test/'; h.chrome.tabs.onUpdated.emit(1);
  const w = await h.state(); assert.equal(w.pages[id].url, 'https://a.test/'); assert.equal(w.pages[id].note, 'Evidence A'); assert.equal(w.pages[id].status, 'closed');
  const next = Object.values(w.pages).find((page) => page.tabId === 1); assert.equal(next.openerNodeId, id); assert.equal(next.url, 'https://b.test/');
});
test('internal URLs, empty tabs and private browsing do not pollute the canvas', async () => {
  const h = await setup([{ id: 1, url: 'edge://newtab/' }, { id: 2, url: '' }, { id: 3, url: 'https://private.test/', incognito: true }]);
  assert.equal(Object.keys((await h.state()).pages).length, 0);
});
test('navigation to browser UI parks the previous page', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }]); h.tabs.get(1).url = 'edge://settings/'; h.chrome.tabs.onUpdated.emit(1);
  assert.equal(Object.values((await h.state()).pages)[0].status, 'closed');
});
test('late activation and update events do not resurrect deleted nodes', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }]); const id = Object.keys((await h.state()).pages)[0];
  await h.request({ type: 'pages:delete', ids: [id] }); h.chrome.tabs.onUpdated.emit(1); h.chrome.tabs.onActivated.emit({ tabId: 1 });
  assert.equal(Object.keys((await h.state()).pages).length, 0);
  assert.equal(h.tabs.size, 1);
});
test('single page and topic deletion preserve browser tabs and undo restores records', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }, { id: 2, url: 'https://b.test/' }]);
  let w = await h.state(); const first = Object.values(w.pages).find((page) => page.tabId === 1);
  await h.request({ type: 'page:delete', id: first.id });
  assert.equal(h.tabs.size, 2); assert.equal((await h.state()).pages[first.id], undefined);
  await h.request({ type: 'workspace:undo' });
  w = await h.state(); assert.equal(w.pages[first.id].status, 'open');
  await h.request({ type: 'drill:topic', id: first.drillId, title: '删除测试' });
  w = await h.state(); const key = researchTracks(w).find((track) => track.id === first.drillId).topicKey;
  const result = await h.request({ type: 'topic:delete', key, expectedRevision: w.revision });
  assert.equal(result.ok, true); assert.equal(h.tabs.size, 2);
  h.chrome.tabs.onActivated.emit({ tabId: 1 });
  assert.equal((await h.state()).pages[first.id], undefined);
  await h.request({ type: 'workspace:undo' });
  w = await h.state(); assert.ok(w.pages[first.id]); assert.equal(w.pages[first.id].status, 'open');
});
test('close failure keeps affected cards open and parks the rest of the batch', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }, { id: 2, url: 'https://b.test/' }]); h.failureIds.add(1);
  const ids = Object.keys((await h.state()).pages); const response = await h.request({ type: 'pages:close', ids });
  assert.equal(response.ok, false); const w = await h.state(); assert.equal(Object.keys(w.pages).length, 2); assert.equal(Object.values(w.pages).filter((page) => page.status === 'open')[0].tabId, 1);
});
test('browser restart remaps session tab IDs by URL without duplicate cards', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }, { id: 2, url: 'https://b.test/' }]); const original = await h.state();
  const a = Object.values(original.pages).find((page) => page.tabId === 1); await h.request({ type: 'pages:save', ids: [a.id], saved: true });
  h.tabs.clear(); h.tabs.set(201, { id: 201, url: 'https://a.test/', windowId: 5 }); h.tabs.set(202, { id: 202, url: 'https://b.test/', windowId: 5 });
  h.chrome.runtime.onStartup.emit(); const w = await h.state(); assert.equal(Object.keys(w.pages).length, 2); assert.equal(w.pages[a.id].tabId, 201);
});
test('tab replacement transfers binding and closure uses the replacement ID', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }]); const id = Object.keys((await h.state()).pages)[0];
  h.tabs.delete(1); h.tabs.set(2, { id: 2, url: 'https://a.test/', windowId: 1 }); h.chrome.tabs.onReplaced.emit(2, 1);
  assert.equal((await h.state()).pages[id].tabId, 2); await h.chrome.tabs.remove(2); assert.equal((await h.state()).pages[id].status, 'closed');
});
test('separate live tabs with equal URLs retain separate identities', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }, { id: 2, url: 'https://a.test/' }]); assert.equal(Object.keys((await h.state()).pages).length, 2);
});

test('closed cleanup runs through the background writer without closing any live tabs', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }, { id: 2, url: 'https://b.test/' }, { id: 3, url: 'https://c.test/' }]);
  const initial = Object.values((await h.state()).pages);
  const a = initial.find((page) => page.tabId === 1);
  const b = initial.find((page) => page.tabId === 2);
  await h.request({ type: 'pages:save', ids: [a.id], saved: true });
  await h.request({ type: 'entity:update', kind: 'page', id: b.id, patch: { note: 'Evidence' } });
  await h.chrome.tabs.remove(1); await h.chrome.tabs.remove(2);
  const result = await h.request({ type: 'workspace:cleanup-closed' });
  assert.equal(result.removedCount, 1);
  const w = await h.state();
  assert.equal(w.pages[a.id], undefined); assert.equal(w.pages[b.id].note, 'Evidence');
  assert.equal(h.tabs.size, 1); assert.ok(h.tabs.has(3));
  await h.request({ type: 'workspace:undo' }); assert.ok((await h.state()).pages[a.id]);
});

const cleanupAll = { scope: 'workspace', target: 'all', status: 'all', preserveResearch: false, preserveStarred: false, closeTabs: false };
test('cleanup refuses a stale preview before closing tabs or deleting records', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }]);
  const initial = await h.state(), id = Object.keys(initial.pages)[0];
  const options = { ...cleanupAll, closeTabs: true }, plan = planCleanup(initial, options);
  await h.request({ type: 'entity:update', kind: 'page', id, patch: { note: 'New evidence' } });
  const result = await h.request({ type: 'workspace:cleanup', options, plan });
  assert.equal(result.ok, false); assert.equal(result.errorCode, 'stale_plan');
  assert.equal(h.tabs.size, 1); assert.equal((await h.state()).pages[id].note, 'New evidence');
});
test('pause records no new URLs and resumed navigation begins without an invented source', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }], emptyWorkspace('granted'), true);
  const first = Object.values((await h.state()).pages)[0];
  assert.equal((await h.request({ type: 'recording:update', patch: { paused: true } })).ok, true);
  h.tabs.get(1).url = 'https://private.test/secret';
  h.chrome.webNavigation.onCommitted.emit({ tabId: 1, frameId: 0, url: 'https://private.test/secret', transitionType: 'link' });
  assert.equal(Object.keys((await h.state()).pages).length, 1);
  await h.request({ type: 'recording:update', patch: { paused: false } });
  h.chrome.tabs.onActivated.emit({ tabId: 1 });
  assert.equal(Object.keys((await h.state()).pages).length, 1);
  h.tabs.get(1).url = 'https://b.test/';
  h.chrome.webNavigation.onCommitted.emit({ tabId: 1, frameId: 0, url: 'https://b.test/', transitionType: 'link' });
  const w = await h.state(), next = Object.values(w.pages).find((page) => page.url === 'https://b.test/');
  assert.equal(next.openerNodeId, undefined); assert.notEqual(next.drillId, first.drillId);
  assert.equal(w.pages[first.id].status, 'closed');
  assert.equal(JSON.stringify(w).includes('private.test'), false);
});

test('pending recording consent does not capture existing tabs until the user opts in', async () => {
  const initial = emptyWorkspace('granted'); initial.recording = { paused: false, excludedDomains: [], consent: 'pending' };
  const h = await setup([{ id: 1, url: 'https://before-consent.test/' }], initial, true);
  assert.equal(Object.keys((await h.state()).pages).length, 0);
  const granted = await h.request({ type: 'recording:update', patch: { consent: 'granted', paused: false } });
  assert.equal(granted.ok, true);
  h.tabs.get(1).url = 'https://after-consent.test/';
  h.chrome.webNavigation.onCommitted.emit({ frameId: 0, tabId: 1, url: 'https://after-consent.test/', documentId: 'consent-doc', transitionType: 'typed', transitionQualifiers: ['from_address_bar'] });
  const pages = Object.values((await h.state()).pages);
  assert.equal(pages.length, 1); assert.equal(pages[0].url, 'https://after-consent.test/');
});

test('declining recording keeps capture blocked and stores no URL marker', async () => {
  const initial = emptyWorkspace('pending');
  const h = await setup([{ id: 1, url: 'https://private-before-consent.test/' }], initial, false);
  await h.request({ type: 'recording:update', patch: { consent: 'declined' } });
  let state = await h.state();
  assert.equal(state.recording.consent, 'declined'); assert.equal(state.recording.paused, true);
  const blocked = await h.request({ type: 'recording:update', patch: { paused: false } });
  assert.equal(blocked.ok, false);
  h.tabs.get(1).url = 'https://still-private.test/'; h.chrome.tabs.onUpdated.emit(1);
  state = await h.state(); assert.equal(Object.keys(state.pages).length, 0);
  assert.equal(Object.values(state.tabTrails).every((trail) => !trail.interruptedUrlHash), true);
});

test('granting recording does not backfill tabs that were open before consent after restart', async () => {
  const h = await setup([{ id: 1, url: 'https://opened-before-consent.test/' }], emptyWorkspace('pending'));
  await h.request({ type: 'recording:update', patch: { consent: 'granted', paused: false } });
  h.chrome.runtime.onStartup.emit();
  assert.equal(Object.keys((await h.state()).pages).length, 0);
  h.tabs.get(1).url = 'https://opened-after-consent.test/'; h.chrome.tabs.onUpdated.emit(1);
  assert.equal(Object.keys((await h.state()).pages).length, 1);
});

test('worker bootstrap before startup remaps consent barriers and ignores restored reloads', async () => {
  const before = await setup([{ id: 1, url: 'https://untouched.test/' }], emptyWorkspace('pending'), true);
  await before.request({ type: 'recording:update', patch: { consent: 'granted', paused: false } });
  const persisted = await before.state();
  const restored = await setup([{ id: 201, url: 'https://untouched.test/' }], persisted, true);
  assert.equal(Object.keys((await restored.state()).pages).length, 0);
  restored.chrome.webNavigation.onCommitted.emit({ frameId: 0, tabId: 201, url: 'https://untouched.test/', documentId: 'restored', transitionType: 'reload' });
  restored.chrome.runtime.onStartup.emit();
  assert.equal(Object.keys((await restored.state()).pages).length, 0);
  restored.tabs.get(201).url = 'https://untouched.test/next';
  restored.chrome.webNavigation.onCommitted.emit({ frameId: 0, tabId: 201, url: 'https://untouched.test/next', documentId: 'next', transitionType: 'link' });
  const pages = Object.values((await restored.state()).pages);
  assert.equal(pages.length, 1); assert.equal(pages[0].url, 'https://untouched.test/next'); assert.equal(pages[0].openerNodeId, undefined);
});

test('editing exclusions does not resume paused recording', async () => {
  const h = await setup([], emptyWorkspace('granted'));
  await h.request({ type: 'recording:update', patch: { paused: true } });
  await h.request({ type: 'recording:update', patch: { excludedDomains: ['example.test'] } });
  assert.equal((await h.state()).recording.paused, true);
});

test('a legacy recording object without consent stays blocked during startup and navigation', async () => {
  const legacy = emptyWorkspace('granted'); delete legacy.recording.consent;
  const h = await setup([{ id: 1, url: 'https://old-open.test/' }], legacy, true);
  h.chrome.runtime.onStartup.emit();
  h.chrome.webNavigation.onCommitted.emit({ frameId: 0, tabId: 1, url: 'https://new-private.test/', transitionType: 'typed' });
  const w = await h.state();
  assert.equal(w.recording.consent, 'pending'); assert.equal(w.recording.paused, true);
  assert.equal(Object.keys(w.pages).length, 0); assert.equal(JSON.stringify(w).includes('new-private.test'), false);
  assert.equal(Object.values(w.tabTrails).some((trail) => trail.interruptedUrlHash), false);
});
test('excluded domains include subdomains but do not match lookalike suffixes', async () => {
  const w = emptyWorkspace('granted'); w.recording = { paused: false, excludedDomains: ['private.test'], consent: 'granted' };
  const h = await setup([{ id: 1, url: 'https://sub.private.test/secret' }, { id: 2, url: 'https://notprivate.test/' }], w, true);
  assert.deepEqual(Object.values((await h.state()).pages).map((page) => page.url), ['https://notprivate.test/']);
  const before = await h.state();
  const invalid = await h.request({ type: 'recording:update', patch: { excludedDomains: ['example.com/path'] } });
  assert.equal(invalid.ok, false); assert.deepEqual((await h.state()).recording, before.recording);
  assert.equal((await h.request({ type: 'recording:update', patch: { excludedDomains: ['https://OTHER.test/', 'other.test'] } })).ok, true);
  assert.deepEqual((await h.state()).recording.excludedDomains, ['other.test']);
});
test('fallback capture also waits for fresh navigation after recording resumes', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }]);
  await h.request({ type: 'recording:update', patch: { paused: true } });
  h.tabs.get(1).url = 'https://during-pause.test/'; h.chrome.tabs.onUpdated.emit(1); await h.state();
  await h.request({ type: 'recording:update', patch: { paused: false } });
  h.chrome.tabs.onActivated.emit({ tabId: 1 });
  assert.equal(Object.keys((await h.state()).pages).length, 1);
  h.tabs.clear(); h.tabs.set(201, { id: 201, url: 'https://during-pause.test/', windowId: 1 });
  h.chrome.runtime.onStartup.emit();
  assert.equal(Object.keys((await h.state()).pages).length, 1);
  h.tabs.get(201).url = 'https://after-pause.test/'; h.chrome.tabs.onUpdated.emit(201);
  const w = await h.state(), next = Object.values(w.pages).find((page) => page.url === 'https://after-pause.test/');
  assert.ok(next); assert.equal(next.openerNodeId, undefined);
  assert.equal(JSON.stringify(w).includes('during-pause.test'), false);
});
test('extension cleanup completes through protocol check, persisted receipt and canvas refresh without storage events', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }, { id: 2, url: 'https://b.test/' }]);
  const before = await h.state(); let canvas = before;
  const result = await cleanupExtension(cleanupAll, h.request, (w) => { canvas = w; });
  assert.equal(result.ok, true); assert.equal(result.removedCount, 2);
  assert.equal(Object.keys(canvas.pages).length, 0); assert.ok(canvas.revision > before.revision);
  assert.deepEqual(canvas, await h.state()); assert.equal(h.tabs.size, 2);
  await h.request({ type: 'workspace:undo' }); assert.equal(Object.keys((await h.state()).pages).length, 2);
});
test('cleanup can hide open pages without closing them or immediately recapturing them', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }]); const id = Object.keys((await h.state()).pages)[0];
  const response = await h.request({ type: 'workspace:cleanup', options: cleanupAll });
  assert.equal(response.removedCount, 1); assert.equal(h.tabs.size, 1);
  h.chrome.tabs.onUpdated.emit(1); h.chrome.tabs.onActivated.emit({ tabId: 1 });
  assert.equal(Object.keys((await h.state()).pages).length, 0);
  await h.request({ type: 'workspace:undo' }); const w = await h.state();
  assert.equal(w.pages[id].status, 'open'); assert.equal(w.pages[id].tabId, 1); assert.equal(w.pages[id].saved, false); assert.deepEqual(w.excludedTabs, {});
});
test('hidden tabs become trackable on navigation and exclusions survive worker restart', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }]);
  await h.request({ type: 'workspace:cleanup', options: cleanupAll });
  const state = await h.state();
  const next = await setup([...h.tabs.values()], state);
  assert.equal(Object.keys((await next.state()).pages).length, 0);
  next.tabs.get(1).url = 'https://b.test/'; next.chrome.tabs.onUpdated.emit(1);
  assert.equal(Object.values((await next.state()).pages)[0].url, 'https://b.test/');
});
test('cleanup closes tabs when requested and retains records for failed closures', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }, { id: 2, url: 'https://b.test/' }]); h.failureIds.add(2);
  const result = await h.request({ type: 'workspace:cleanup', options: { ...cleanupAll, closeTabs: true } });
  assert.equal(result.removedCount, 1); assert.equal(result.failedCount, 1); assert.ok(h.tabs.has(2)); assert.equal(h.tabs.has(1), false);
  const w = await h.state(); assert.equal(Object.keys(w.pages).length, 1); assert.equal(Object.values(w.pages)[0].tabId, 2);
  await h.request({ type: 'workspace:undo' }); assert.equal(Object.keys((await h.state()).pages).length, 2);
});
test('cleanup honors notes added after the preview and rechecks the current state', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }]); const id = Object.keys((await h.state()).pages)[0];
  await h.request({ type: 'entity:update', kind: 'page', id, patch: { note: 'New evidence' } });
  const response = await h.request({ type: 'workspace:cleanup', options: { ...cleanupAll, preserveResearch: true, closeTabs: true } });
  assert.equal(response.removedCount, 0); assert.equal(h.tabs.size, 1); assert.ok((await h.state()).pages[id]);
});

test('committed navigation owns transitions even when tab updates arrive first', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }], emptyWorkspace('granted'), true);
  const a = Object.values((await h.state()).pages)[0];
  h.chrome.webNavigation.onCommitted.emit({ tabId: 1, frameId: 0, url: a.url, documentId: 'a', transitionType: 'typed', transitionQualifiers: [] }); await h.state();
  h.tabs.get(1).url = 'https://b.test/'; h.chrome.tabs.onUpdated.emit(1);
  assert.equal(Object.keys((await h.state()).pages).length, 1);
  h.chrome.webNavigation.onCommitted.emit({ tabId: 1, frameId: 0, url: 'https://b.test/', documentId: 'b', transitionType: 'link', transitionQualifiers: [] });
  let w = await h.state(); const b = Object.values(w.pages).find((page) => page.url === 'https://b.test/'); assert.equal(b.openerNodeId, a.id);
  h.chrome.webNavigation.onCommitted.emit({ tabId: 1, frameId: 2, url: 'https://iframe.test/', documentId: 'frame', transitionType: 'link' });
  assert.equal(Object.keys((await h.state()).pages).length, 2);
  h.tabs.get(1).url = 'https://c.test/'; h.chrome.webNavigation.onCommitted.emit({ tabId: 1, frameId: 0, url: 'https://c.test/', documentId: 'c', transitionType: 'typed', transitionQualifiers: ['from_address_bar'] });
  w = await h.state(); const c = Object.values(w.pages).find((page) => page.url === 'https://c.test/'); assert.notEqual(c.drillId, a.drillId); assert.equal(c.openerNodeId, undefined);
});

test('new-tab provisional URLs are not recorded before commit and opener identity survives parent navigation', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }], emptyWorkspace('granted'), true);
  const a = Object.values((await h.state()).pages)[0];
  h.tabs.set(2, { id: 2, openerTabId: 1, url: 'https://redirect.test/', status: 'loading' });
  h.chrome.tabs.onCreated.emit(h.tabs.get(2)); h.chrome.tabs.onUpdated.emit(2); await h.state();
  assert.equal(Object.keys((await h.state()).pages).length, 1);
  h.tabs.get(1).url = 'https://other.test/';
  h.chrome.webNavigation.onCommitted.emit({ tabId: 1, frameId: 0, url: 'https://other.test/', transitionType: 'typed', documentId: 'other' });
  h.tabs.get(2).url = 'https://destination.test/';
  h.chrome.webNavigation.onCommitted.emit({ tabId: 2, frameId: 0, url: 'https://destination.test/', transitionType: 'link', documentId: 'destination' });
  const w = await h.state(); const child = Object.values(w.pages).find((page) => page.tabId === 2);
  assert.equal(child.openerNodeId, a.id); assert.equal(child.drillId, a.drillId);
  assert.equal(Object.values(w.pages).some((page) => page.url === 'https://redirect.test/'), false);
});

test('deleting a drill keeps live tabs, prevents recapture, and undo rebinds them', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }]); const page = Object.values((await h.state()).pages)[0];
  await h.request({ type: 'drill:delete', id: page.drillId }); h.chrome.tabs.onActivated.emit({ tabId: 1 });
  assert.equal(Object.keys((await h.state()).pages).length, 0); assert.equal(h.tabs.size, 1);
  await h.request({ type: 'workspace:undo' }); const restored = await h.state(); assert.equal(restored.pages[page.id].status, 'open'); assert.ok(restored.drills[page.drillId]);
});

test('measured layout repair persists non-overlapping positions without changing research data', async () => {
  const h = await setup([{ id: 1, url: 'https://a.test/' }, { id: 2, url: 'https://b.test/' }]);
  const ids = Object.keys((await h.state()).pages);
  await h.request({ type: 'entity:update', kind: 'page', id: ids[0], patch: { note: 'Keep this evidence' } });
  await h.request({ type: 'pages:move', positions: Object.fromEntries(ids.map((id) => [id, { x: 0, y: 0 }])) });
  const result = await h.request({ type: 'workspace:resolve-layout', sizes: Object.fromEntries(ids.map((id) => [id, { width: 250, height: 500 }])) });
  assert.equal(result.ok, true);
  const w = await h.state(); assert.ok(Math.abs(w.pages[ids[0]].position.y - w.pages[ids[1]].position.y) >= 532);
  assert.equal(w.pages[ids[0]].note, 'Keep this evidence'); assert.equal(w.pages[ids[1]].saved, false); assert.equal(w.layoutVersion, 2);
});
