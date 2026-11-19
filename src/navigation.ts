import type { PageNode, Workspace } from './types';
import { closePages } from './lifecycle';
import { ensureDrills, newDrill } from './drills';
import { isWebUrl } from './backup';
import { initialPosition } from './workspace';
import { interruptRecording, recordingAllows, recordingUrlHash } from './recording';

export type Navigation = { url: string; transitionType?: string; transitionQualifiers?: string[]; documentId?: string };
export const byTab = (w: Workspace, tabId: number) => Object.values(w.pages).find((page) => page.tabId === tabId);
export const sameDocument = (a: string, b: string) => a.split('#')[0] === b.split('#')[0];
export function searchQuestion(url: string): string {
  try {
    const parsed = new URL(url);
    if (/^(www\.)?(google\.[a-z.]+|bing\.com|duckduckgo\.com)$/.test(parsed.hostname)) return (parsed.searchParams.get('q') ?? '').slice(0, 300);
    if (/^(www\.)?baidu\.com$/.test(parsed.hostname)) return (parsed.searchParams.get('wd') ?? '').slice(0, 300);
  } catch { /* An unknown website is not interpreted as a question. */ }
  return '';
}
function bind(w: Workspace, page: PageNode, tab: chrome.tabs.Tab, navigation?: Navigation) {
  const id = tab.id!;
  const previous = byTab(w, id);
  if (previous && previous.id !== page.id) closePages(w, [previous.id]);
  Object.assign(page, { status: 'open', tabId: id, windowId: tab.windowId,
    title: tab.url && sameDocument(tab.url, page.url) ? tab.title || page.title : page.title,
    favIconUrl: tab.favIconUrl || page.favIconUrl, lastActiveAt: Date.now() });
  if (navigation?.documentId) page.documentId = navigation.documentId;
  if (navigation && page.drillId && w.drills[page.drillId]) { w.drills[page.drillId].archived = false; w.drills[page.drillId].updatedAt = Date.now(); }
}
export function recordNavigation(w: Workspace, tab: chrome.tabs.Tab, nav: Navigation): PageNode | undefined {
  if (tab.id === undefined || tab.incognito) return;
  if (!recordingAllows(w, nav.url)) {
    interruptRecording(w, tab.id, nav.url);
    const previous = byTab(w, tab.id);
    if (previous && !sameDocument(previous.url, nav.url)) closePages(w, [previous.id]);
    return;
  }
  ensureDrills(w);
  const tabKey = String(tab.id), interrupted = w.tabTrails[String(tab.id)]?.interrupted;
  const addressStart = nav.transitionType === 'typed' || nav.transitionType === 'generated' || nav.transitionType === 'keyword' || nav.transitionType === 'keyword_generated' || nav.transitionQualifiers?.includes('from_address_bar');
  // Browser session restoration emits committed/reload events too. An unchanged
  // interrupted page remains excluded until a new destination or explicit address entry.
  if (interrupted && !addressStart && recordingUrlHash(nav.url) === w.tabTrails[tabKey]?.interruptedUrlHash) return;
  if (interrupted) {
    const previous = byTab(w, tab.id);
    if (previous) closePages(w, [previous.id]);
    delete w.tabTrails[tabKey];
  }
  const current = byTab(w, tab.id);
  if (!isWebUrl(nav.url)) { if (current) closePages(w, [current.id]); return; }
  const excluded = w.excludedTabs[tabKey];
  if (excluded && sameDocument(excluded, nav.url)) return;
  delete w.excludedTabs[tabKey];
  const history = w.tabTrails[tabKey] ?? { ids: current ? [current.id] : [], cursor: current ? 0 : -1 };
  w.tabTrails[tabKey] = history;
  if (nav.transitionQualifiers?.includes('forward_back')) {
    const candidates = history.ids.map((id, index) => ({ page: w.pages[id], index }))
      .filter((item) => item.page && sameDocument(item.page.url, nav.url))
      .sort((a, b) => Number(b.page.documentId === nav.documentId && !!nav.documentId) - Number(a.page.documentId === nav.documentId && !!nav.documentId) || Number(a.index === history.cursor) - Number(b.index === history.cursor) || Math.abs(a.index - history.cursor) - Math.abs(b.index - history.cursor));
    if (candidates[0]) { history.cursor = candidates[0].index; bind(w, candidates[0].page, tab, nav); return candidates[0].page; }
  }
  if (current && sameDocument(current.url, nav.url) && (history.resume || nav.transitionType === 'reload' || !current.documentId || current.documentId === nav.documentId)) {
    history.resume = false; current.url = nav.url; bind(w, current, tab, nav); return current;
  }
  const opener = interrupted ? undefined : history.openerSourceId && w.pages[history.openerSourceId] || (tab.openerTabId === undefined || w.tabTrails[String(tab.openerTabId)]?.interrupted ? undefined : byTab(w, tab.openerTabId));
  // A history destination from before capture has no known source relationship.
  const parent = addressStart || nav.transitionQualifiers?.includes('forward_back') ? undefined : current ?? opener;
  const pending = !parent && w.pendingDrillId && w.drills[w.pendingDrillId];
  const drill = parent?.drillId && w.drills[parent.drillId] || pending || newDrill(w, searchQuestion(nav.url));
  if (pending) delete w.pendingDrillId;
  if (current) closePages(w, [current.id]);
  const now = Date.now(), id = `page_${crypto.randomUUID()}`;
  const page: PageNode = { id, kind: 'page', drillId: drill.id, documentId: nav.documentId, url: nav.url,
    title: sameDocument(tab.url ?? '', nav.url) ? tab.title || nav.url : nav.url,
    status: 'open', saved: false, note: '', tags: [], openerNodeId: parent?.id,
    position: initialPosition(w, parent?.id), manuallyPositioned: false, createdAt: now, updatedAt: now };
  w.pages[id] = page;
  history.ids = [...history.ids.slice(0, history.cursor + 1), id]; history.cursor = history.ids.length - 1; history.resume = false; delete history.openerSourceId;
  bind(w, page, tab, nav);
  return page;
}

