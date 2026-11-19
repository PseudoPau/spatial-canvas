import type { Drill, Workspace } from './types';

export function newDrill(workspace: Workspace, question = ''): Drill {
  const now = Date.now(), id = `drill_${crypto.randomUUID()}`;
  const drill = { id, question: question.trim().slice(0, 300), summary: '', archived: false, createdAt: now, updatedAt: now };
  workspace.drills[id] = drill;
  return drill;
}
export function ensureDrills(workspace: Workspace): void {
  workspace.drills ??= {}; workspace.tabTrails ??= {};
  for (const drill of Object.values(workspace.drills)) {
    drill.question ??= ''; drill.summary ??= ''; drill.archived ??= false;
    drill.createdAt ??= Date.now(); drill.updatedAt ??= drill.createdAt;
  }
  for (const page of Object.values(workspace.pages)) {
    if (page.drillId && workspace.drills[page.drillId]) continue;
    let root = page;
    const seen = new Set<string>();
    while (root.openerNodeId && workspace.pages[root.openerNodeId] && !seen.has(root.id)) {
      seen.add(root.id); root = workspace.pages[root.openerNodeId];
    }
    const id = root.drillId && workspace.drills[root.drillId] ? root.drillId : `drill_legacy_${root.id}`;
    workspace.drills[id] ??= { id, question: '', summary: '', archived: false, createdAt: root.createdAt, updatedAt: root.updatedAt };
    page.drillId = id;
  }
}
export function drillTitle(workspace: Workspace, drill: Drill): string {
  if (drill.question.trim()) return drill.question;
  const pages = Object.values(workspace.pages).filter((page) => page.drillId === drill.id);
  const root = pages.find((page) => !page.openerNodeId || workspace.pages[page.openerNodeId]?.drillId !== drill.id) ?? pages[0];
  return root?.title ? `待命名 · ${root.title}` : '待命名探索';
}
export function drillState(workspace: Workspace, id: string): 'active' | 'parked' | 'archived' {
  if (workspace.drills[id]?.archived) return 'archived';
  return Object.values(workspace.pages).some((page) => page.drillId === id && page.status === 'open') ? 'active' : 'parked';
}
export function splitDrill(workspace: Workspace, pageId: string, question: string): boolean {
  const root = workspace.pages[pageId]; if (!root) return false;
  const original = root.drillId;
  const branch = new Set([pageId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const page of Object.values(workspace.pages)) {
      if (page.drillId === original && page.openerNodeId && branch.has(page.openerNodeId) && !branch.has(page.id)) { branch.add(page.id); changed = true; }
    }
  }
  const drill = newDrill(workspace, question);
  drill.topic = original ? workspace.drills[original]?.topic : undefined;
  drill.topicId = original ? workspace.drills[original]?.topicId : undefined;
  for (const id of branch) workspace.pages[id].drillId = drill.id;
  // Preserve the actual source edge; cross-drill sources remain visible in details.
  return true;
}
export function mergeDrills(workspace: Workspace, sourceId: string, targetId: string): boolean {
  const source = workspace.drills[sourceId], target = workspace.drills[targetId];
  if (!source || !target || sourceId === targetId) return false;
  const original = [source.question && `并入的起始问题：${source.question}`, source.summary].filter(Boolean).join('\n');
  if (original) target.summary = [target.summary, original].filter(Boolean).join('\n\n');
  for (const page of Object.values(workspace.pages)) if (page.drillId === sourceId) page.drillId = targetId;
  if (workspace.pendingDrillId === sourceId) workspace.pendingDrillId = targetId;
  target.updatedAt = Date.now(); delete workspace.drills[sourceId];
  return true;
}
