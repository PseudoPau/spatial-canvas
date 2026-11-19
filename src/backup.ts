import { emptyWorkspace, type CanvasGroup, type CanvasRelation, type PageNode, type Topic, type Workspace } from './types';
import { ensureDrills } from './drills';

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid backup: expected an object.');
  return value as Record<string, unknown>;
}
const string = (value: unknown, fallback = '') => typeof value === 'string' ? value : fallback;
const number = (value: unknown, fallback = 0) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const point = (value: unknown) => { const item = record(value); return { x: number(item.x), y: number(item.y) }; };
export const isWebUrl = (url: string): boolean => { try { return ['http:', 'https:'].includes(new URL(url).protocol); } catch { return false; } };

export function parseBackup(data: unknown): Workspace {
  const raw = record(data);
  if (![2, 3, 4, 5, 6].includes(Number(raw.version))) throw new Error('Unsupported backup version. Choose a Spatial Canvas JSON backup.');
  const result = emptyWorkspace();
  for (const [key, value] of Object.entries(record(raw.topics ?? {}))) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('Invalid backup: reserved topic ID.');
    const topic = record(value);
    const parsed: Topic = { id: key, title: string(topic.title, '未命名主题').slice(0, 80), source: topic.source === 'manual' ? 'manual' : topic.source === 'auto' ? 'auto' : 'migrated', locked: topic.locked !== false, createdAt: number(topic.createdAt, Date.now()), updatedAt: number(topic.updatedAt, Date.now()) };
    Object.defineProperty(result.topics, key, { value: parsed, enumerable: true, writable: true, configurable: true });
  }
  for (const [key, value] of Object.entries(record(raw.drills ?? {}))) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('Invalid backup: reserved drill ID.');
    const drill = record(value);
    result.drills[key] = { id: key, question: string(drill.question).slice(0, 300), topic: string(drill.topic).trim().slice(0, 80) || undefined, topicId: Object.hasOwn(result.topics, string(drill.topicId)) ? string(drill.topicId) : undefined, topicSuppressed: !!drill.topicSuppressed, summary: string(drill.summary).slice(0, 20000), archived: !!drill.archived,
      createdAt: number(drill.createdAt, Date.now()), updatedAt: number(drill.updatedAt, Date.now()) };
  }
  for (const [key, value] of Object.entries(record(raw.pages))) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('Invalid backup: reserved page ID.');
    const page = record(value);
    if (!isWebUrl(string(page.url))) throw new Error('Invalid backup: pages must use HTTP or HTTPS URLs.');
    const parsed: PageNode = { id: key, kind: 'page', url: string(page.url), title: string(page.title, 'Untitled page'),
      position: point(page.position), manuallyPositioned: !!page.manuallyPositioned, saved: !!page.saved, status: 'closed',
      saveSource: page.saveSource === 'manual' ? 'manual' : page.saveSource === 'legacy' || Number(raw.version) < 4 ? 'legacy' : undefined,
      drillId: Object.hasOwn(result.drills, string(page.drillId)) ? string(page.drillId) : undefined,
      openerNodeId: string(page.openerNodeId) || undefined, note: string(page.note), tags: strings(page.tags),
      createdAt: number(page.createdAt, Date.now()), updatedAt: number(page.updatedAt, Date.now()) };
    Object.defineProperty(result.pages, key, { value: parsed, enumerable: true, writable: true, configurable: true });
  }
  for (const [key, value] of Object.entries(record(raw.groups ?? {}))) {
    const group = record(value);
    const parsed: CanvasGroup = { id: key, kind: 'group', title: string(group.title, 'Group'), position: point(group.position),
      width: Math.max(100, number(group.width, 340)), height: Math.max(100, number(group.height, 220)),
      memberIds: strings(group.memberIds).filter((id) => Object.hasOwn(result.pages, id)), note: string(group.note), tags: strings(group.tags),
      createdAt: number(group.createdAt, Date.now()), updatedAt: number(group.updatedAt, Date.now()) };
    Object.defineProperty(result.groups, key, { value: parsed, enumerable: true, writable: true, configurable: true });
  }
  for (const [key, value] of Object.entries(record(raw.relations ?? {}))) {
    const relation = record(value);
    const sourceId = string(relation.sourceId), targetId = string(relation.targetId);
    if (!Object.hasOwn(result.pages, sourceId) || !Object.hasOwn(result.pages, targetId) || sourceId === targetId) continue;
    const parsed: CanvasRelation = { id: key, sourceId, targetId, createdAt: number(relation.createdAt, Date.now()) };
    Object.defineProperty(result.relations, key, { value: parsed, enumerable: true, writable: true, configurable: true });
  }
  for (const [key, value] of Object.entries(record(raw.sessions ?? {}))) {
    const session = record(value);
    const parsed = parseBackup({ version: raw.version, pages: session.pages, groups: session.groups, relations: session.relations, drills: session.drills, topics: session.topics });
    Object.defineProperty(result.sessions, key, { value: { id: key, title: string(session.title, 'Research session'),
      createdAt: number(session.createdAt, Date.now()), pages: parsed.pages, groups: parsed.groups, relations: parsed.relations, drills: parsed.drills, topics: parsed.topics }, enumerable: true, writable: true, configurable: true });
  }
  ensureDrills(result);
  return result;
}

export function exportBackup(workspace: Workspace): string {
  const portablePages = (pages: Record<string, PageNode>) => Object.fromEntries(Object.entries(pages)
    .map(([id, page]) => [id, { ...page, tabId: undefined, windowId: undefined, documentId: undefined, status: 'closed' }]));
  return JSON.stringify({ ...workspace, undo: [], layoutUndo: undefined, excludedTabs: {}, tabTrails: {}, pendingDrillId: undefined, pages: portablePages(workspace.pages),
    sessions: Object.fromEntries(Object.entries(workspace.sessions).map(([id, session]) => [id, { ...session, pages: portablePages(session.pages) }])) }, null, 2);
}
