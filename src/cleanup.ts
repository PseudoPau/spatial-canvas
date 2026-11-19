import type { CleanupOptions, CleanupPlan, PageNode, RemovalBatch, Workspace } from './types';
import { isStarred, removePages, researchReasons } from './lifecycle';
import { isWebUrl } from './backup';

function canonicalUrl(page: PageNode): string | undefined {
  if (!isWebUrl(page.url)) return undefined;
  return new URL(page.url).href;
}

export function planCleanup(workspace: Workspace, options: CleanupOptions, now = Date.now()): CleanupPlan {
  const pages = Object.values(workspace.pages);
  const scoped = new Set(options.scope === 'workspace' ? pages.map((page) => page.id) : options.ids ?? []);
  const research = new Set(pages.filter((page) => researchReasons(workspace, page).length).map((page) => page.id));
  const duplicates = new Set<string>();
  if (options.target === 'duplicates') {
    const pathIds = new Set(pages.flatMap((page) => page.openerNodeId ? [page.id, page.openerNodeId] : []));
    const byUrl = new Map<string, PageNode[]>();
    for (const page of pages) {
      if (pathIds.has(page.id)) continue;
      const url = canonicalUrl(page);
      const key = `${page.drillId ?? ''}\n${url}`;
      if (url) byUrl.set(key, [...(byUrl.get(key) ?? []), page]);
    }
    const rank = (page: PageNode) => (research.has(page.id) ? 8 : 0) + (isStarred(page) ? 4 : 0) + (page.status === 'open' ? 2 : 0);
    for (const group of byUrl.values()) {
      group.sort((a, b) => rank(b) - rank(a) || (b.lastActiveAt ?? b.updatedAt) - (a.lastActiveAt ?? a.updatedAt) || a.id.localeCompare(b.id));
      group.slice(1).forEach((page) => duplicates.add(page.id));
    }
  }
  let domain = options.domain?.trim().toLowerCase().replace(/^\*\./, '') ?? '';
  if (domain.includes('://')) { try { domain = new URL(domain).hostname; } catch { /* Invalid domains match no pages. */ } }
  const age = Math.max(0, options.olderThanDays ?? 0);
  const matched = pages.filter((page) => {
    if (!scoped.has(page.id) || (options.status !== 'all' && page.status !== options.status)) return false;
    if (options.target === 'duplicates' && !duplicates.has(page.id)) return false;
    if (options.target === 'invalid' && isWebUrl(page.url)) return false;
    if (age && (page.lastActiveAt ?? page.updatedAt ?? page.createdAt) >= now - age * 86_400_000) return false;
    if (domain) {
      try { const host = new URL(page.url).hostname.toLowerCase(); if (host !== domain && !host.endsWith(`.${domain}`)) return false; }
      catch { return false; }
    }
    return true;
  });
  const protectedResearch = matched.filter((page) => options.preserveResearch && research.has(page.id));
  const protectedStarred = matched.filter((page) => !(options.preserveResearch && research.has(page.id)) && options.preserveStarred && isStarred(page));
  const protectedIds = new Set([...protectedResearch, ...protectedStarred].map((page) => page.id));
  const excluded = new Set(options.excludeIds ?? []);
  const candidates = matched.filter((page) => !protectedIds.has(page.id) && !excluded.has(page.id));
  const removedIds = new Set(candidates.map((page) => page.id));
  const fullScope = options.scope === 'workspace' && options.target === 'all' && options.status === 'all' && !domain && !age;
  const clearAllGroups = fullScope && !options.preserveResearch && candidates.length === pages.length;
  return {
    revision: workspace.revision ?? 0,
    ids: candidates.map((page) => page.id), matchedCount: matched.length,
    protectedResearchCount: protectedResearch.length, protectedStarredCount: protectedStarred.length,
    openCount: candidates.filter((page) => page.status === 'open').length,
    groupCount: Object.values(workspace.groups).filter((group) => clearAllGroups || (group.memberIds.length > 0 && group.memberIds.every((id) => removedIds.has(id)))).length,
    sessionCount: fullScope && options.clearSessions ? Object.keys(workspace.sessions).length : 0,
    clearAllGroups,
    protectedItems: [...protectedResearch, ...protectedStarred].map((page) => ({ id: page.id, reasons: [
      ...(options.preserveResearch ? researchReasons(workspace, page) : []),
      ...(options.preserveStarred && isStarred(page) && !research.has(page.id) ? ['Saved by you'] : []),
    ] })),
  };
}

export function validateCleanupPlan(workspace: Workspace, options: CleanupOptions, plan?: CleanupPlan): boolean {
  if (!plan) return true;
  if (plan.revision !== (workspace.revision ?? 0)) return false;
  const actual = planCleanup(workspace, options);
  const actualIds = new Set(actual.ids);
  return plan.ids.length === actual.ids.length && new Set(plan.ids).size === plan.ids.length && plan.ids.every((id) => actualIds.has(id))
    && plan.groupCount === actual.groupCount && plan.sessionCount === actual.sessionCount && plan.clearAllGroups === actual.clearAllGroups;
}

export function applyCleanup(workspace: Workspace, options: CleanupOptions, allowedIds?: string[], approvedPlan?: CleanupPlan) {
  if (!validateCleanupPlan(workspace, options, approvedPlan)) throw new Error('数据已变化，请刷新清理预览。');
  const plan = approvedPlan ?? planCleanup(workspace, options);
  const allowed = allowedIds && new Set(allowedIds);
  const ids = plan.ids.filter((id) => !allowed || allowed.has(id));
  const allCompleted = ids.length === plan.ids.length;
  const removedGroups = plan.clearAllGroups && allCompleted ? structuredClone(workspace.groups) : {};
  const removedSessions = plan.sessionCount && allCompleted ? structuredClone(workspace.sessions) : {};
  const previousGroupCount = Object.keys(workspace.groups).length;
  removePages(workspace, ids);
  if (Object.keys(removedGroups).length || Object.keys(removedSessions).length) {
    let batch: RemovalBatch;
    if (ids.length) batch = workspace.undo[workspace.undo.length - 1];
    else {
      batch = { pages: {}, groups: {}, relations: {}, children: {} };
      workspace.undo = [...workspace.undo, batch].slice(-20);
    }
    Object.assign(batch.groups, removedGroups);
    if (Object.keys(removedSessions).length) batch.sessions = removedSessions;
    for (const id of Object.keys(removedGroups)) delete workspace.groups[id];
    for (const id of Object.keys(removedSessions)) delete workspace.sessions[id];
  }
  return { removedCount: ids.length, removedGroupCount: previousGroupCount - Object.keys(workspace.groups).length, removedSessionCount: Object.keys(removedSessions).length };
}
