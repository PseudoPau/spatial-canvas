import type { PageNode, Point, Workspace } from './types';
import { researchTracks } from './research';

export type CardSize = { width: number; height: number };
export type CardSizes = Record<string, CardSize>;
type Box = Point & CardSize & { id: string };
export type LayoutLane = Box & { drillId: string; title: string; pageIds: string[] };
export type LayoutRegion = Box & { key: string; title: string; topicSource: 'manual' | 'group' | 'tag' | 'keyword' | 'question' | 'default'; pageIds: string[]; lanes: LayoutLane[] };
export const CARD_WIDTH = 220;
export const CARD_HEIGHT = 160; // Initial estimate; measured cards drive later expansion.
const MARGIN = 32, CELL = 400;
const coordinate = (value: number, fallback: number) => Number.isFinite(value) && Math.abs(value) <= 1e9 ? value : fallback;
export function cardSize(id: string, sizes: CardSizes = {}): CardSize {
  const value = sizes[id];
  return { width: Math.max(CARD_WIDTH, Math.min(2000, Number.isFinite(value?.width) ? value.width : CARD_WIDTH)), height: Math.max(116, Math.min(10000, Number.isFinite(value?.height) ? value.height : CARD_HEIGHT)) };
}
export const overlaps = (a: Box, b: Box, margin = MARGIN) => a.x < b.x + b.width + margin && a.x + a.width + margin > b.x && a.y < b.y + b.height + margin && a.y + a.height + margin > b.y;

// Layout is a projection of a view. Keeping the projection separate prevents parked records
// from moving the active canvas or being changed by an operation aimed at that canvas.
export function workspaceForLayout<T extends Workspace>(workspace: T, ids?: Iterable<string>): T {
  if (!ids) return workspace;
  const allowed = new Set([...ids].filter((id) => !!workspace.pages[id]));
  // Resolve membership against the full workspace once, before hiding pages.
  // These temporary entities only live in the layout projection.
  const topics = { ...workspace.topics }, drills = { ...workspace.drills };
  for (const track of researchTracks(workspace)) {
    const id = track.topicKey.startsWith('topic:') ? track.topicKey.slice(6) : track.topicKey;
    topics[id] ??= { id, title: track.topic, source: track.topicSource === 'manual' ? 'manual' : 'auto', locked: true, createdAt: 0, updatedAt: 0 };
    drills[track.id] = { ...drills[track.id], topicId: id, topic: track.topic };
  }
  return { ...workspace,
    topics, drills,
    pages: Object.fromEntries(Object.entries(workspace.pages).filter(([id]) => allowed.has(id))),
    groups: Object.fromEntries(Object.entries(workspace.groups).map(([id, group]) => [id, { ...group, memberIds: group.memberIds.filter((member) => allowed.has(member)) }] as const).filter(([, group]) => group.memberIds.length)),
    relations: Object.fromEntries(Object.entries(workspace.relations).filter(([, relation]) => allowed.has(relation.sourceId) && allowed.has(relation.targetId))),
  } as T;
}

// Spatial buckets avoid comparing every pair in large histories.
class Occupancy {
  cells = new Map<string, Set<Box>>();
  keys(box: Box): string[] {
    const keys: string[] = [];
    for (let x = Math.floor((box.x - MARGIN) / CELL); x <= Math.floor((box.x + box.width + MARGIN) / CELL); x++)
      for (let y = Math.floor((box.y - MARGIN) / CELL); y <= Math.floor((box.y + box.height + MARGIN) / CELL); y++) keys.push(`${x}:${y}`);
    return keys;
  }
  add(box: Box) { box.x = coordinate(box.x, 80); box.y = coordinate(box.y, 100); for (const key of this.keys(box)) { const cell = this.cells.get(key) ?? new Set(); cell.add(box); this.cells.set(key, cell); } }
  place(box: Box): Box {
    box.x = coordinate(box.x, 80); box.y = coordinate(box.y, 100);
    for (;;) {
      const candidates = new Set(this.keys(box).flatMap((key) => [...(this.cells.get(key) ?? [])]));
      const collisions = [...candidates].filter((other) => overlaps(box, other));
      if (!collisions.length) { this.add(box); return box; }
      box.y = Math.max(...collisions.map((other) => other.y + other.height + MARGIN));
    }
  }
}
const ordered = (pages: PageNode[]) => [...pages].sort((a, b) => Number(b.manuallyPositioned) - Number(a.manuallyPositioned) || a.createdAt - b.createdAt || a.id.localeCompare(b.id));
export function resolvePositions(pages: PageNode[], sizes: CardSizes = {}): Record<string, Point> {
  const occupied = new Occupancy(), positions: Record<string, Point> = {};
  for (const page of ordered(pages)) {
    const box = occupied.place({ id: page.id, x: Number.isFinite(page.position.x) ? page.position.x : 80, y: Number.isFinite(page.position.y) ? page.position.y : 100, ...cardSize(page.id, sizes) });
    positions[page.id] = { x: box.x, y: box.y };
  }
  return positions;
}
export function vacantPosition(workspace: Workspace, preferred: Point): Point {
  const occupied = new Occupancy();
  for (const page of Object.values(workspace.pages)) occupied.add({ id: page.id, ...page.position, ...cardSize(page.id) });
  const box = occupied.place({ id: 'new', ...preferred, ...cardSize('new') });
  return { x: box.x, y: box.y };
}

