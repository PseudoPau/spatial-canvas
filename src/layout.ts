import type { PageNode, Point, Workspace } from './types';
import { researchTracks } from './research';

export type CardSize = { width: number; height: number };
export type CardSizes = Record<string, CardSize>;
type Box = Point & CardSize & { id: string };
export const CARD_WIDTH = 250;
export const CARD_HEIGHT = 340; // Conservative fallback until the card is measured.
const MARGIN = 32, CELL = 400;
const coordinate = (value: number, fallback: number) => Number.isFinite(value) && Math.abs(value) <= 1e9 ? value : fallback;
export function cardSize(id: string, sizes: CardSizes = {}): CardSize {
  const value = sizes[id];
  return { width: Math.max(CARD_WIDTH, Math.min(2000, Number.isFinite(value?.width) ? value.width : CARD_WIDTH)), height: Math.max(130, Math.min(10000, Number.isFinite(value?.height) ? value.height : CARD_HEIGHT)) };
}
export const overlaps = (a: Box, b: Box, margin = MARGIN) => a.x < b.x + b.width + margin && a.x + a.width + margin > b.x && a.y < b.y + b.height + margin && a.y + a.height + margin > b.y;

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
  return resolvePositions(Object.values(workspace.pages).map((page) => ({ ...page, position: !includeManual && page.manuallyPositioned ? page.position : positions[page.id] ?? page.position })), sizes);
}
