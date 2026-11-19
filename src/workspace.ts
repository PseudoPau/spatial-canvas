import { type AlignMode, type PageNode, type ResearchSession, type RuntimeRequest, type RuntimeResponse, type Workspace } from './types';
import { cleanClosedPages, closePages, isStarred, removePages, undoRemoval } from './lifecycle';
import { parseBackup } from './backup';
import { applyCleanup } from './cleanup';
import { ensureDrills, mergeDrills, newDrill, splitDrill } from './drills';
import { updateRecording } from './recording';
import { resolveHierarchy, layoutRegions, topicLayout, vacantPosition, workspaceForLayout } from './layout';
import { researchTracks } from './research';
const CARD_X_GAP = 310;


function restoreSession(workspace: Workspace, session: ResearchSession): void {
  for (const topic of Object.values(session.topics ?? {})) workspace.topics[topic.id] ??= structuredClone(topic);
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
  const beforeTopicTracks = researchTracks(workspace);
  const topicKeyAlias = (key: string): string => {
    const ids = new Set(beforeTopicTracks.filter((track) => track.topicKey === key).map((track) => track.id));
    return researchTracks(workspace).find((track) => ids.has(track.id))?.topicKey ?? key;
  };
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
      try { return { ok: true, ...applyCleanup(workspace, request.options, undefined, request.plan) }; }
      catch (error) { return { ok: false, errorCode: 'stale_plan', error: error instanceof Error ? error.message : '数据已变化，请刷新清理预览。' }; }
    case 'recording:update':
      return updateRecording(workspace, request.patch);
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
    case 'workspace:organize': {
      delete workspace.topicUndo;
      const scoped = workspaceForLayout(workspace, request.ids);
      workspace.layoutUndo = Object.fromEntries(Object.values(scoped.pages).map((page) => [page.id, { position: { ...page.position }, manuallyPositioned: page.manuallyPositioned }]));
      const positions = topicLayout(scoped, request.sizes, request.includeManual);
      workspace.layoutVersion = 2;
      for (const page of Object.values(scoped.pages)) { page.position = positions[page.id]; if (request.includeManual) page.manuallyPositioned = false; }
      fitGroupsToMembers(workspace); break;
    }
    case 'workspace:resolve-layout': {
      delete workspace.topicUndo;
      const scoped = workspaceForLayout(workspace, request.ids);
      if (workspace.layoutVersion !== 2 && Object.keys(scoped.pages).length) workspace.layoutUndo = Object.fromEntries(Object.values(scoped.pages).map((page) => [page.id, { position: { ...page.position }, manuallyPositioned: page.manuallyPositioned }]));
      const positions = workspace.layoutVersion === 2 ? resolveHierarchy(scoped, request.sizes) : topicLayout(scoped, request.sizes, true);
      workspace.layoutVersion = 2;
      for (const page of Object.values(scoped.pages)) page.position = positions[page.id];
      fitGroupsToMembers(workspace); break;
    }
    case 'workspace:undo-layout': {
      if (!workspace.layoutUndo && !workspace.topicUndo) return { ok: false, error: '没有可以撤销的整理或主题编辑。' };
      for (const [id, previous] of Object.entries(workspace.layoutUndo ?? {})) if (workspace.pages[id]) Object.assign(workspace.pages[id], structuredClone(previous));
      for (const [id, topic] of Object.entries(workspace.topicUndo ?? {})) if (workspace.drills[id]) {
        if (topic === null) delete workspace.drills[id].topic;
        else workspace.drills[id].topic = topic;
      }
      for (const [id, topic] of Object.entries(workspace.topicUndoTopics ?? {})) {
        if (topic === null) delete workspace.topics[id]; else workspace.topics[id] = structuredClone(topic);
      }
      for (const [id, state] of Object.entries(workspace.topicUndoState ?? {})) if (workspace.drills[id]) {
        const drill = workspace.drills[id];
        if (state.topic === undefined) delete drill.topic; else drill.topic = state.topic;
        if (state.topicId === undefined) delete drill.topicId; else drill.topicId = state.topicId;
        if (state.topicSuppressed === undefined) delete drill.topicSuppressed; else drill.topicSuppressed = state.topicSuppressed;
      }
      delete workspace.layoutUndo; delete workspace.topicUndo; delete workspace.topicUndoTopics; delete workspace.topicUndoState; fitGroupsToMembers(workspace); break;
    }
    case 'topic:move':
    case 'topic:organize': {
      const topicKey = topicKeyAlias(request.key);
      delete workspace.topicUndo;
      if (request.type === 'topic:move' && (!Number.isFinite(request.delta.x) || !Number.isFinite(request.delta.y) || Math.abs(request.delta.x) > 1e7 || Math.abs(request.delta.y) > 1e7)) return { ok: false, error: '移动距离无效。' };
      const scoped = workspaceForLayout(workspace, request.ids);
      const before = Object.fromEntries(Object.values(scoped.pages).map((page) => [page.id, page.position]));
      const region = layoutRegions(scoped, before, request.sizes).find((item) => item.key === topicKey);
      if (!region) return { ok: false, error: '这个主题已不存在，请重新选择。' };
      workspace.layoutUndo = Object.fromEntries(Object.values(scoped.pages).map((page) => [page.id, { position: { ...page.position }, manuallyPositioned: page.manuallyPositioned }]));
      if (request.type === 'topic:move') {
        for (const id of region.pageIds) { const page = workspace.pages[id]; page.position = { x: page.position.x + request.delta.x, y: page.position.y + request.delta.y }; page.manuallyPositioned = true; }
      } else {
        const ids = new Set(region.pageIds);
        const subset = workspaceForLayout(scoped, ids);
        const next = topicLayout(subset, request.sizes, true);
        const arranged = layoutRegions(subset, next, request.sizes)[0];
        for (const id of region.pageIds) { workspace.pages[id].position = { x: next[id].x + region.x - arranged.x, y: next[id].y + region.y - arranged.y }; workspace.pages[id].manuallyPositioned = false; }
      }
      const positions = resolveHierarchy(scoped, request.sizes, topicKey);
      for (const page of Object.values(scoped.pages)) page.position = positions[page.id];
      workspace.layoutVersion = 2; fitGroupsToMembers(workspace); break;
    }
    case 'topic:rename':
    case 'drill:topic': {
      const title = request.title.trim().slice(0, 80);
      if (!title) return { ok: false, error: '请填写主题名称。' };
      const ids = request.type === 'drill:topic' ? [request.id] : researchTracks(workspace).filter((track) => track.topicKey === topicKeyAlias(request.key)).map((track) => track.id);
      if (!ids.length || ids.some((id) => !workspace.drills[id])) return { ok: false, error: '找不到要编辑的探索。' };
      workspace.layoutUndo = Object.fromEntries(Object.values(workspace.pages).map((page) => [page.id, { position: { ...page.position }, manuallyPositioned: page.manuallyPositioned }]));
      workspace.topicUndo = Object.fromEntries(ids.map((id) => [id, workspace.drills[id].topic ?? null]));
      workspace.topicUndoTopics = {};
      workspace.topicUndoState = Object.fromEntries(ids.map((id) => [id, { topic: workspace.drills[id].topic, topicId: workspace.drills[id].topicId, topicSuppressed: workspace.drills[id].topicSuppressed }]));
      const currentTopicId = ids.map((id) => workspace.drills[id].topicId).find((id): id is string => !!id && !!workspace.topics[id]);
      let topic = request.type === 'topic:rename' && currentTopicId ? workspace.topics[currentTopicId] : Object.values(workspace.topics).find((item) => item.title.trim().toLocaleLowerCase() === title.toLocaleLowerCase());
      const previousTopic = topic ? structuredClone(topic) : undefined;
      if (!topic) { const id = `topic_${crypto.randomUUID()}`; topic = { id, title, source: 'manual', locked: true, createdAt: now, updatedAt: now }; workspace.topics[id] = topic; }
      workspace.topicUndoTopics[topic.id] = previousTopic ?? null;
      topic.title = title; topic.source = 'manual'; topic.locked = true; topic.updatedAt = now;
      for (const id of ids) { workspace.drills[id].topic = title; workspace.drills[id].topicId = topic.id; delete workspace.drills[id].topicSuppressed; workspace.drills[id].updatedAt = now; }
      const positions = resolveHierarchy(workspace, request.sizes);
      for (const page of Object.values(workspace.pages)) page.position = positions[page.id];
      fitGroupsToMembers(workspace); break;
    }
    case 'topic:dissolve': {
      if (request.expectedRevision !== undefined && request.expectedRevision !== (workspace.revision ?? 0)) return { ok: false, errorCode: 'stale_plan', error: '数据已变化，请重新确认主题范围。' };
      const topicKey = topicKeyAlias(request.key);
      const topic = workspace.topics[topicKey.replace(/^topic:/, '')] ?? Object.values(workspace.topics).find((item) => `topic:${item.id}` === topicKey);
      const tracks = researchTracks(workspace).filter((track) => track.topicKey === topicKey);
      const ids = tracks.map((track) => track.id).filter((id) => !!workspace.drills[id]);
      if (!topic && !ids.length) return { ok: false, error: '这个主题已不存在，请重新选择。' };
      const batch = { pages: {}, groups: {}, relations: {}, children: {}, drills: {}, topics: topic ? { [topic.id]: structuredClone(topic) } : {}, topicState: Object.fromEntries(ids.map((id) => [id, { topic: workspace.drills[id].topic, topicId: workspace.drills[id].topicId, topicSuppressed: workspace.drills[id].topicSuppressed }])) };
      for (const id of ids) { delete workspace.drills[id].topic; delete workspace.drills[id].topicId; workspace.drills[id].topicSuppressed = true; }
      if (topic) delete workspace.topics[topic.id];
      workspace.undo = [...workspace.undo, batch].slice(-20);
      return { ok: true };
    }
    case 'topic:delete': {
      if (request.expectedRevision !== undefined && request.expectedRevision !== (workspace.revision ?? 0)) return { ok: false, errorCode: 'stale_plan', error: '数据已变化，请重新确认主题范围。' };
      const topicKey = topicKeyAlias(request.key);
      const tracks = researchTracks(workspace).filter((track) => track.topicKey === topicKey);
      const pageIds = [...new Set(tracks.flatMap((track) => track.pages.map((page) => page.id)))];
      const drillIds = tracks.map((track) => track.id).filter((id) => !!workspace.drills[id]);
      if (!pageIds.length && !drillIds.length) return { ok: false, error: '这个主题已不存在，请重新选择。' };
      const drillSnapshots = Object.fromEntries(drillIds.map((id) => [id, structuredClone(workspace.drills[id])]));
      removePages(workspace, pageIds);
      for (const id of drillIds) delete workspace.drills[id];
      const topic = workspace.topics[topicKey.replace(/^topic:/, '')] ?? Object.values(workspace.topics).find((item) => `topic:${item.id}` === topicKey);
      let batch = workspace.undo.at(-1);
      if (!batch) {
        batch = { pages: {}, groups: {}, relations: {}, children: {}, drills: {} };
        workspace.undo = [...workspace.undo, batch].slice(-20);
      }
      batch.drills = { ...(batch.drills ?? {}), ...drillSnapshots };
      if (topic) {
        batch.topics = { ...(batch.topics ?? {}), [topic.id]: structuredClone(topic) };
        delete workspace.topics[topic.id];
      }
      if (drillIds.includes(workspace.pendingDrillId ?? '')) delete workspace.pendingDrillId;
      return { ok: true, removedCount: pageIds.length };
    }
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
      const topicIds = new Set(Object.values(drills).map((drill) => drill.topicId).filter((id): id is string => !!id));
      const topics = Object.fromEntries(Object.entries(workspace.topics).filter(([key]) => topicIds.has(key)));
      workspace.sessions[id] = structuredClone({ id, title: request.title.trim() || 'Research session', createdAt: now, pages, groups, relations, drills, topics });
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
  const parent = openerNodeId ? workspace.pages[openerNodeId] : undefined;
  const roots = Object.values(workspace.pages).filter((page) => !page.openerNodeId);
  return vacantPosition(workspace, parent ? { x: parent.position.x + 350, y: parent.position.y } : { x: 80, y: roots.length ? Math.max(...roots.map((page) => page.position.y)) + 520 : 100 });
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

