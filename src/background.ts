import { STORAGE_KEY, type PageNode, type RuntimeRequest, type RuntimeResponse, type Workspace } from './types';
import { closePages, migrateWorkspace } from './lifecycle';
import { initialPosition, mutateWorkspace } from './workspace';
import { isWebUrl } from './backup';
import { applyCleanup, planCleanup, validateCleanupPlan } from './cleanup';
import { captureTab, recordNavigation } from './navigation';
import { CLEANUP_PROTOCOL } from './cleanupClient';
import { researchTracks } from './research';
import { interruptRecording, recordingAllows, recordingUrlHash } from './recording';

const CANVAS_URL = chrome.runtime.getURL('index.html');
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(operation: () => Promise<T>): Promise<T> {
  const next = queue.then(operation, operation);
  queue = next.catch(() => undefined);
  return next;
}
async function loadWorkspace(): Promise<Workspace> {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return migrateWorkspace(stored[STORAGE_KEY]);
}
async function saveWorkspace(workspace: Workspace): Promise<void> {
  workspace.revision = (workspace.revision ?? 0) + 1;
  await chrome.storage.local.set({ [STORAGE_KEY]: workspace });
}
const findByTab = (workspace: Workspace, tabId: number) => Object.values(workspace.pages).find((page) => page.tabId === tabId);
const trackable = (tab: chrome.tabs.Tab) => tab.id !== undefined && !tab.incognito && isWebUrl(tab.url ?? tab.pendingUrl ?? '');
const sameDocument = (a: string, b: string) => a.split('#')[0] === b.split('#')[0];

function linkTab(workspace: Workspace, tab: chrome.tabs.Tab): void {
  captureTab(workspace, tab, !chrome.webNavigation);
}

async function refreshTab(tabId: number): Promise<void> {
  await serial(async () => {
    // Read inside the queue: event payloads may already be stale after a close.
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    if (!tab) return;
    const workspace = await loadWorkspace();
    if (chrome.webNavigation && !findByTab(workspace, tabId)) return;
    linkTab(workspace, tab);
    await saveWorkspace(workspace);
  });
}

async function reconcileTabs(resetBindings = false): Promise<void> {
  await serial(async () => {
    const workspace = await loadWorkspace();
    if (workspace.recording.consent !== 'granted') {
      // Do not inspect or bind existing tabs before the user explicitly opts in.
      await saveWorkspace(workspace);
      return;
    }
    const tabs = await chrome.tabs.query({});
    const interruptedHashes = new Set(Object.values(workspace.tabTrails).filter((trail) => trail.interrupted).map((trail) => trail.interruptedUrlHash).filter(Boolean));
    if (resetBindings) {
      // Preserve interruption barriers. Clearing them on startup would make a
      // tab that was already open before consent (or during a pause) look like
      // a fresh navigation and capture it without a new user action.
      workspace.tabTrails = Object.fromEntries(Object.entries(workspace.tabTrails).filter(([, trail]) => trail.interrupted));
    }
    const liveIds = new Set(tabs.filter(trackable).map((tab) => tab.id));
    for (const id of Object.keys(workspace.excludedTabs)) {
      if (resetBindings || !liveIds.has(Number(id))) delete workspace.excludedTabs[id];
    }
    const formerlyOpen: string[] = [];
    for (const page of Object.values(workspace.pages)) {
      if (page.status !== 'open') continue;
      if (resetBindings || !liveIds.has(page.tabId)) {
        formerlyOpen.push(page.id);
        page.status = 'closed';
        delete page.tabId;
        delete page.windowId;
      }
    }
    // Relink restored URLs before collecting temporary records.
    for (const tab of [...tabs].sort((a, b) => (a.openerTabId === undefined ? 0 : 1) - (b.openerTabId === undefined ? 0 : 1))) {
      // Module startup runs before onStartup and tab IDs can already have changed.
      // Remap interruption barriers in both passes, not only the reset pass.
      if (tab.id !== undefined && interruptedHashes.has(recordingUrlHash(tab.url ?? ''))) interruptRecording(workspace, tab.id, tab.url);
      const known = Object.values(workspace.pages).some((page) => page.url === (tab.url ?? tab.pendingUrl ?? ''));
      // Reconciliation only restores recorded pages. It is never a source of new visits.
      if (!known && tab.id !== undefined) interruptRecording(workspace, tab.id, tab.url);
      captureTab(workspace, tab, !chrome.webNavigation, true);
    }
    closePages(workspace, formerlyOpen.filter((id) => workspace.pages[id]?.status === 'closed'));
    await saveWorkspace(workspace);
  });
}

