import { emptyWorkspace, type PageNode, type RemovalBatch, type Topic, type Workspace } from './types';
import { ensureDrills } from './drills';
import { researchTracks } from './research';

function topicIdFor(key: string, used: Set<string>): string {
  const safe = key.toLocaleLowerCase().replace(/[^\w\u4e00-\u9fff-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'untitled';
  let id = `topic_${safe}`, index = 2;
  while (used.has(id)) id = `topic_${safe}_${index++}`;
  return id;
}

/** Freeze the old projection into stable topic records during the v6 migration. */
export function ensureTopicRecords(workspace: Workspace, freeze = workspace.version < 6): void {
  workspace.topics ??= {};
  if (!freeze) return;
  const used = new Set(Object.keys(workspace.topics));
  const byKey = new Map<string, Topic>();
  const tracks = researchTracks(workspace);
  for (const track of tracks) {
    const drill = workspace.drills[track.id];
    if (!drill || drill.topicSuppressed || drill.topicId && workspace.topics[drill.topicId]) continue;
    const existing = byKey.get(track.topicKey);
    const topic = existing ?? (() => {
      const now = Date.now(), id = topicIdFor(track.topicKey, used);
      const created: Topic = { id, title: track.topic.trim() || '待整理主题', source: drill.topic?.trim() ? 'manual' : 'migrated', locked: true, createdAt: now, updatedAt: now };
      workspace.topics[id] = created; used.add(id); byKey.set(track.topicKey, created); return created;
    })();
    drill.topicId = topic.id;
  }
}

export function migrateWorkspace(raw?: Partial<Workspace>): Workspace {
  const freezeTopics = !raw?.version || raw.version < 6;
  const rawRecording = raw?.recording;
  const consent = rawRecording?.consent === 'granted' || rawRecording?.consent === 'declined' ? rawRecording.consent : 'pending' as const;
  const workspace = { ...emptyWorkspace(), ...raw, version: 6 as const, undo: raw?.undo ?? [], excludedTabs: raw?.excludedTabs ?? {}, topics: raw?.topics ?? {}, recording: {
    paused: consent === 'granted' ? rawRecording?.paused ?? false : true,
    excludedDomains: rawRecording?.excludedDomains ?? [],
    // Workspaces created before explicit consent existed must ask once before capturing again.
    consent,
  } };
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
  ensureTopicRecords(workspace, freezeTopics);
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
  for (const topic of Object.values(batch.topics ?? {})) workspace.topics[topic.id] ??= topic;
  for (const [id, state] of Object.entries(batch.topicState ?? {})) if (workspace.drills[id]) {
    const drill = workspace.drills[id];
    if (state.topic === undefined) delete drill.topic; else drill.topic = state.topic;
    if (state.topicId === undefined) delete drill.topicId; else drill.topicId = state.topicId;
    if (state.topicSuppressed === undefined) delete drill.topicSuppressed; else drill.topicSuppressed = state.topicSuppressed;
  }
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
