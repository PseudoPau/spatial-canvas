export type Point = { x: number; y: number };

export type PageNode = {
  id: string;
  kind: 'page';
  url: string;
  title: string;
  favIconUrl?: string;
  position: Point;
  manuallyPositioned: boolean;
  saved: boolean;
  saveSource?: 'manual' | 'legacy';
  drillId?: string;
  documentId?: string;
  tabId?: number;
  windowId?: number;
  status: 'open' | 'closed';
  openerNodeId?: string;
  note: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  lastActiveAt?: number;
};

export type CanvasGroup = {
  id: string;
  kind: 'group';
  title: string;
  position: Point;
  width: number;
  height: number;
  memberIds: string[];
  note: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
};

export type CanvasRelation = {
  id: string;
  sourceId: string;
  targetId: string;
  createdAt: number;
};

export type RemovalBatch = {
  pages: Record<string, PageNode>;
  groups: Record<string, CanvasGroup>;
  relations: Record<string, CanvasRelation>;
  children: Record<string, string>;
  sessions?: Record<string, ResearchSession>;
  drills?: Record<string, Drill>;
  topics?: Record<string, Topic>;
  topicState?: Record<string, { topic?: string; topicId?: string; topicSuppressed?: boolean }>;
};

export type Topic = { id: string; title: string; source: 'manual' | 'auto' | 'migrated'; locked: boolean; createdAt: number; updatedAt: number };
export type Drill = { id: string; question: string; topic?: string; topicId?: string; topicSuppressed?: boolean; summary: string; archived: boolean; createdAt: number; updatedAt: number };
export type TabTrail = { ids: string[]; cursor: number; resume?: boolean; openerSourceId?: string; interrupted?: boolean; interruptedUrlHash?: string };

export type Workspace = {
  version: 6;
  drills: Record<string, Drill>;
  topics: Record<string, Topic>;
  tabTrails: Record<string, TabTrail>;
  pendingDrillId?: string;
  layoutUndo?: Record<string, { position: Point; manuallyPositioned: boolean }>;
  topicUndo?: Record<string, string | null>;
  topicUndoTopics?: Record<string, Topic | null>;
  topicUndoState?: Record<string, { topic?: string; topicId?: string; topicSuppressed?: boolean }>;
  layoutVersion?: 1 | 2;
  revision?: number;
  pages: Record<string, PageNode>;
  groups: Record<string, CanvasGroup>;
  relations: Record<string, CanvasRelation>;
  undo: RemovalBatch[];
  sessions: Record<string, ResearchSession>;
  excludedTabs: Record<string, string>;
  recording: { paused: boolean; excludedDomains: string[]; consent: 'pending' | 'granted' | 'declined' };
};

export type CleanupOptions = {
  scope: 'workspace' | 'view' | 'selection';
  ids?: string[];
  excludeIds?: string[];
  target: 'all' | 'duplicates' | 'invalid';
  status: 'all' | 'open' | 'closed';
  preserveResearch: boolean;
  preserveStarred: boolean;
  closeTabs: boolean;
  domain?: string;
  olderThanDays?: number;
  clearSessions?: boolean;
};

export type CleanupPlan = {
  revision: number;
  ids: string[];
  matchedCount: number;
  protectedResearchCount: number;
  protectedStarredCount: number;
  openCount: number;
  groupCount: number;
  sessionCount: number;
  clearAllGroups: boolean;
  protectedItems: { id: string; reasons: string[] }[];
};

export type ResearchSession = {
  id: string;
  title: string;
  createdAt: number;
  pages: Record<string, PageNode>;
  groups: Record<string, CanvasGroup>;
  relations: Record<string, CanvasRelation>;
  drills?: Record<string, Drill>;
  topics?: Record<string, Topic>;
};

export type EntityPatch = {
  title?: string;
  note?: string;
  tags?: string[];
};

export type AlignMode =
  | 'left'
  | 'center'
  | 'right'
  | 'top'
  | 'middle'
  | 'bottom'
  | 'distribute-horizontal'
  | 'distribute-vertical';

export type RuntimeRequest =
  | { type: 'workspace:get' }
  | { type: 'drill:create'; question: string; summary?: string }
  | { type: 'drill:activate'; id: string }
  | { type: 'drill:delete'; id: string }
  | { type: 'drill:update'; id: string; question?: string; summary?: string; archived?: boolean }
  | { type: 'drill:split'; pageId: string; question: string }
  | { type: 'drill:merge'; sourceId: string; targetId: string }
  | { type: 'pages:move'; positions: Record<string, Point> }
  | { type: 'pages:align'; ids: string[]; mode: AlignMode }
  | { type: 'group:create'; memberIds: string[] }
  | { type: 'group:move'; id: string; position: Point; delta: Point }
  | { type: 'entity:update'; kind: 'page' | 'group'; id: string; patch: EntityPatch }
  | { type: 'group:delete'; id: string }
  | { type: 'page:delete'; id: string }
  | { type: 'pages:delete'; ids: string[] }
  | { type: 'pages:close'; ids: string[] }
  | { type: 'pages:save'; ids: string[]; saved: boolean }
  | { type: 'workspace:undo' }
  | { type: 'workspace:cleanup-closed'; ids?: string[] }
  | { type: 'workspace:cleanup'; options: CleanupOptions; plan?: CleanupPlan }
  | { type: 'recording:update'; patch: { paused?: boolean; excludedDomains?: string[]; consent?: 'pending' | 'granted' | 'declined' } }
  | { type: 'session:save'; title: string; ids?: string[] }
  | { type: 'session:restore'; id: string }
  | { type: 'session:delete'; id: string }
  | { type: 'workspace:import'; data: unknown }
  | { type: 'relation:create'; sourceId: string; targetId: string }
  | { type: 'relation:delete'; id: string }
  | { type: 'workspace:organize'; sizes?: Record<string, { width: number; height: number }>; includeManual?: boolean; ids?: string[] }
  | { type: 'workspace:resolve-layout'; sizes?: Record<string, { width: number; height: number }>; ids?: string[] }
  | { type: 'workspace:undo-layout' }
  | { type: 'topic:move'; key: string; delta: Point; sizes?: Record<string, { width: number; height: number }>; ids?: string[] }
  | { type: 'topic:organize'; key: string; sizes?: Record<string, { width: number; height: number }>; ids?: string[] }
  | { type: 'topic:rename'; key: string; title: string; sizes?: Record<string, { width: number; height: number }> }
  | { type: 'topic:delete'; key: string; expectedRevision?: number }
  | { type: 'topic:dissolve'; key: string; expectedRevision?: number }
  | { type: 'drill:topic'; id: string; title: string; sizes?: Record<string, { width: number; height: number }> }
  | { type: 'page:focus'; id: string }
  | { type: 'page:reopen'; id: string };

export type RuntimeResponse =
  | { ok: true; workspace?: Workspace; drillId?: string; cleanupProtocol?: number; cleanupReceipt?: { revision: number; pageIds: string[]; groupIds: string[]; sessionIds: string[] }; tabId?: number; removedCount?: number; failedCount?: number; removedGroupCount?: number; removedSessionCount?: number }
  | { ok: false; error: string; errorCode?: 'stale_plan' };

export const STORAGE_KEY = 'spatialCanvasWorkspace';

export const emptyWorkspace = (consent: Workspace['recording']['consent'] = 'pending'): Workspace => ({
  version: 6,
  drills: {},
  topics: {},
  tabTrails: {},
  pages: {},
  groups: {},
  relations: {},
  undo: [],
  sessions: {},
  excludedTabs: {},
  recording: { paused: consent !== 'granted', excludedDomains: [], consent },
});