async function focusOrReopen(workspace: Workspace, page: PageNode): Promise<number> {
  const drill = page.drillId && workspace.drills[page.drillId];
  if (drill) { drill.archived = false; drill.updatedAt = Date.now(); }
  if (page.tabId !== undefined) {
    const live = await chrome.tabs.get(page.tabId).catch(() => undefined);
    if (live && sameDocument(live.url ?? '', page.url)) {
      await chrome.tabs.update(page.tabId, { active: true });
      if (live.windowId !== undefined) await chrome.windows.update(live.windowId, { focused: true });
      await saveWorkspace(workspace);
      return page.tabId;
    }
  }
  if (!isWebUrl(page.url)) throw new Error('Only HTTP and HTTPS pages can be opened.');
  const created = await chrome.tabs.create({ url: page.url, active: true });
  if (created.id === undefined) throw new Error('The browser did not return a tab ID.');
  workspace.tabTrails[String(created.id)] = { ids: [page.id], cursor: 0, resume: true };
  Object.assign(page, { tabId: created.id, windowId: created.windowId, status: 'open', lastActiveAt: Date.now() });
  await saveWorkspace(workspace);
  return created.id;
}

async function handleRequest(request: RuntimeRequest): Promise<RuntimeResponse> {
  return serial(async () => {
    const workspace = await loadWorkspace();
    if (request.type === 'drill:delete') {
      for (const page of Object.values(workspace.pages).filter((page) => page.drillId === request.id && page.tabId !== undefined)) {
        const tab = await chrome.tabs.get(page.tabId!).catch(() => undefined);
        if (tab && sameDocument(tab.url ?? '', page.url)) workspace.excludedTabs[String(page.tabId)] = page.url;
      }
    }
    if (request.type === 'workspace:cleanup') {
      if (!validateCleanupPlan(workspace, request.options, request.plan)) return { ok: false, errorCode: 'stale_plan', error: '数据已变化，请刷新清理预览后重试。' };
      const previous = { pages: Object.keys(workspace.pages), groups: Object.keys(workspace.groups), sessions: Object.keys(workspace.sessions) };
      const plan = request.plan ?? planCleanup(workspace, request.options);
      const completed: string[] = [];
      let failedCount = 0;
      for (const id of plan.ids) {
        const page = workspace.pages[id];
        if (page.tabId !== undefined) {
          const tab = await chrome.tabs.get(page.tabId).catch(() => undefined);
          if (tab && sameDocument(tab.url ?? '', page.url)) {
            if (request.options.closeTabs) {
              try { await chrome.tabs.remove(page.tabId); }
              catch { failedCount++; continue; }
            } else workspace.excludedTabs[String(page.tabId)] = page.url;
          }
        }
        completed.push(id);
      }
      const result = applyCleanup(workspace, request.options, completed, plan);
      await saveWorkspace(workspace);
      return { ok: true, ...result, failedCount, cleanupReceipt: {
        revision: workspace.revision!, pageIds: previous.pages.filter((id) => !workspace.pages[id]),
        groupIds: previous.groups.filter((id) => !workspace.groups[id]), sessionIds: previous.sessions.filter((id) => !workspace.sessions[id]),
      } };
    }
    if (request.type === 'workspace:undo') {
      const batch = workspace.undo[workspace.undo.length - 1];
      const response = mutateWorkspace(workspace, request);
      if (!response.ok) return response;
      for (const original of Object.values(batch?.pages ?? {})) {
        if (original.tabId === undefined) continue;
        const tab = await chrome.tabs.get(original.tabId).catch(() => undefined);
        const restored = workspace.pages[original.id];
        if (restored && tab && sameDocument(tab.url ?? '', original.url)) {
          Object.assign(restored, { status: 'open', tabId: tab.id, windowId: tab.windowId });
        }
      }
      await saveWorkspace(workspace);
      return response;
    }
    if (request.type === 'page:focus' || request.type === 'page:reopen') {
      const page = workspace.pages[request.id];
      if (!page) return { ok: false, error: 'Page no longer exists.' };
      return { ok: true, tabId: await focusOrReopen(workspace, page) };
    }
    if (request.type === 'topic:delete') {
      if (request.expectedRevision !== undefined && request.expectedRevision !== (workspace.revision ?? 0)) return { ok: false, errorCode: 'stale_plan', error: '数据已变化，请重新确认主题范围。' };
      const ids = [...new Set(researchTracks(workspace).filter((track) => track.topicKey === request.key).flatMap((track) => track.pages.map((page) => page.id)))];
      for (const id of ids) {
        const page = workspace.pages[id];
        if (page?.tabId === undefined) continue;
        const tab = await chrome.tabs.get(page.tabId).catch(() => undefined);
        if (!tab || !sameDocument(tab.url ?? '', page.url)) continue;
        workspace.excludedTabs[String(page.tabId)] = page.url;
      }
      const response = mutateWorkspace(workspace, request);
      if (response.ok) await saveWorkspace(workspace);
      return response;
    }
    if (request.type === 'pages:close' || request.type === 'pages:delete' || request.type === 'page:delete') {
      const ids = request.type === 'page:delete' ? [request.id] : [...new Set(request.ids)];
      const completed: string[] = [];
      let failed = 0;
      for (const id of ids) {
        const page = workspace.pages[id];
        if (!page) continue;
        if (page.tabId !== undefined) {
          const tab = await chrome.tabs.get(page.tabId).catch(() => undefined);
          if (tab && sameDocument(tab.url ?? '', page.url)) {
            if (request.type === 'pages:close') {
              try { await chrome.tabs.remove(page.tabId); }
              catch { failed++; continue; }
            } else workspace.excludedTabs[String(page.tabId)] = page.url;
          }
        }
        completed.push(id);
      }
      mutateWorkspace(workspace, { type: request.type === 'pages:close' ? 'pages:close' : 'pages:delete', ids: completed });
      await saveWorkspace(workspace);
      return failed ? { ok: false, error: `${failed} tab(s) could not be closed; their cards were kept.` } : { ok: true };
    }
    const wasGranted = workspace.recording.consent === 'granted';
    const response = mutateWorkspace(workspace, request);
    if (response.ok && request.type === 'recording:update' && request.patch.consent === 'granted' && !wasGranted) {
      for (const tab of await chrome.tabs.query({})) if (trackable(tab) && tab.id !== undefined) interruptRecording(workspace, tab.id, tab.url ?? tab.pendingUrl);
    }
    if (request.type === 'workspace:get' && response.ok) response.cleanupProtocol = CLEANUP_PROTOCOL;
    if (response.ok && request.type !== 'workspace:get') await saveWorkspace(workspace);
    return response;
  });
}