function bounds(ids: string[], positions: Record<string, Point>, sizes: CardSizes, padding: { left: number; top: number; right: number; bottom: number }): Omit<Box, 'id'> {
  const x = Math.min(...ids.map((id) => positions[id].x)) - padding.left;
  const y = Math.min(...ids.map((id) => positions[id].y)) - padding.top;
  return { x, y, width: Math.max(...ids.map((id) => positions[id].x + cardSize(id, sizes).width)) + padding.right - x, height: Math.max(...ids.map((id) => positions[id].y + cardSize(id, sizes).height)) + padding.bottom - y };
}
export function layoutRegions(workspace: Workspace, positions: Record<string, Point>, sizes: CardSizes = {}, visible?: Set<string>): LayoutRegion[] {
  const topics = new Map<string, LayoutRegion>();
  for (const track of researchTracks(workspace)) {
    const ids = track.pages.filter((page) => positions[page.id] && (!visible || visible.has(page.id))).map((page) => page.id);
    if (!ids.length) continue;
    const lane = { id: track.id, drillId: track.id, title: track.title, pageIds: ids, ...bounds(ids, positions, sizes, { left: 24, top: 64, right: 24, bottom: 24 }) };
    const topic = topics.get(track.topicKey) ?? { id: `topic-frame:${track.topicKey}`, key: track.topicKey, title: track.topic, topicSource: track.topicSource, pageIds: [], lanes: [], x: 0, y: 0, width: 0, height: 0 };
    topic.pageIds.push(...ids); topic.lanes.push(lane); topics.set(track.topicKey, topic);
  }
  for (const region of topics.values()) {
    region.x = Math.min(...region.lanes.map((lane) => lane.x)) - 24;
    region.y = Math.min(...region.lanes.map((lane) => lane.y)) - 104;
    region.width = Math.max(600, Math.max(...region.lanes.map((lane) => lane.x + lane.width)) + 24 - region.x);
    region.height = Math.max(...region.lanes.map((lane) => lane.y + lane.height)) + 24 - region.y;
  }
  return [...topics.values()];
}
function placeRegion(box: Box, occupied: Box[]): Point {
  const next = { ...box };
  for (;;) {
    const hits = occupied.filter((other) => overlaps(next, other, 64));
    if (!hits.length) { occupied.push(next); return { x: next.x - box.x, y: next.y - box.y }; }
    next.y = Math.max(...hits.map((other) => other.y + other.height + 64));
  }
}
export function resolveHierarchy(workspace: Workspace, sizes: CardSizes = {}, preferredTopic?: string): Record<string, Point> {
  const positions: Record<string, Point> = {};
  for (const track of researchTracks(workspace)) Object.assign(positions, resolvePositions(track.pages, sizes));
  const shift = (ids: string[], delta: Point) => { for (const id of ids) positions[id] = { x: positions[id].x + delta.x, y: positions[id].y + delta.y }; };
  const manual = (ids: string[]) => ids.some((id) => workspace.pages[id].manuallyPositioned);
  // Reserve the question heading and its whole lane, not just card rectangles.
  for (const region of layoutRegions(workspace, positions, sizes)) {
    const occupied: Box[] = [];
    for (const lane of [...region.lanes].sort((a, b) => Number(manual(b.pageIds)) - Number(manual(a.pageIds)))) shift(lane.pageIds, placeRegion(lane, occupied));
  }
  // Move an entire topic as a rigid body, preserving every internal relationship.
  const occupied: Box[] = [];
  const regions = layoutRegions(workspace, positions, sizes).sort((a, b) => Number(b.key === preferredTopic) - Number(a.key === preferredTopic) || Number(manual(b.pageIds)) - Number(manual(a.pageIds)));
  for (const region of regions) shift(region.pageIds, placeRegion(region, occupied));
  return positions;
}

