import { type AlignMode, type PageNode, type ResearchSession, type RuntimeRequest, type RuntimeResponse, type Workspace } from './types';
import { cleanClosedPages, closePages, isStarred, removePages, undoRemoval } from './lifecycle';
import { parseBackup } from './backup';
import { applyCleanup } from './cleanup';
import { ensureDrills, mergeDrills, newDrill, splitDrill } from './drills';
const CARD_X_GAP = 310;
const CARD_Y_GAP = 170;

function restoreSession(workspace: Workspace, session: ResearchSession): void {
  const drillIds = new Map<string, string>();
  for (const drill of Object.values(session.drills ?? {})) {
    const existing = workspace.drills[drill.id];
    const id = !existing || existing.question === drill.question ? drill.id : `drill_${crypto.randomUUID()}`;
    workspace.drills[id] ??= structuredClone({ ...drill, id }); drillIds.set(drill.id, id);
  }
  const ids = new Map<string, string>();
  const offset = Object.keys(workspace.pages).length ? Math.max(...Object.values(workspace.pages).map((page) => page.position.x)) + CARD_X_GAP : 0;
  const minX = Math.min(0, ...Object.values(session.pages).map((page) => page.position.x));
  for (const page of Object.values(session.pages)) {
    const drillId = page.drillId && drillIds.get(page.drillId);
    const existing = workspace.pages[page.id]?.url === page.url ? workspace.pages[page.id] : !session.drills ? Object.values(workspace.pages).find((item) => item.url === page.url) : undefined;
    const id = existing?.id ?? (workspace.pages[page.id] ? `page_${crypto.randomUUID()}` : page.id);
    ids.set(page.id, id);
    if (existing) {
      if (isStarred(page)) { existing.saved = true; existing.saveSource = 'manual'; }
      existing.tags = [...new Set([...existing.tags, ...page.tags])];
      if (page.note.trim() && !existing.note.includes(page.note)) existing.note = [existing.note, page.note].filter(Boolean).join('\n\n');
      existing.updatedAt = Date.now();
      continue;
    }
    workspace.pages[id] = { ...structuredClone(page), id, drillId, status: 'closed', tabId: undefined, windowId: undefined,
      openerNodeId: undefined, position: { x: page.position.x - minX + offset, y: page.position.y }, updatedAt: Date.now() };
  }
  for (const page of Object.values(session.pages)) {
    const restored = workspace.pages[ids.get(page.id)!];
    const parent = page.openerNodeId && ids.get(page.openerNodeId);
    if (parent && parent !== restored.id && !restored.openerNodeId) restored.openerNodeId = parent;
  }
  for (const group of Object.values(session.groups)) {
    const memberIds = [...new Set(group.memberIds.flatMap((id) => ids.get(id) ?? []))];
    if (!memberIds.length || Object.values(workspace.groups).some((item) => item.title === group.title && item.memberIds.length === memberIds.length && memberIds.every((id) => item.memberIds.includes(id)))) continue;
    const id = `group_${crypto.randomUUID()}`;
    workspace.groups[id] = { ...structuredClone(group), id, memberIds };
  }
  for (const relation of Object.values(session.relations)) {
    const sourceId = ids.get(relation.sourceId);
    const targetId = ids.get(relation.targetId);
    if (!sourceId || !targetId || sourceId === targetId || Object.values(workspace.relations).some((item) => item.sourceId === sourceId && item.targetId === targetId)) continue;
    const id = `relation_${crypto.randomUUID()}`;
    workspace.relations[id] = { ...relation, id, sourceId, targetId };
  }
  fitGroupsToMembers(workspace);
  ensureDrills(workspace);
}