if (chrome.webNavigation) {
  const committed = (details: chrome.webNavigation.WebNavigationTransitionCallbackDetails) => {
    if (details.frameId !== 0 || details.documentLifecycle && details.documentLifecycle !== 'active') return;
    void serial(async () => {
      const tab = await chrome.tabs.get(details.tabId).catch(() => undefined);
      if (!tab || tab.incognito) return;
      const workspace = await loadWorkspace();
      recordNavigation(workspace, tab, details);
      await saveWorkspace(workspace);
    }).catch((error) => console.error('Spatial Canvas navigation:', error));
  };
  chrome.webNavigation.onCommitted.addListener(committed);
  chrome.webNavigation.onHistoryStateUpdated.addListener(committed);
}

const report = (error: unknown) => console.error('Spatial Canvas:', error);
chrome.tabs.onCreated.addListener((tab) => {
  if (tab.id === undefined || tab.incognito) return;
  if (!chrome.webNavigation) { void refreshTab(tab.id).catch(report); return; }
  void serial(async () => {
    const workspace = await loadWorkspace();
    if (!recordingAllows(workspace, tab.url ?? tab.pendingUrl ?? '')) { interruptRecording(workspace, tab.id!, tab.url ?? tab.pendingUrl); await saveWorkspace(workspace); return; }
    const source = tab.openerTabId === undefined || workspace.tabTrails[String(tab.openerTabId)]?.interrupted ? undefined : findByTab(workspace, tab.openerTabId);
    workspace.tabTrails[String(tab.id)] ??= { ids: [], cursor: -1, openerSourceId: source?.id };
    await saveWorkspace(workspace);
  }).catch(report);
});
chrome.tabs.onUpdated.addListener((tabId) => void refreshTab(tabId).catch(report));
chrome.tabs.onActivated.addListener(({ tabId }) => void refreshTab(tabId).catch(report));
chrome.tabs.onRemoved.addListener((tabId) => {
  void serial(async () => {
    const workspace = await loadWorkspace();
    const page = findByTab(workspace, tabId);
    const excluded = workspace.excludedTabs[String(tabId)];
    const trail = workspace.tabTrails[String(tabId)];
    delete workspace.excludedTabs[String(tabId)];
    delete workspace.tabTrails[String(tabId)];
    if (!page) { if (excluded || trail) await saveWorkspace(workspace); return; }
    closePages(workspace, [page.id]);
    await saveWorkspace(workspace);
  }).catch(report);
});
chrome.tabs.onReplaced.addListener((addedTabId, removedTabId) => {
  void serial(async () => {
    const workspace = await loadWorkspace();
    if (workspace.excludedTabs[String(removedTabId)]) {
      workspace.excludedTabs[String(addedTabId)] = workspace.excludedTabs[String(removedTabId)];
      delete workspace.excludedTabs[String(removedTabId)];
    }
    if (workspace.tabTrails[String(removedTabId)]) {
      workspace.tabTrails[String(addedTabId)] = workspace.tabTrails[String(removedTabId)];
      delete workspace.tabTrails[String(removedTabId)];
    }
    const page = findByTab(workspace, removedTabId);
    if (page) page.tabId = addedTabId;
    const tab = await chrome.tabs.get(addedTabId).catch(() => undefined);
    if (tab) linkTab(workspace, tab);
    else if (page) closePages(workspace, [page.id]);
    await saveWorkspace(workspace);
  }).catch(report);
});
chrome.runtime.onInstalled.addListener(() => void reconcileTabs().catch(report));
chrome.runtime.onStartup.addListener(() => void reconcileTabs(true).catch(report));
chrome.action.onClicked.addListener(async () => {
  const existing = (await chrome.tabs.query({ url: `${CANVAS_URL}*` }))[0];
  if (existing?.id !== undefined) {
    await chrome.tabs.update(existing.id, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
  } else await chrome.tabs.create({ url: CANVAS_URL });
});
chrome.runtime.onMessage.addListener((request: RuntimeRequest, sender, sendResponse: (response: RuntimeResponse) => void) => {
  if (sender.id !== chrome.runtime.id) return false;
  handleRequest(request).then(sendResponse).catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : 'Unknown error' }));
  return true;
});
// A worker can be evaluated after a browser restart or wake. Reconcile known
// bindings, but treat currently unknown tabs as already open until their next
// committed navigation; this avoids inventing a visit without a user action.
void reconcileTabs(true).catch(report);