function treePositions(pages: PageNode[], sizes: CardSizes): { positions: Record<string, Point>; width: number; height: number } {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const children = new Map<string, PageNode[]>();
  const sorted = [...pages].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  for (const page of sorted) if (page.openerNodeId && byId.has(page.openerNodeId) && page.openerNodeId !== page.id) {
    const list = children.get(page.openerNodeId) ?? []; list.push(page); children.set(page.openerNodeId, list);
  }
  const depths = new Map<string, number>(), lanes = new Map<string, number>();
  const roots = sorted.filter((page) => !page.openerNodeId || !byId.has(page.openerNodeId) || page.openerNodeId === page.id);
  let lane = 0;
  // Iterative traversal also handles long chains and malformed imported cycles.
  for (const root of [...roots, ...sorted]) {
    if (depths.has(root.id)) continue;
    const stack = [{ id: root.id, depth: 0, finish: false }];
    while (stack.length) {
      const item = stack.pop()!;
      if (item.finish) {
        const childLanes = (children.get(item.id) ?? []).flatMap((child) => lanes.has(child.id) ? [lanes.get(child.id)!] : []);
        lanes.set(item.id, childLanes.length ? (Math.min(...childLanes) + Math.max(...childLanes)) / 2 : lane++);
        continue;
      }
      if (depths.has(item.id)) continue;
      depths.set(item.id, item.depth); stack.push({ ...item, finish: true });
      for (const child of [...(children.get(item.id) ?? [])].reverse()) if (!depths.has(child.id)) stack.push({ id: child.id, depth: item.depth + 1, finish: false });
    }
  }
  const height = Math.max(130, ...pages.map((page) => cardSize(page.id, sizes).height));
  const width = Math.max(CARD_WIDTH, ...pages.map((page) => cardSize(page.id, sizes).width));
  const positions: Record<string, Point> = {};
  for (const page of pages) { const depth = depths.get(page.id) ?? 0; positions[page.id] = { x: depth % 6 * (width + 100), y: (lanes.get(page.id) ?? 0) * (height + 70) + Math.floor(depth / 6) * (Math.max(1, lane) * (height + 70) + 100) }; }
  // Cousins can share a fractional lane; ensure their measured cards still have room.
  const resolved = resolvePositions(pages.map((page) => ({ ...page, manuallyPositioned: false, position: positions[page.id] })), sizes);
  return { positions: resolved, width: Math.max(0, ...pages.map((page) => resolved[page.id].x + cardSize(page.id, sizes).width)), height: Math.max(0, ...pages.map((page) => resolved[page.id].y + cardSize(page.id, sizes).height)) };
}

export function topicLayout(workspace: Workspace, sizes: CardSizes = {}, includeManual = false): Record<string, Point> {
  const topics = new Map<string, ReturnType<typeof researchTracks>>();
  for (const track of researchTracks(workspace)) { const list = topics.get(track.topicKey) ?? []; list.push(track); topics.set(track.topicKey, list); }
  const positions: Record<string, Point> = {}; let x = 80, y = 140, rowHeight = 0;
  for (const tracks of topics.values()) {
    const layouts = tracks.filter((track) => track.pages.length).map((track) => ({ track, ...treePositions(track.pages, sizes) }));
    if (!layouts.length) continue;
    const width = Math.max(...layouts.map((layout) => layout.width)), height = layouts.reduce((sum, layout) => sum + layout.height + 150, 0);
    if (x > 80 && x + width > 2600) { x = 80; y += rowHeight + 180; rowHeight = 0; }
    let trackY = y;
    for (const layout of layouts) {
      for (const [id, position] of Object.entries(layout.positions)) positions[id] = { x: x + position.x, y: trackY + position.y };
      trackY += layout.height + 150;
    }
    x += width + 180; rowHeight = Math.max(rowHeight, height);
  }
  const pages = Object.fromEntries(Object.values(workspace.pages).map((page) => [page.id, { ...page, position: !includeManual && page.manuallyPositioned ? page.position : positions[page.id] ?? page.position }]));
  return resolveHierarchy({ ...workspace, pages }, sizes);
}