export function captureTab(w: Workspace, tab: chrome.tabs.Tab, allowNavigation = false, restoreClosed = false): void {
  if (tab.id === undefined || tab.incognito) return;
  ensureDrills(w);
  const url = tab.url || tab.pendingUrl || '';
  if (!recordingAllows(w, url)) {
    interruptRecording(w, tab.id, url);
    const previous = byTab(w, tab.id);
    if (previous && !sameDocument(previous.url, url)) closePages(w, [previous.id]);
    return;
  }
  const current = byTab(w, tab.id);
  if (w.tabTrails[String(tab.id)]?.interrupted) {
    if (allowNavigation && recordingUrlHash(url) !== w.tabTrails[String(tab.id)].interruptedUrlHash) recordNavigation(w, tab, { url });
    return;
  }
  if (!isWebUrl(url)) { if (current) closePages(w, [current.id]); return; }
  const excluded = w.excludedTabs[String(tab.id)];
  if (excluded && sameDocument(excluded, url)) return;
  if (current && sameDocument(current.url, url)) { bind(w, current, tab); return; }
  if (current && !allowNavigation) return; // onCommitted owns document transitions.
  if (!current && restoreClosed) {
    const restored = Object.values(w.pages).filter((page) => page.status === 'closed' && page.url === url)
      .sort((a, b) => (b.lastActiveAt ?? b.updatedAt) - (a.lastActiveAt ?? a.updatedAt))[0];
    if (restored && tab.openerTabId === undefined) {
      bind(w, restored, tab); w.tabTrails[String(tab.id)] = { ids: [restored.id], cursor: 0, resume: true }; return;
    }
  }
  recordNavigation(w, tab, { url });
}