// The extension and the interactive preview use the same workspace operations.
export function mutateWorkspace(workspace: Workspace, request: RuntimeRequest): RuntimeResponse {
  ensureDrills(workspace);
  const now = Date.now();
  switch (request.type) {
    case 'drill:create': {
      const drill = newDrill(workspace, request.question); workspace.pendingDrillId = drill.id;
      drill.summary = request.summary?.trim().slice(0, 20000) ?? '';
      return { ok: true, drillId: drill.id };
    }
    case 'drill:activate': {
      const drill = workspace.drills[request.id];
      if (!drill) return { ok: false, error: '这条探索已不存在。' };
      drill.archived = false; workspace.pendingDrillId = drill.id; break;
    }
    case 'drill:delete': {
      const drill = workspace.drills[request.id];
      if (!drill) return { ok: false, error: '这条探索已不存在。' };
      const ids = Object.values(workspace.pages).filter((page) => page.drillId === drill.id).map((page) => page.id);
      removePages(workspace, ids);
      if (ids.length) workspace.undo.at(-1)!.drills = { ...workspace.undo.at(-1)!.drills, [drill.id]: structuredClone(drill) };
      else workspace.undo = [...workspace.undo, { pages: {}, groups: {}, relations: {}, children: {}, drills: { [drill.id]: structuredClone(drill) } }].slice(-20);
      delete workspace.drills[drill.id];
      if (workspace.pendingDrillId === drill.id) delete workspace.pendingDrillId;
      return { ok: true, removedCount: ids.length };
    }
    case 'drill:update': {
      const drill = workspace.drills[request.id];
      if (!drill) return { ok: false, error: '这条探索已不存在。' };
      if (request.question !== undefined) drill.question = request.question.trim().slice(0, 300);
      if (request.summary !== undefined) drill.summary = request.summary.slice(0, 20000);
      if (request.archived !== undefined) drill.archived = request.archived;
      drill.updatedAt = now; break;
    }
    case 'drill:split': return splitDrill(workspace, request.pageId, request.question) ? { ok: true } : { ok: false, error: '请选择一个仍存在的网页节点。' };
    case 'drill:merge': return mergeDrills(workspace, request.sourceId, request.targetId) ? { ok: true } : { ok: false, error: '请选择另一条仍存在的探索。' };
    case 'workspace:get': return { ok: true, workspace };
    case 'workspace:cleanup-closed':
      return { ok: true, removedCount: cleanClosedPages(workspace, request.ids) };
    case 'workspace:cleanup':
      return { ok: true, ...applyCleanup(workspace, request.options) };
    case 'pages:move':
      for (const [id, position] of Object.entries(request.positions)) {
        const page = workspace.pages[id];
        if (page) Object.assign(page, { position, manuallyPositioned: true, updatedAt: now });
      }
      fitGroupsToMembers(workspace);
      break;
    case 'pages:align':
      if (alignPages(workspace, request.ids, request.mode) < 2) return { ok: false, error: 'Select at least two page cards.' };
      break;
    case 'group:create': {
      const memberIds = [...new Set(request.memberIds)].filter((id) => workspace.pages[id]);
      if (!memberIds.length) return { ok: false, error: 'Select at least one page.' };
      const id = `group_${crypto.randomUUID()}`;
      workspace.groups[id] = { id, kind: 'group', title: 'New group', memberIds, note: '', tags: [],
        position: { x: 0, y: 0 }, width: 340, height: 220, createdAt: now, updatedAt: now };
      fitGroupsToMembers(workspace);
      break;
    }
    case 'group:move': {
      const group = workspace.groups[request.id];
      if (!group) return { ok: false, error: 'Group no longer exists.' };
      group.position = request.position;
      group.updatedAt = now;
      for (const id of group.memberIds) {
        const page = workspace.pages[id];
        if (page) { page.position = { x: page.position.x + request.delta.x, y: page.position.y + request.delta.y }; page.manuallyPositioned = true; }
      }
      fitGroupsToMembers(workspace);
      break;
    }
    case 'entity:update': {
      const entity = request.kind === 'page' ? workspace.pages[request.id] : workspace.groups[request.id];
      if (!entity) return { ok: false, error: 'Item no longer exists.' };
      Object.assign(entity, request.patch, { updatedAt: now });
      break;
    }
    case 'group:delete':
      delete workspace.groups[request.id]; break;
    case 'page:delete': removePages(workspace, [request.id]); break;
    case 'pages:delete': removePages(workspace, request.ids); break;
    case 'pages:close': closePages(workspace, request.ids); break;
    case 'pages:save':
      for (const id of request.ids) {
        const page = workspace.pages[id];
        if (page) { page.saved = request.saved; page.saveSource = request.saved ? 'manual' : undefined; page.updatedAt = now; }
      }
      break;
    case 'workspace:undo':
      if (!undoRemoval(workspace)) return { ok: false, error: 'No removed cards to restore.' };
      break;
    case 'relation:create': {
      const { sourceId, targetId } = request;
      if (sourceId === targetId) return { ok: false, error: 'A page cannot point to itself.' };
      if (!workspace.pages[sourceId] || !workspace.pages[targetId]) return { ok: false, error: 'One of the pages no longer exists.' };
      if (Object.values(workspace.relations).some((relation) => relation.sourceId === sourceId && relation.targetId === targetId)) return { ok: false, error: 'That relationship already exists.' };
      const id = `relation_${crypto.randomUUID()}`;
      workspace.relations[id] = { id, sourceId, targetId, createdAt: now };
      break;
    }
    case 'relation:delete': {
      delete workspace.relations[request.id]; break;
    }
    case 'workspace:organize': organizeWorkspace(workspace); break;
    case 'session:save': {
      const id = `session_${crypto.randomUUID()}`;
      const ids = new Set(request.ids ?? Object.keys(workspace.pages));
      const pages = Object.fromEntries(Object.entries(workspace.pages).filter(([key]) => ids.has(key)));
      if (!Object.keys(pages).length) return { ok: false, error: 'There are no pages to save.' };
      const groups = Object.fromEntries(Object.entries(workspace.groups)
        .map(([key, group]) => [key, { ...group, memberIds: group.memberIds.filter((member) => ids.has(member)) }] as const)
        .filter(([, group]) => group.memberIds.length));
      const relations = Object.fromEntries(Object.entries(workspace.relations).filter(([, relation]) => ids.has(relation.sourceId) && ids.has(relation.targetId)));
      const drillIds = new Set(Object.values(pages).map((page) => page.drillId));
      const drills = Object.fromEntries(Object.entries(workspace.drills).filter(([key]) => drillIds.has(key)));
      workspace.sessions[id] = structuredClone({ id, title: request.title.trim() || 'Research session', createdAt: now, pages, groups, relations, drills });
      break;
    }
    case 'session:restore': {
      const session = workspace.sessions[request.id];
      if (!session) return { ok: false, error: 'Session no longer exists.' };
      restoreSession(workspace, session);
      break;
    }
    case 'session:delete': {
      const session = workspace.sessions[request.id];
      if (session) {
        workspace.undo = [...workspace.undo, { pages: {}, groups: {}, relations: {}, children: {}, sessions: { [session.id]: structuredClone(session) } }].slice(-20);
        delete workspace.sessions[request.id];
      }
      break;
    }
    case 'workspace:import': {
      const backup = parseBackup(request.data);
      restoreSession(workspace, { ...backup, id: 'import', title: 'Imported', createdAt: now });
      for (const session of Object.values(backup.sessions)) {
        const id = `session_${crypto.randomUUID()}`;
        workspace.sessions[id] = { ...session, id };
      }
      break;
    }
    case 'page:focus':
    case 'page:reopen': {
      const page = workspace.pages[request.id];
      if (!page) return { ok: false, error: 'Page no longer exists.' };
      page.status = 'open';
      if (page.drillId && workspace.drills[page.drillId]) workspace.drills[page.drillId].archived = false;
      page.lastActiveAt = now;
      break;
    }
    default: return { ok: false, error: '不支持此操作，请重新加载扩展以更新后台。' };
  }
  return { ok: true };
}

