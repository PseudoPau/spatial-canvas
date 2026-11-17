import { emptyWorkspace, type PageNode, type RemovalBatch, type Workspace } from './types';
import { ensureDrills } from './drills';

export function migrateWorkspace(raw?: Partial<Workspace>): Workspace {
  const workspace = { ...emptyWorkspace(), ...raw, version: 5 as const, undo: raw?.undo ?? [], excludedTabs: raw?.excludedTabs ?? {} };
  const migratePage = (page: PageNode) => {
    if (!raw?.version || raw.version < 4) {
      page.saved ??= page.status === 'closed';
      // v2/v3 mixed migration, restore, import and manual save into one flag.
      // Keep the old flag for ordinary closure, but never claim it was a manual star.
      if (page.saved && !page.saveSource) page.saveSource = 'legacy';
    } else page.saved ??= false;
  };
  Object.values(workspace.pages).forEach(migratePage);
  Object.values(workspace.sessions).forEach((session) => Object.values(session.pages).forEach(migratePage));
  workspace.undo.forEach((batch) => {
    Object.values(batch.pages).forEach(migratePage);
    Object.values(batch.sessions ?? {}).forEach((session) => Object.values(session.pages).forEach(migratePage));
  });
  ensureDrills(workspace);
  return workspace;
}

export const isStarred = (page: PageNode): boolean => page.saved && page.saveSource !== 'legacy';

export function isResearchPage(workspace: Workspace, page: PageNode): boolean {
  return researchReasons(workspace, page).length > 0;
}

export function researchReasons(workspace: Workspace, page: PageNode): string[] {
  return [
    page.note.trim() && 'Has a note',
    page.tags.some((tag) => tag.trim()) && 'Has tags',
    Object.values(workspace.groups).some((group) => group.memberIds.includes(page.id)) && 'In a group',
    Object.values(workspace.relations).some((relation) => relation.sourceId === page.id || relation.targetId === page.id) && 'Has a manual relationship',
  ].filter(Boolean) as string[];
}

export function retentionReasons(workspace: Workspace, page: PageNode): string[] {
  return [...(page.saved ? [isStarred(page) ? 'Saved by you' : 'Legacy retention'] : []), ...researchReasons(workspace, page)];
}

// Explicit cleanup uses research content, not a star or a legacy migration flag.
// Ordinary tab closure continues to respect an explicit save.
export function canCleanClosedPage(workspace: Workspace, page: PageNode): boolean {
  return page.status === 'closed' && researchReasons(workspace, page).length === 0;
}

export function cleanClosedPages(workspace: Workspace, ids?: string[]): number {
  const candidates = [...new Set(ids ?? Object.keys(workspace.pages))]
    .filter((id) => workspace.pages[id] && canCleanClosedPage(workspace, workspace.pages[id]));
  removePages(workspace, candidates);
  return candidates.length;
}

export function removePages(workspace: Workspace, ids: string[]): void {
  const removed = new Set(ids.filter((id) => workspace.pages[id]));
  if (!removed.size) return;
  const batch: RemovalBatch = { pages: {}, groups: {}, relations: {}, children: {} };
  batch.drills = Object.fromEntries([...new Set([...removed].map((id) => workspace.pages[id].drillId))]
    .filter((id): id is string => !!id && !!workspace.drills[id]).map((id) => [id, structuredClone(workspace.drills[id])]));
  for (const id of removed) {
    batch.pages[id] = structuredClone(workspace.pages[id]);
    delete workspace.pages[id];
  }
  for (const page of Object.values(workspace.pages)) {
    if (page.openerNodeId && removed.has(page.openerNodeId)) {
      batch.children[page.id] = page.openerNodeId;
      delete page.openerNodeId;
    }
  }
  for (const group of Object.values(workspace.groups)) {
    if (!group.memberIds.some((id) => removed.has(id))) continue;
    batch.groups[group.id] = structuredClone(group);
    group.memberIds = group.memberIds.filter((id) => !removed.has(id));
    if (!group.memberIds.length) delete workspace.groups[group.id];
  }
  for (const relation of Object.values(workspace.relations)) {
    if (!removed.has(relation.sourceId) && !removed.has(relation.targetId)) continue;
    batch.relations[relation.id] = structuredClone(relation);
    delete workspace.relations[relation.id];
  }
  const populatedDrills = new Set(Object.values(workspace.pages).map((page) => page.drillId));
  for (const drill of Object.values(workspace.drills)) {
    if (!drill.question.trim() && !drill.summary.trim() && !drill.archived && !populatedDrills.has(drill.id)) delete workspace.drills[drill.id];
  }
  workspace.undo = [...workspace.undo, batch].slice(-20);
}

export function closePages(workspace: Workspace, ids: string[]): void {
  for (const id of ids) {
    const page = workspace.pages[id];
    if (!page) continue;
    page.status = 'closed';
    delete page.tabId;
    delete page.windowId;
    page.updatedAt = Date.now();
  }
}

export function undoRemoval(workspace: Workspace): boolean {
  const batch = workspace.undo.pop();
  if (!batch) return false;
  for (const drill of Object.values(batch.drills ?? {})) workspace.drills[drill.id] ??= drill;
  for (const session of Object.values(batch.sessions ?? {})) workspace.sessions[session.id] ??= session;
  for (const page of Object.values(batch.pages)) {
    if (workspace.pages[page.id]) continue;
    // Restoring a record does not unexpectedly reopen a batch of browser tabs.
    workspace.pages[page.id] = { ...page, status: 'closed', tabId: undefined, windowId: undefined, updatedAt: Date.now() };
    if (page.tabId !== undefined) delete workspace.excludedTabs[String(page.tabId)];
  }
  for (const page of Object.values(workspace.pages)) {
    if (page.openerNodeId && !workspace.pages[page.openerNodeId]) delete page.openerNodeId;
  }
  for (const [id, opener] of Object.entries(batch.children)) {
    const child = workspace.pages[id];
    if (child && !child.openerNodeId && workspace.pages[opener]) child.openerNodeId = opener;
  }
  for (const group of Object.values(batch.groups)) {
    const existing = workspace.groups[group.id];
    if (existing) {
      existing.memberIds = [...new Set([...existing.memberIds, ...group.memberIds.filter((id) => batch.pages[id])])]
        .filter((id) => workspace.pages[id]);
    } else {
      const memberIds = group.memberIds.filter((id) => workspace.pages[id]);
      if (memberIds.length || !group.memberIds.length) workspace.groups[group.id] = { ...group, memberIds };
    }
  }
  for (const relation of Object.values(batch.relations)) {
    if (workspace.pages[relation.sourceId] && workspace.pages[relation.targetId]) workspace.relations[relation.id] ??= relation;
  }
  return true;
}