export function initialPosition(workspace: Workspace, openerNodeId?: string) {
  if (openerNodeId) {
    const parent = workspace.pages[openerNodeId];
    if (parent) {
      const siblingCount = Object.values(workspace.pages).filter(
        (page) => page.openerNodeId === openerNodeId,
      ).length;
      const spreadIndex = siblingCount === 0 ? 0 : Math.ceil(siblingCount / 2) * (siblingCount % 2 ? 1 : -1);
      return {
        x: parent.position.x + CARD_X_GAP,
        y: parent.position.y + spreadIndex * CARD_Y_GAP,
      };
    }
  }

  const rootCount = Object.values(workspace.pages).filter((page) => !page.openerNodeId).length;
  return {
    x: 80 + (rootCount % 4) * CARD_X_GAP,
    y: 100 + Math.floor(rootCount / 4) * CARD_Y_GAP,
  };
}

function organizeWorkspace(workspace: Workspace): number {
  const movable = Object.values(workspace.pages)
    .filter((page) => !page.manuallyPositioned)
    .sort((a, b) => a.createdAt - b.createdAt);
  const movableIds = new Set(movable.map((page) => page.id));
  const incomingManual = new Map<string, string>();
  for (const relation of Object.values(workspace.relations)) {
    if (!incomingManual.has(relation.targetId)) incomingManual.set(relation.targetId, relation.sourceId);
  }

  const depthCache = new Map<string, number>();
  const getDepth = (id: string, path = new Set<string>()): number => {
    const cached = depthCache.get(id);
    if (cached !== undefined) return cached;
    if (path.has(id)) return 0;
    const page = workspace.pages[id];
    if (!page) return 0;
    const nextPath = new Set(path).add(id);
    const parentId = page.openerNodeId ?? incomingManual.get(id);
    if (!parentId) {
      depthCache.set(id, 0);
      return 0;
    }
    const parent = workspace.pages[parentId];
    if (!parent) return 0;
    const depth = movableIds.has(parentId) ? getDepth(parentId, nextPath) + 1 : 1;
    depthCache.set(id, depth);
    return depth;
  };

  const columns = new Map<number, PageNode[]>();
  for (const page of movable) {
    const depth = getDepth(page.id);
    const column = columns.get(depth) ?? [];
    column.push(page);
    columns.set(depth, column);
  }

  for (const [depth, pages] of columns) {
    pages.forEach((page, index) => {
      const parent = page.openerNodeId ? workspace.pages[page.openerNodeId] : undefined;
      const anchoredParent = parent?.manuallyPositioned ? parent : undefined;
      page.position = {
        x: anchoredParent ? anchoredParent.position.x + CARD_X_GAP : 80 + depth * CARD_X_GAP,
        y: anchoredParent ? anchoredParent.position.y + index * CARD_Y_GAP : 90 + index * CARD_Y_GAP,
      };
      page.updatedAt = Date.now();
    });
  }

  fitGroupsToMembers(workspace);

  return movable.length;
}

function fitGroupsToMembers(workspace: Workspace): void {
  for (const group of Object.values(workspace.groups)) {
    const members = group.memberIds.map((id) => workspace.pages[id]).filter(Boolean);
    if (members.length === 0) continue;
    const xs = members.map((page) => page.position.x);
    const ys = members.map((page) => page.position.y);
    const minX = Math.min(...xs) - 38;
    const minY = Math.min(...ys) - 72;
    group.position = { x: minX, y: minY };
    group.width = Math.max(340, Math.max(...xs) + 262 - minX);
    group.height = Math.max(220, Math.max(...ys) + 146 - minY);
    group.updatedAt = Date.now();
  }
}

function alignPages(workspace: Workspace, ids: string[], mode: AlignMode): number {
  const pages = [...new Set(ids)].map((id) => workspace.pages[id]).filter(Boolean);
  if (pages.length < 2) return 0;

  const xs = pages.map((page) => page.position.x);
  const ys = pages.map((page) => page.position.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  if (mode === 'distribute-horizontal') {
    const ordered = [...pages].sort((a, b) => a.position.x - b.position.x || a.createdAt - b.createdAt);
    const gap = ordered.length > 1 ? (maxX - minX) / (ordered.length - 1) : 0;
    ordered.forEach((page, index) => { page.position.x = minX + gap * index; });
  } else if (mode === 'distribute-vertical') {
    const ordered = [...pages].sort((a, b) => a.position.y - b.position.y || a.createdAt - b.createdAt);
    const gap = ordered.length > 1 ? (maxY - minY) / (ordered.length - 1) : 0;
    ordered.forEach((page, index) => { page.position.y = minY + gap * index; });
  } else {
    for (const page of pages) {
      if (mode === 'left') page.position.x = minX;
      if (mode === 'center') page.position.x = (minX + maxX) / 2;
      if (mode === 'right') page.position.x = maxX;
      if (mode === 'top') page.position.y = minY;
      if (mode === 'middle') page.position.y = (minY + maxY) / 2;
      if (mode === 'bottom') page.position.y = maxY;
    }
  }

  const now = Date.now();
  for (const page of pages) {
    page.manuallyPositioned = true;
    page.updatedAt = now;
  }
  fitGroupsToMembers(workspace);
  return pages.length;
}

