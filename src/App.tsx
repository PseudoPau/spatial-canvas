import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyNodeChanges, Background, BackgroundVariant, Controls, MarkerType, MiniMap, ReactFlow,
  ReactFlowProvider, SelectionMode, useReactFlow, type Edge, type Node, type NodeChange,
} from '@xyflow/react';
import GroupCard, { type GroupCardData } from './GroupCard';
import Inspector from './Inspector';
import PageCard, { type PageCardData } from './PageCard';
import ResultsPanel from './ResultsPanel';
import CleanupDialog, { type CleanupPreset } from './CleanupDialog';
import { STORAGE_KEY, type AlignMode, type CleanupOptions, type CleanupPlan, type EntityPatch, type RuntimeRequest, type RuntimeResponse, type Workspace } from './types';
import { isStarred, migrateWorkspace, retentionReasons } from './lifecycle';
import { mutateWorkspace } from './workspace';
import { exportBackup, parseBackup } from './backup';
import { previewWorkspace } from './preview';
import { acceptsWorkspace, cleanupExtension } from './cleanupClient';
import { useAppearance } from './useAppearance';
import AppearanceDialog from './AppearanceDialog';
import DrillNavigation, { drillStateLabel } from './DrillNavigation';
import DrillDialog from './DrillDialog';
import { drillTitle, drillState } from './drills';
import { layoutRegions, resolveHierarchy, topicLayout, workspaceForLayout, type CardSizes } from './layout';
import { researchTracks } from './research';
import ResearchPanel, { type DraftPatch } from './ResearchPanel';
import TopicFrame, { type TopicFrameData } from './TopicFrame';
import TopicDialog from './TopicDialog';
import TopicDeleteDialog from './TopicDeleteDialog';
import ExplorationOverview from './ExplorationOverview';
import RecordingConsentDialog from './RecordingConsentDialog';

type FlowNode = Node<PageCardData | GroupCardData | TopicFrameData>;
type Filter = 'all' | 'open' | 'saved' | 'starred' | 'closed' | `group:${string}`;
const nodeTypes = { page: PageCard, group: GroupCard, topic: TopicFrame };
const isExtension = !!globalThis.chrome?.runtime?.id;
const PREVIEW_KEY = 'spatial-canvas-preview-v3';
const reasonLabels: Record<string, string> = { 'Saved by you': '主动保留', 'Legacy retention': '旧版留存（可按规则清理）', 'Has a note': '有笔记', 'Has tags': '有标签', 'In a group': '已分组', 'Has a manual relationship': '有手动关联' };
const explainRetention = (reasons: string[]) => reasons.length ? reasons.map((reason) => reasonLabels[reason]).join(' · ') : '浏览步骤，关闭后暂存；主动清理时移除';

function CanvasApp() {
  const { appearance, update: updateAppearance, saveError: appearanceError } = useAppearance();
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(true);
  const [researchOpen, setResearchOpen] = useState(false);
  const [layoutEpoch, setLayoutEpoch] = useState(0);
  const [sizeRevision, setSizeRevision] = useState(0);
  const cardSizes = useRef<CardSizes>({});
  const layoutSaving = useRef(false);
  const [topicEditor, setTopicEditor] = useState<{ key?: string; drillId?: string; title: string }>();
  const [topicDelete, setTopicDelete] = useState<{ key: string; title: string; count: number; revision: number }>();
  const topicDrag = useRef<{ key: string; start: { x: number; y: number }; positions: Record<string, { x: number; y: number }> } | undefined>(undefined);
  const [selectedDrillId, setSelectedDrillId] = useState<string>();
  const [drillEditor, setDrillEditor] = useState<'new' | 'edit' | 'split' | 'delete'>();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const workspaceRef = useRef<Workspace | null>(null);
  const [nodes, setNodes] = useState<FlowNode[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selection, setSelection] = useState<string[]>([]);
  const [inspectorDismissed, setInspectorDismissed] = useState(false);
  const [relationMode, setRelationMode] = useState(false);
  const [relationSourceId, setRelationSourceId] = useState<string>();
  const [selectedRelationId, setSelectedRelationId] = useState<string>();
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [sessionName, setSessionName] = useState('');
  const [sessionFormOpen, setSessionFormOpen] = useState(false);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number }>();
  const [busy, setBusy] = useState(false);
  const [cleanupPreset, setCleanupPreset] = useState<CleanupPreset>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const dragging = useRef(false);
  const flow = useReactFlow<FlowNode>();

  const installWorkspace = useCallback((next: Workspace) => {
    if (!acceptsWorkspace(workspaceRef.current, next)) return;
    workspaceRef.current = next;
    setWorkspace(next);
  }, []);
  const flash = useCallback((message: string) => {
    clearTimeout(timer.current);
    setNotice(message);
    timer.current = setTimeout(() => setNotice(''), 4500);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const send = useCallback(async (request: RuntimeRequest): Promise<RuntimeResponse> => {
    try {
      if (isExtension) return await chrome.runtime.sendMessage(request) as RuntimeResponse;
      const next = structuredClone(workspaceRef.current ?? previewWorkspace());
      const response = mutateWorkspace(next, request);
      if (response.ok) {
        if (request.type !== 'workspace:get') next.revision = (next.revision ?? 0) + 1;
        localStorage.setItem(PREVIEW_KEY, JSON.stringify(next));
        installWorkspace(next);
      }
      return response;
    } catch (error) { return { ok: false, error: error instanceof Error ? error.message : '操作失败，请重试。' }; }
  }, [installWorkspace]);
  const act = useCallback(async (request: RuntimeRequest, message?: string) => {
    const response = await send(request);
    if (!response.ok) flash(response.error);
    else if (message) flash(message);
    return response.ok;
  }, [send, flash]);
  const chooseRecording = useCallback(async (choice: 'granted' | 'declined') => {
    const response = await send({ type: 'recording:update', patch: { consent: choice, paused: choice === 'declined' } });
    if (!response.ok) flash(response.error);
    else { setConsentOpen(false); flash(choice === 'declined' ? '已暂不记录，可随时重新确认。' : '已开始记录，下一次导航会加入探索。'); }
    return response;
  }, [send, flash]);

  const applyDraft = useCallback(async (id: string, patch: DraftPatch) => {
    const current = workspaceRef.current?.drills[id];
    if (!current) return false;
    if (patch.title !== undefined && patch.title !== current.question) {
      if (!await act({ type: 'drill:update', id, question: patch.title }, '已应用建议标题。')) return false;
    }
    if (patch.summary !== undefined && patch.summary !== current.summary) {
      if (!await act({ type: 'drill:update', id, summary: patch.summary }, '已应用路径摘要。')) return false;
    }
    if (patch.topic !== undefined && patch.topic !== (current.topic ?? '')) {
      const response = await send({ type: 'drill:topic', id, title: patch.topic });
      if (!response.ok) { flash(response.error); return false; }
    }
    const latest = await send({ type: 'workspace:get' });
    if (latest.ok && latest.workspace) installWorkspace(migrateWorkspace(latest.workspace));
    flash('整理建议已应用，可继续编辑或撤销。');
    return true;
  }, [act, send, installWorkspace, flash]);

  useEffect(() => {
    if (!isExtension) {
      try {
        const stored = localStorage.getItem(PREVIEW_KEY);
        installWorkspace(stored ? migrateWorkspace(JSON.parse(stored)) : previewWorkspace());
      } catch { setLoadError('本地预览数据无法读取。请导出或检查浏览器存储后重试。'); }
      return;
    }
    let cancelled = false;
    let receivedUpdate = false;
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      const next = changes[STORAGE_KEY]?.newValue as Workspace | undefined;
      if (area === 'local' && next) { receivedUpdate = true; installWorkspace(migrateWorkspace(next)); }
    };
    chrome.storage.onChanged.addListener(listener);
    void send({ type: 'workspace:get' }).then((response) => {
      if (cancelled) return;
      if (response.ok && response.workspace) { if (!receivedUpdate) installWorkspace(migrateWorkspace(response.workspace)); }
      else if (!response.ok) setLoadError(response.error);
    });
    return () => { cancelled = true; chrome.storage.onChanged.removeListener(listener); };
  }, [installWorkspace, send]);

  const openPage = useCallback((id: string) => { void act({ type: 'page:focus', id }, isExtension ? undefined : '已模拟打开网页。安装扩展后将切换到真实标签页。'); }, [act]);
  const deletePages = useCallback((ids: string[]) => { void act({ type: 'pages:delete', ids }, '已移除记录，打开的网页保持不变，可撤销。'); setMenu(undefined); }, [act]);
  const deletePage = useCallback((id: string) => deletePages([id]), [deletePages]);
  const closePages = useCallback((ids: string[]) => { void act({ type: 'pages:close', ids }, '已关闭网页，浏览步骤和路径已暂存。'); setMenu(undefined); }, [act]);
  const closePage = useCallback((id: string) => closePages([id]), [closePages]);
  const savePages = useCallback((ids: string[], saved: boolean) => { void act({ type: 'pages:save', ids, saved }, saved ? '已保留，关闭标签页后仍留在画布。' : '已取消主动保留；有笔记、标签、分组或关联的内容仍会保留。'); }, [act]);
  const savePage = useCallback((id: string, saved: boolean) => savePages([id], saved), [savePages]);
  const ungroup = useCallback((id: string) => { void act({ type: 'group:delete', id }, '已解散分组，浏览路径仍然保留。'); }, [act]);
  const undo = useCallback(() => { void act({ type: 'workspace:undo' }, '已撤销最近一次移除，原有笔记、分组和星标状态已恢复。'); }, [act]);
  const saveEntity = useCallback((kind: 'page' | 'group', id: string, patch: EntityPatch) => act({ type: 'entity:update', kind, id, patch }), [act]);
  const onSelectionChange = useCallback(({ nodes: selected }: { nodes: Node[] }) => {
    const next = selected.map((node) => node.id);
    setSelection((current) => current.length === next.length && current.every((id, index) => id === next[index]) ? current : next);
  }, []);
  const onNodesChange = useCallback((changes: NodeChange<FlowNode>[]) => {
    let resized = false;
    for (const change of changes) if (change.type === 'dimensions' && change.dimensions && workspaceRef.current?.pages[change.id]) {
      const previous = cardSizes.current[change.id], next = change.dimensions;
      if (next.width > 0 && next.height > 0 && (!previous || previous.width !== next.width || previous.height !== next.height)) { cardSizes.current[change.id] = { ...next }; resized = true; }
    }
    if (resized) setSizeRevision((value) => value + 1);
    setNodes((current) => {
      const next = applyNodeChanges(changes, current);
      if (!changes.some((change) => change.type === 'dimensions')) return next;
      const byId = new Map(next.map((node) => [node.id, node]));
      return next.map((node) => {
        const group = workspaceRef.current?.groups[node.id];
        if (!group) return node;
        const members = group.memberIds.flatMap((id) => byId.get(id) ?? []);
        return { ...node, style: { ...node.style,
          height: Math.max(group.height, ...members.map((member) => member.position.y + (member.measured?.height ?? 150) - node.position.y + 35)),
          width: Math.max(group.width, ...members.map((member) => member.position.x + (member.measured?.width ?? 250) - node.position.x + 25)),
        } };
      });
    });
  }, []);

  const retention = useMemo(() => new Map(Object.values(workspace?.pages ?? {}).map((page) => [page.id, retentionReasons(workspace!, page)])), [workspace]);
  const researched = useMemo(() => new Set([...retention].filter(([, reasons]) => reasons.some((reason) => reason !== 'Saved by you' && reason !== 'Legacy retention')).map(([id]) => id)), [retention]);
  const visiblePages = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return Object.values(workspace?.pages ?? {}).filter((page) => {
      if (overviewOpen) return false;
      if (selectedDrillId && page.drillId !== selectedDrillId) return false;
      const inFilter = filter === 'all' ? (!!selectedDrillId || page.status === 'open') : (filter === 'open' && page.status === 'open') ||
        (filter === 'closed' && page.status === 'closed') || (filter === 'saved' && researched.has(page.id)) || (filter === 'starred' && isStarred(page)) ||
        (filter.startsWith('group:') && workspace?.groups[filter.slice(6)]?.memberIds.includes(page.id));
      return inFilter && (!term || `${page.title} ${page.url} ${page.note} ${page.tags.join(' ')}`.toLocaleLowerCase().includes(term));
    }).sort((a, b) => (b.lastActiveAt ?? b.updatedAt) - (a.lastActiveAt ?? a.updatedAt));
  }, [workspace, query, filter, researched, selectedDrillId, overviewOpen]);
  const visibleIds = useMemo(() => new Set(visiblePages.map((page) => page.id)), [visiblePages]);
  const runCleanup = async (options: CleanupOptions, plan: CleanupPlan) => {
    dragging.current = false;
    const response = isExtension ? await cleanupExtension(options, send, installWorkspace, plan) : await send({ type: 'workspace:cleanup', options, plan });
    if (response.ok) flash(`已清理 ${response.removedCount ?? 0} 个网页、${response.removedGroupCount ?? 0} 个分组、${response.removedSessionCount ?? 0} 个会话，可撤销。${response.failedCount ? ` ${response.failedCount} 个标签页关闭失败，对应记录已保留。` : ''}`);
    return response;
  };
  const selectedPageIds = selection.filter((id) => !!workspace?.pages[id] && visibleIds.has(id));
  const selectedGroupIds = selection.filter((id) => !!workspace?.groups[id]);
  const selectDrill = useCallback((id?: string) => { setOverviewOpen(!id); setSelectedDrillId(id); setFilter('all'); setQuery(''); setInspectorDismissed(true); setSelection([]); }, []);
  const topicOperation = useCallback(async (request: RuntimeRequest) => {
    const response = await send(request);
    if (!response.ok) { flash(response.error); return response; }
    const latest = await send({ type: 'workspace:get' });
    if (latest.ok && latest.workspace) installWorkspace(migrateWorkspace(latest.workspace));
    if (request.type !== 'topic:move') setLayoutEpoch((value) => value + 1);
    return response;
  }, [send, installWorkspace, flash]);
  const tracks = useMemo(() => workspace ? researchTracks(workspace) : [], [workspace]);
  const layoutProjection = useMemo(() => workspace ? workspaceForLayout(workspace, visibleIds) : undefined, [workspace, visibleIds]);
  const displayPositions = useMemo(() => {
    if (!workspace || !layoutProjection) return {};
    const calculated = workspace.layoutVersion !== 2 ? topicLayout(layoutProjection, cardSizes.current, true) : resolveHierarchy(layoutProjection, cardSizes.current);
    return Object.fromEntries(Object.values(workspace.pages).map((page) => [page.id, calculated[page.id] ?? page.position]));
  }, [workspace, layoutProjection, sizeRevision]);
  useEffect(() => {
    if (!workspace || overviewOpen || !visibleIds.size || dragging.current || layoutSaving.current) return;
    if (workspace.layoutVersion === 2 && ![...visibleIds].some((id) => workspace.pages[id] && (workspace.pages[id].position.x !== displayPositions[id]?.x || workspace.pages[id].position.y !== displayPositions[id]?.y))) return;
    layoutSaving.current = true;
    void send({ type: 'workspace:resolve-layout', ids: [...visibleIds], sizes: { ...cardSizes.current } }).then((response) => { if (!response.ok) flash(response.error); else setSizeRevision((value) => value + 1); }).finally(() => { layoutSaving.current = false; });
  }, [workspace, displayPositions, visibleIds, send, flash, overviewOpen]);

  useEffect(() => {
    if (!workspace) return;
    if (dragging.current) {
      // Storage deletions must disappear even if a drag was interrupted.
      setNodes((current) => current.filter((node) => node.type === 'topic' || workspace.pages[node.id] || workspace.groups[node.id]));
      return;
    }
    setNodes((previous) => {
      const selected = new Set(previous.filter((node) => node.selected).map((node) => node.id));
      const previousById = new Map(previous.map((node) => [node.id, node]));
      const groups: FlowNode[] = Object.values(workspace.groups).map((group) => ({
        id: group.id, type: 'group', position: group.position, data: { ...group, onUngroup: ungroup },
        hidden: !group.memberIds.some((id) => visibleIds.has(id)) || (!selectedDrillId && !filter.startsWith('group:')), selected: selected.has(group.id) && group.memberIds.some((id) => visibleIds.has(id)),
        className: 'flow-group-node', style: { width: group.width, height: group.height, zIndex: -2 },
      }));
      const pages: FlowNode[] = Object.values(workspace.pages).filter((page) => visibleIds.has(page.id)).map((page) => ({
        id: page.id, type: 'page', position: displayPositions[page.id], measured: previousById.get(page.id)?.measured, hidden: !visibleIds.has(page.id), selected: selected.has(page.id) && visibleIds.has(page.id),
        data: { ...page, relationMode, relationSource: page.id === relationSourceId, onOpen: openPage, onDelete: deletePage,
          onClose: closePage, onSave: savePage, retained: !!retention.get(page.id)?.length, researched: researched.has(page.id), retentionLabel: explainRetention(retention.get(page.id) ?? []) },
        style: { width: 220, zIndex: 2 },
      }));
      const frames: FlowNode[] = layoutRegions(workspace, displayPositions, cardSizes.current, visibleIds).map((region) => ({
        id: region.id, type: 'topic', position: { x: region.x, y: region.y },
        data: { ...region, memberIds: region.pageIds,
          onRename: (key: string, title: string) => setTopicEditor({ key, title }),
          onAssign: (drillId: string, title: string) => setTopicEditor({ drillId, title }), onOpen: selectDrill,
          onArrange: (key: string) => { void topicOperation({ type: 'topic:organize', key, ids: region.pageIds, sizes: { ...cardSizes.current } }); },
          onNudge: (key: string, delta: { x: number; y: number }) => { void topicOperation({ type: 'topic:move', key, ids: region.pageIds, delta, sizes: { ...cardSizes.current } }); },
          onDelete: (key: string, title: string, count: number) => setTopicDelete({ key, title, count, revision: workspace.revision ?? 0 }),
        }, draggable: true, dragHandle: '.topic-drag-handle', selectable: false, focusable: false, connectable: false,
        style: { width: region.width, height: region.height, zIndex: -4, pointerEvents: 'none' as const },
      }));
      return [...frames, ...groups, ...pages];
    });
    setSelection((current) => current.filter((id) => visibleIds.has(id) || workspace.groups[id]?.memberIds.some((member) => visibleIds.has(member))));
    if (selectedRelationId && !workspace.relations[selectedRelationId]) setSelectedRelationId(undefined);
    if (relationSourceId && !visibleIds.has(relationSourceId)) setRelationSourceId(undefined);
    if (filter.startsWith('group:') && !workspace.groups[filter.slice(6)]) setFilter('all');
  }, [workspace, visibleIds, relationMode, relationSourceId, openPage, deletePage, closePage, savePage, ungroup, retention, researched, selectedRelationId, filter, displayPositions, tracks, selectedDrillId, selectDrill, topicOperation]);

  const edges = useMemo((): Edge[] => {
    if (!workspace) return [];
    const automatic: Edge[] = Object.values(workspace.pages).filter((page) => page.openerNodeId && visibleIds.has(page.id) && visibleIds.has(page.openerNodeId)).map((page) => ({
      id: `opened_${page.id}`, source: page.openerNodeId!, target: page.id, type: 'smoothstep', selectable: false,
      markerEnd: { type: MarkerType.ArrowClosed, width: 12, height: 12, color: 'var(--edge)' }, style: { stroke: 'var(--edge)', strokeWidth: 1.5 }, data: { kind: 'opened' },
    }));
    const manual: Edge[] = Object.values(workspace.relations).filter((relation) => visibleIds.has(relation.sourceId) && visibleIds.has(relation.targetId)).map((relation) => ({
      id: relation.id, source: relation.sourceId, target: relation.targetId, type: 'smoothstep', selected: relation.id === selectedRelationId,
      markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--accent)' }, style: { stroke: 'var(--accent)', strokeWidth: relation.id === selectedRelationId ? 3 : 1.8, strokeDasharray: '5 5' }, data: { kind: 'manual' },
    }));
    return [...automatic, ...manual];
  }, [workspace, selectedRelationId, visibleIds]);

  const motionDuration = appearance.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 250;
  const fittedView = useRef('');
  const viewKey = `${selectedDrillId ?? ''}:${filter}:${query}:${layoutEpoch}`;
  const organize = async (includeManual = false, undoLayout = false) => {
    const response = await send(undoLayout ? { type: 'workspace:undo-layout' } : { type: 'workspace:organize', ids: [...visibleIds], includeManual, sizes: { ...cardSizes.current } });
    if (!response.ok) { flash(response.error); return; }
    const latest = await send({ type: 'workspace:get' });
    if (latest.ok && latest.workspace) installWorkspace(migrateWorkspace(latest.workspace));
    setLayoutEpoch((value) => value + 1);
    flash(undoLayout ? '已恢复上次整理或主题编辑，重叠卡片仍会自动避让。' : '已按主题和浏览分支整理，可撤销此次整理。');
  };
  useEffect(() => {
    if (fittedView.current === viewKey || !visibleIds.size) return;
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => {
      fittedView.current = viewKey;
      const frames = flow.getNodes().filter((node) => node.type === 'topic');
      void flow.fitView({ nodes: frames.length ? frames : [...visibleIds].map((id) => ({ id })), padding: 0.18, maxZoom: 1, duration: motionDuration });
    }); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [flow, viewKey, visibleIds, motionDuration]);
  const fit = useCallback((ids?: string[]) => { const frames = flow.getNodes().filter((node) => node.type === 'topic'); void flow.fitView({ nodes: ids?.length ? ids.map((id) => ({ id })) : frames.length ? frames : [...visibleIds].map((id) => ({ id })), padding: 0.18, maxZoom: 1, duration: motionDuration }); }, [flow, visibleIds, motionDuration]);
  const focusCard = (id: string) => {
    setSelection([id]); setInspectorDismissed(false); setSelectedRelationId(undefined);
    setNodes((current) => current.map((node) => ({ ...node, selected: node.id === id })));
    void flow.fitView({ nodes: [{ id }], padding: 0.7, maxZoom: 1.1, duration: motionDuration });
  };
  const toggleSelection = (ids: string[], checked: boolean) => {
    const targets = new Set(ids);
    setSelection((current) => checked ? [...new Set([...current, ...ids])] : current.filter((id) => !targets.has(id)));
    setNodes((current) => current.map((node) => targets.has(node.id) ? { ...node, selected: checked } : node));
    setInspectorDismissed(true);
  };
  const createGroup = useCallback(() => { if (selectedPageIds.length) void act({ type: 'group:create', memberIds: selectedPageIds }, '已创建分组，点击分组标题可重命名。'); }, [act, selectedPageIds]);
  const copyLinks = useCallback(async (ids: string[]) => {
    try { await navigator.clipboard.writeText(ids.map((id) => workspaceRef.current?.pages[id]?.url).filter(Boolean).join('\n')); flash('链接已复制。'); }
    catch { flash('无法写入剪贴板，请检查浏览器权限。'); }
    setMenu(undefined);
  }, [flash]);
  const reopenMany = async (ids: string[]) => {
    setBusy(true);
    try { for (const id of ids) if (!(await act({ type: 'page:reopen', id }))) break; }
    finally { setBusy(false); }
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (appearanceOpen || drillEditor || researchOpen || topicEditor || topicDelete) return;
      const target = event.target as HTMLElement;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); searchRef.current?.focus(); return; }
      if (target.closest('input, textarea, select, [contenteditable="true"]') || helpOpen || sessionFormOpen || cleanupPreset) return;
      if (event.key === 'Escape') { setMenu(undefined); setRelationMode(false); setRelationSourceId(undefined); setInspectorDismissed(true); setSelectedRelationId(undefined); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault(); setSelection([...visibleIds]); setNodes((current) => current.map((node) => ({ ...node, selected: node.type === 'page' && visibleIds.has(node.id) })));
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        if (selectedRelationId) { void act({ type: 'relation:delete', id: selectedRelationId }); setSelectedRelationId(undefined); }
        else if (selectedPageIds.length) deletePages(selectedPageIds);
        else selectedGroupIds.forEach(ungroup);
      }
      if (!event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'g') createGroup();
      if (!event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'f') fit(selectedPageIds.length ? selectedPageIds : undefined);
      if (event.key === '?') setHelpOpen(true);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [act, undo, visibleIds, selectedPageIds, selectedGroupIds, selectedRelationId, createGroup, deletePages, ungroup, fit, helpOpen, sessionFormOpen, cleanupPreset, appearanceOpen, drillEditor, researchOpen, topicEditor, topicDelete]);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(undefined);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [menu]);

  const download = () => {
    if (!workspace) return;
    const blob = new Blob([exportBackup(workspace)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = `spatial-canvas-${new Date().toISOString().slice(0, 10)}.json`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash('备份已导出，包含画布、笔记、分组和研究会话。');
  };
  const importFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('备份文件不能超过 10 MB。');
      const data = parseBackup(JSON.parse(await file.text()));
      await act({ type: 'workspace:import', data }, '备份已合并到画布，现有内容已保留。');
      setFilter('all'); setQuery('');
    } catch (error) { flash(error instanceof Error ? error.message : '无法导入该文件。'); }
    finally { setBusy(false); if (importRef.current) importRef.current.value = ''; }
  };

  if (!workspace) return <div className="loading"><span className="logo-mark">S</span><p>{loadError || '正在恢复你的研究空间…'}</p>{loadError && <button className="primary" onClick={() => location.reload()}>重新加载</button>}</div>;
  const pages = Object.values(workspace.pages);
  const scopePages = selectedDrillId ? pages.filter((page) => page.drillId === selectedDrillId) : pages;
  const counts = { all: selectedDrillId ? scopePages.length : scopePages.filter((page) => page.status === 'open').length, open: scopePages.filter((page) => page.status === 'open').length, saved: scopePages.filter((page) => researched.has(page.id)).length, starred: scopePages.filter(isStarred).length, closed: scopePages.filter((page) => page.status === 'closed').length };
  const lastSelected = selection[selection.length - 1];
  const selectedEntity = workspace.pages[lastSelected] ? { kind: 'page' as const, value: workspace.pages[lastSelected] } : workspace.groups[lastSelected] ? { kind: 'group' as const, value: workspace.groups[lastSelected] } : undefined;
  const activeTitle = filter.startsWith('group:') ? workspace.groups[filter.slice(6)]?.title : ({ all: '当前浏览', open: '全部打开', saved: '已整理', starred: '主动保留', closed: '已收起' } as Record<string, string>)[filter];
  const menuPage = menu && workspace.pages[menu.id];
  const topicTracks = topicDelete ? tracks.filter(track => track.topicKey === topicDelete.key) : [];
  const topicMembers = topicTracks.flatMap(track => track.pages);
  const selectedDrill = selectedDrillId ? workspace.drills[selectedDrillId] : undefined;

  return <main className="research-app">
    <aside className="navigation" aria-label="研究导航">
      <div className="nav-brand"><span className="logo-mark">S</span><div><strong>Spatial Canvas</strong><small>让探索留下线索</small></div></div>
      {!isExtension && <div className="preview-badge">交互预览 <span>本地自动保存</span></div>}
      <DrillNavigation workspace={workspace} selected={selectedDrillId} onSelect={selectDrill} onCreate={() => setDrillEditor('new')} />
      <span className="nav-section-title">网页筛选</span>
      <nav className="filter-list">{([['all', '◈', '当前浏览'], ['open', '◉', '全部打开'], ['saved', '◆', '已整理'], ['starred', '☆', '主动保留'], ['closed', '◷', '已收起']] as const).map(([key, icon, label]) =>
        <button key={key} className={!overviewOpen && filter === key ? 'active' : ''} onClick={() => { setOverviewOpen(false); setFilter(key); setInspectorDismissed(true); }}><span>{icon}</span>{label}<small>{counts[key]}</small></button>)}</nav>
      <div className="nav-section-heading"><span className="nav-section-title">手动分组</span><button title="将选中网页组成一组" aria-label="创建分组" disabled={!selectedPageIds.length} onClick={createGroup}>+</button></div>
      <div className="group-nav">{Object.values(workspace.groups).map((group) => <button key={group.id} className={filter === `group:${group.id}` ? 'active' : ''} onClick={() => { setOverviewOpen(false); setFilter(`group:${group.id}`); setQuery(''); setInspectorDismissed(true); }}><span>▧</span><span>{group.title}</span><small>{group.memberIds.length}</small></button>)}
        {!Object.keys(workspace.groups).length && <p className="nav-empty">选中相关网页，按 G 创建分组。</p>}</div>
      <div className="nav-section-heading"><span className="nav-section-title">研究会话</span><button title="保存当前研究会话" aria-label="保存研究会话" onClick={() => setSessionFormOpen(true)} disabled={!pages.length}>+</button></div>
      <div className="session-list">{Object.values(workspace.sessions).sort((a, b) => b.createdAt - a.createdAt).map((session) => <div className="session-item" key={session.id}>
        <button onClick={() => { void act({ type: 'session:restore', id: session.id }, '会话已恢复到画布，已有网页不会重复添加。'); setFilter('all'); setQuery(''); }} title="恢复到当前画布"><span>◫</span><div>{session.title}<small>{Object.keys(session.pages).length} 个网页 · {new Date(session.createdAt).toLocaleDateString('zh-CN')}</small></div></button>
        <button className="session-remove" aria-label={`删除会话 ${session.title}`} title="删除会话快照，保留画布内容" onClick={() => void act({ type: 'session:delete', id: session.id }, '会话快照已删除，可撤销；画布内容不变。')}>×</button>
      </div>)}{!Object.keys(workspace.sessions).length && <p className="nav-empty">存下一个阶段，下次从这里继续。</p>}</div>
      <div className="nav-footer"><button className="appearance-open" onClick={() => setAppearanceOpen(true)}>◐ 外观与记录</button><span><i className="live-dot" /> 数据保存在本机</span><div><button onClick={download}>导出备份</button><button onClick={() => importRef.current?.click()} disabled={busy}>导入</button><button onClick={() => setHelpOpen(true)} aria-label="使用帮助">?</button></div></div>
      <input hidden type="file" accept="application/json,.json" ref={importRef} onChange={(event) => void importFile(event.target.files?.[0])} />
    </aside>
    <section className={`main-space ${overviewOpen ? 'has-overview' : selectedDrill ? 'has-drill' : ''}`}>
      <header className="workspace-header"><div><span className="eyebrow">研究空间</span><h1>{overviewOpen ? '我的探索' : selectedDrill ? drillTitle(workspace, selectedDrill) : activeTitle}</h1></div>
        <label className="search"><span>⌕</span><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索标题、网址、笔记、标签" aria-label="搜索网页" /><kbd>Ctrl F</kbd>{query && <button aria-label="清空搜索" onClick={() => setQuery('')}>×</button>}</label>
        <button className="secondary undo-button" onClick={undo} disabled={!workspace.undo.length} title="撤销最近一次节点移除（Ctrl+Z）">↶ <span>撤销移除</span></button>
        <button className="secondary cleanup-open" onClick={() => setCleanupPreset('safe')}>清理画布</button>
        <button className="secondary" aria-pressed={workspace.recording.consent === 'granted' && !workspace.recording.paused} onClick={() => workspace.recording.consent !== 'granted' ? setConsentOpen(true) : void act({ type: 'recording:update', patch: { paused: !workspace.recording.paused } }, workspace.recording.paused ? '已恢复记录，下一次导航开始新路径。' : '已暂停记录。')}>{workspace.recording.consent !== 'granted' ? '○ 未开始记录' : workspace.recording.paused ? 'Ⅱ 已暂停' : '● 正在记录'}</button>
        <button className="primary" disabled={!visiblePages.length} onClick={() => setSessionFormOpen(true)}>保存会话</button>
      </header>
      {!overviewOpen && <div className="canvas-subbar"><div><button onClick={() => selectDrill()}>← 探索首页</button><span>{visiblePages.length} 个网页</span><i /> <span>{filter === 'closed' ? '灰色虚线：已收起' : '实线：打开路径'}</span><span className="manual-key">┄ 手动关联</span>{filter === 'all' && !selectedDrillId && <span className="canvas-scope-note">已收起内容在左侧单独查看</span>}</div><div>
        {filter === 'closed' && <button onClick={() => setCleanupPreset('view')}>清理当前结果…</button>}
        <button className={relationMode ? 'active' : ''} onClick={() => { setRelationMode((value) => !value); setRelationSourceId(undefined); }}>{relationMode ? '取消关联' : '↗ 关联网页'}</button>
        <button onClick={() => setResearchOpen(true)}>研究结构</button>
        <button onClick={() => void organize()} disabled={!pages.length}>⌁ 按主题整理</button>
        {(workspace.layoutUndo || workspace.topicUndo) && <button onClick={() => void organize(false, true)}>撤销上次整理</button>}
        <button onClick={() => fit()} disabled={!visiblePages.length}>⛶ 适应视图</button>
      </div></div>}
      {selectedDrill && <section className="drill-focus" aria-label="当前探索问题">
        <div><span className="eyebrow">探索 · {drillStateLabel[drillState(workspace, selectedDrill.id)]}</span><h2>{selectedDrill.question || '这次探索想回答什么？'}</h2>
          {selectedDrill.summary && <details><summary>阶段结论</summary><p>{selectedDrill.summary}</p></details>}
          {workspace.pendingDrillId === selectedDrill.id && <p>下一次从地址栏开始的探索将接到这个问题。</p>}
        </div><div className="drill-actions"><button onClick={() => setDrillEditor('edit')}>编辑问题与结论</button>
          <button onClick={() => void act({ type: 'drill:activate', id: selectedDrill.id }, '下一次从地址栏开始的探索将接到此问题。')}>接入下一次探索</button>
          <button onClick={() => void act({ type: 'drill:update', id: selectedDrill.id, archived: !selectedDrill.archived }, selectedDrill.archived ? '已取消归档。' : '已归档，资料和路径仍保留。')}>{selectedDrill.archived ? '取消归档' : '归档'}</button>
          <button onClick={() => setCleanupPreset('view')}>清理此探索</button>
          <button onClick={() => setDrillEditor('delete')}>删除探索…</button>
          <select aria-label="并入另一条探索" value="" onChange={(event) => { const targetId = event.target.value; void act({ type: 'drill:merge', sourceId: selectedDrill.id, targetId }, '已合并探索，原来的问题保留在阶段结论中。').then((ok) => { if (ok) selectDrill(targetId); }); }}><option value="" disabled>并入其他探索…</option>{Object.values(workspace.drills).filter((drill) => drill.id !== selectedDrill.id).map((drill) => <option key={drill.id} value={drill.id}>{drillTitle(workspace, drill)}</option>)}</select>
        </div>
      </section>}
      {overviewOpen ? <ExplorationOverview workspace={workspace} query={query} onOpen={selectDrill} onCreate={() => setDrillEditor('new')} onShowCanvas={() => setOverviewOpen(false)} /> : <div className="canvas-area">
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onlyRenderVisibleElements
          onNodesChange={onNodesChange}
          onSelectionChange={onSelectionChange}
          onNodeClick={(_event, node) => {
            setMenu(undefined); setInspectorDismissed(false); setSelectedRelationId(undefined);
            if (!relationMode || node.type !== 'page') return;
            if (!relationSourceId) setRelationSourceId(node.id);
            else if (relationSourceId === node.id) setRelationSourceId(undefined);
            else { void act({ type: 'relation:create', sourceId: relationSourceId, targetId: node.id }, '已建立关联，两端网页都会保留。'); setRelationSourceId(undefined); setRelationMode(false); }
          }}
          onNodeContextMenu={(event, node) => { if (node.type !== 'page') return; event.preventDefault(); focusCard(node.id); setMenu({ id: node.id, x: Math.min(event.clientX, window.innerWidth - 210), y: Math.min(event.clientY, window.innerHeight - 280) }); }}
          onEdgeClick={(_event, edge) => { if (edge.data?.kind === 'manual') { setSelectedRelationId(edge.id); setInspectorDismissed(true); } }}
          onPaneClick={() => { setMenu(undefined); setSelectedRelationId(undefined); setInspectorDismissed(true); }}
          onConnect={(connection) => { if (connection.source && connection.target) void act({ type: 'relation:create', sourceId: connection.source, targetId: connection.target }, '已建立关联。'); }}
          onNodeDragStart={(_event, node) => {
            dragging.current = true;
            if (node.type === 'topic') {
              const data = node.data as TopicFrameData, members = new Set(data.memberIds);
              const moving = flow.getNodes().filter((item) => members.has(item.id) || workspace.groups[item.id]?.memberIds.every((id) => members.has(id)));
              topicDrag.current = { key: data.key, start: { ...node.position }, positions: Object.fromEntries(moving.map((item) => [item.id, { ...item.position }])) };
              setSelection([]); setNodes((current) => current.map((item) => ({ ...item, selected: false })));
            }
          }}
          onNodeDrag={(_event, node) => {
            const drag = topicDrag.current;
            if (node.type !== 'topic' || !drag) return;
            const delta = { x: node.position.x - drag.start.x, y: node.position.y - drag.start.y };
            setNodes((current) => current.map((item) => drag.positions[item.id] ? { ...item, position: { x: drag.positions[item.id].x + delta.x, y: drag.positions[item.id].y + delta.y } } : item));
          }}
          onNodeDragStop={(_event, node, moved) => {
            const drag = topicDrag.current;
            if (node.type === 'topic' && drag) {
              topicDrag.current = undefined;
              void topicOperation({ type: 'topic:move', key: drag.key, ids: [...visibleIds], delta: { x: node.position.x - drag.start.x, y: node.position.y - drag.start.y }, sizes: { ...cardSizes.current } }).finally(() => { dragging.current = false; setSizeRevision((value) => value + 1); });
              return;
            }
            dragging.current = false;
            if (node.type === 'group') {
              const original = workspace.groups[node.id];
              if (original) void act({ type: 'group:move', id: node.id, position: node.position, delta: { x: node.position.x - original.position.x, y: node.position.y - original.position.y } });
            } else void act({ type: 'pages:move', positions: Object.fromEntries(moved.filter((item) => item.type === 'page').map((item) => [item.id, item.position])) });
          }}
          onNodeDoubleClick={(_event, node) => { if (!relationMode && node.type === 'page') openPage(node.id); }}
          selectionOnDrag panOnDrag={[1, 2]} multiSelectionKeyCode={['Control', 'Meta']} selectionMode={SelectionMode.Partial}
          minZoom={0.15} maxZoom={2.2} deleteKeyCode={null} fitView fitViewOptions={{ padding: 0.3, maxZoom: 0.9 }}>
          {appearance.background !== 'none' && <Background variant={appearance.background === 'lines' ? BackgroundVariant.Lines : BackgroundVariant.Dots} gap={24} size={1} color="var(--grid)" />}
          <Controls showInteractive={false} position="bottom-left" />
          {appearance.minimap && pages.length > 10 && <MiniMap pannable zoomable nodeColor={(node) => node.type === 'topic' ? 'transparent' : node.type === 'group' ? 'var(--accent-soft)' : 'var(--accent)'} maskColor="var(--minimap-mask)" />}
        </ReactFlow>
        {relationMode && <div className="mode-banner">{relationSourceId ? '再点击一个网页，建立关联' : '点击作为起点的网页'}<button onClick={() => { setRelationMode(false); setRelationSourceId(undefined); }}>取消</button></div>}
        {!visiblePages.length && <div className="empty-state"><div className="empty-orbit"><span /></div><h2>{selectedDrill && !scopePages.length ? '问题已留下，开始寻找线索' : scopePages.length ? '这里还没有匹配的网页' : '从一个问题，走向新的线索'}</h2><p>{filter === 'all' && !selectedDrillId && scopePages.some((page) => page.status === 'closed') ? '当前画布只展示正在浏览的网页；已收起的路径在左侧单独查看。' : scopePages.length ? '试试其他关键词，或清除网页筛选。' : selectedDrill ? '从浏览器地址栏打开网址或搜索问题。需要继续这个问题时，点击“接入下一次探索”。' : '打开网页，探索路径会自动出现。关闭后暂存，随时回来继续。'}</p>{scopePages.length > 0 && <button className="secondary" onClick={() => { setFilter(filter === 'all' ? 'closed' : 'all'); setQuery(''); }}>{filter === 'all' ? '查看已收起' : '查看当前浏览'}</button>}</div>}
        {(query || filter !== 'all') && visiblePages.length > 0 && <ResultsPanel key={`${filter}:${query}`} pages={visiblePages}
          selection={selection} searching={!!query} onFit={() => fit()} onFocus={focusCard} onSelect={toggleSelection} />}
        {selectedRelationId && <div className="edge-actions"><span>手动关联</span><button className="secondary danger" onClick={() => { void act({ type: 'relation:delete', id: selectedRelationId }, '关联已移除。'); setSelectedRelationId(undefined); }}>移除连线</button></div>}
        {(selectedPageIds.length > 0 || selectedGroupIds.length > 0) && <div className="selection-bar" role="toolbar" aria-label="批量操作">
          <span>已选 {selectedPageIds.length + selectedGroupIds.length} 项</span>
          {selectedPageIds.length > 0 && <><button onClick={() => savePages(selectedPageIds, true)}>☆ 保留</button><button onClick={() => void reopenMany(selectedPageIds)} disabled={busy}>↗ 打开</button><button onClick={() => closePages(selectedPageIds)}>收起</button><button onClick={createGroup}>▧ 分组</button><button onClick={() => void copyLinks(selectedPageIds)}>复制链接</button>
          {selectedPageIds.length > 1 && <select aria-label="对齐选中卡片" value="" onChange={(event) => void act({ type: 'pages:align', ids: selectedPageIds, mode: event.target.value as AlignMode })}><option value="" disabled>对齐…</option><option value="left">左对齐</option><option value="center">水平居中</option><option value="right">右对齐</option><option value="top">顶部对齐</option><option value="middle">垂直居中</option><option value="bottom">底部对齐</option><option value="distribute-horizontal">水平分布</option><option value="distribute-vertical">垂直分布</option></select>}
          <button className="danger" onClick={() => deletePages(selectedPageIds)}>移除选中节点</button></>}
          {selectedPageIds.length > 0 && <button onClick={() => setCleanupPreset('selection')}>清理选中项…</button>}
          {selectedPageIds.length === 1 && <button onClick={() => setDrillEditor('split')}>分支独立探索</button>}
          {selectedGroupIds.length > 0 && <button onClick={() => selectedGroupIds.forEach(ungroup)}>解散分组</button>}
        </div>}
        {!selection.length && <div className="canvas-hint"><span>拖动框选</span><i /><span>中键 / 右键拖动平移</span><i /><span>双击打开网页</span><i /><span>? 快捷键</span></div>}
      </div>}
    </section>
    {!inspectorDismissed && !relationMode && selectedEntity && <Inspector key={selectedEntity.value.id} entity={selectedEntity} selectionCount={selection.length}
      onSave={saveEntity} onOpenPage={openPage} onDeleteGroup={ungroup} onClose={() => setInspectorDismissed(true)}
      onClosePage={closePage} onDeletePage={deletePage} onSavePage={savePage}
      retentionLabel={selectedEntity?.kind === 'page' ? explainRetention(retention.get(selectedEntity.value.id) ?? []) : undefined} />}
    {notice && <div className="toast" role="status">{notice}<button aria-label="关闭提示" onClick={() => setNotice('')}>×</button></div>}
    {drillEditor && <DrillDialog drill={drillEditor === 'edit' || drillEditor === 'delete' ? selectedDrill : undefined} deleting={drillEditor === 'delete'} pageCount={scopePages.length} splitting={drillEditor === 'split'} onClose={() => setDrillEditor(undefined)} onSave={async (question, summary) => {
      let response;
      if (drillEditor === 'delete' && selectedDrill) { response = await send({ type: 'drill:delete', id: selectedDrill.id }); if (response.ok) { selectDrill(undefined); flash('已删除整条探索，可通过撤销恢复。'); } }
      else if (drillEditor === 'edit' && selectedDrill) response = await send({ type: 'drill:update', id: selectedDrill.id, question, summary });
      else if (drillEditor === 'split' && selectedPageIds[0]) response = await send({ type: 'drill:split', pageId: selectedPageIds[0], question });
      else {
        response = await send({ type: 'drill:create', question, summary });
        if (response.ok && response.drillId) {
          selectDrill(response.drillId);
        }
      }
      if (response.ok) { const latest = await send({ type: 'workspace:get' }); if (latest.ok && latest.workspace) installWorkspace(migrateWorkspace(latest.workspace)); }
      return response;
    }} />}
    {researchOpen && <ResearchPanel tracks={selectedDrillId ? tracks.filter((track) => track.id === selectedDrillId) : tracks} workspace={workspace} onClose={() => setResearchOpen(false)} onSelect={selectDrill} onEdit={(id) => { selectDrill(id); setDrillEditor('edit'); }} onArchive={(id) => act({ type: 'drill:update', id, archived: true }, '已归档，问题、证据和路径仍保留。')} onOrganize={organize} onApplyDraft={applyDraft} />}
    {topicEditor && <TopicDialog title={topicEditor.title} assigning={!!topicEditor.drillId} options={tracks.map((track) => track.topic)} onClose={() => setTopicEditor(undefined)} onSave={(title) => topicOperation(topicEditor.drillId ? { type: 'drill:topic', id: topicEditor.drillId, title, sizes: { ...cardSizes.current } } : { type: 'topic:rename', key: topicEditor.key!, title, sizes: { ...cardSizes.current } })} />}
    {topicDelete && <TopicDeleteDialog title={topicDelete.title} count={topicMembers.length} drillCount={topicTracks.length} hiddenCount={topicMembers.filter(page => !visibleIds.has(page.id)).length} openCount={topicMembers.filter(page => page.status === 'open').length} protectedCount={topicMembers.filter(page => researched.has(page.id)).length} onClose={() => setTopicDelete(undefined)} onConfirm={async (mode) => { const response = await topicOperation({ type: mode === 'delete' ? 'topic:delete' : 'topic:dissolve', key: topicDelete.key, expectedRevision: topicDelete.revision }); if (response.ok && mode === 'delete' && selectedDrillId && topicTracks.some(track => track.id === selectedDrillId)) selectDrill(); return response; }} />}
    {appearanceOpen && <AppearanceDialog value={appearance} onChange={updateAppearance} onClose={() => setAppearanceOpen(false)} saveError={appearanceError} recording={workspace.recording} onRecordingChange={(patch) => send({ type: 'recording:update', patch })} onRequestConsent={() => { setAppearanceOpen(false); setConsentOpen(true); }} />}
    {(workspace.recording.consent === 'pending' || consentOpen) && <RecordingConsentDialog onChoose={chooseRecording} />}
    {cleanupPreset && <CleanupDialog workspace={workspace} initialPreset={cleanupPreset} viewIds={[...visibleIds]} selectionIds={selectedPageIds}
      onClose={() => setCleanupPreset(undefined)} onRun={runCleanup} onExport={download} />}
    {menu && menuPage && <div className="context-menu" style={{ left: menu.x, top: menu.y }} role="menu"><button onClick={() => openPage(menu.id)}>{menuPage.status === 'open' ? '前往网页' : '重新打开'}</button><button onClick={() => savePage(menu.id, !isStarred(menuPage))}>{isStarred(menuPage) ? '取消主动保留' : '保留网页'}</button><button onClick={() => void copyLinks([menu.id])}>复制链接</button>{menuPage.status === 'open' && <button onClick={() => closePage(menu.id)}>关闭标签页</button>}<button className="danger" onClick={() => deletePage(menu.id)}>移除记录（可撤销）</button></div>}
    {sessionFormOpen && <div className="modal-backdrop" onClick={() => setSessionFormOpen(false)}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="session-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === 'Escape') setSessionFormOpen(false); }}><button className="dialog-close" aria-label="关闭对话框" onClick={() => setSessionFormOpen(false)}>×</button><span className="eyebrow">保存阶段</span><h2 id="session-title">为这次探索留一个起点</h2><p>保存{selectedPageIds.length ? `选中的 ${selectedPageIds.length}` : `当前视图的 ${visiblePages.length}`} 个网页，以及笔记、分组和关联。下次恢复时会合并到画布。</p><form onSubmit={(event) => { event.preventDefault(); void act({ type: 'session:save', title: sessionName, ids: selectedPageIds.length ? selectedPageIds : visiblePages.map((page) => page.id) }, '研究会话已保存。').then((ok) => { if (ok) { setSessionFormOpen(false); setSessionName(''); } }); }}><label className="field"><span>会话名称</span><input autoFocus maxLength={100} value={sessionName} onChange={(event) => setSessionName(event.target.value)} placeholder="例如：画布浏览器 · 第一轮调研" required /></label><button className="primary wide" type="submit">保存研究会话</button></form></section></div>}
    {helpOpen && <div className="modal-backdrop" onClick={() => setHelpOpen(false)}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="help-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === 'Escape') setHelpOpen(false); }}><button autoFocus className="dialog-close" aria-label="关闭帮助" onClick={() => setHelpOpen(false)}>×</button><span className="eyebrow">使用说明</span><h2 id="help-title">探索可以发散，线索不会散落</h2><p>一个问题是一条 drill。网页跳转会留下步骤和分支，关闭标签页后路径置灰暂存；主动清理才移除记录。</p><p>地址栏开始新探索，链接跳转延续当前路径。可把分支独立探索，也可合并问题。“收起”关闭标签页；“移除”同时移除记录。最近 20 次节点移除可撤销。保存会话可以留住一个阶段的完整资料。</p><dl className="shortcuts"><dt>搜索网页</dt><dd>Ctrl / ⌘ F</dd><dt>全选当前视图</dt><dd>Ctrl / ⌘ A</dd><dt>撤销节点移除</dt><dd>Ctrl / ⌘ Z</dd><dt>创建分组</dt><dd>G</dd><dt>适应选中 / 全部</dt><dd>F</dd><dt>移除选中内容</dt><dd>Delete</dd><dt>退出当前操作</dt><dd>Esc</dd></dl>{!isExtension && <p className="help-note">当前是交互预览，所有操作使用示例数据。要跟踪真实网页，请在 Edge 扩展页加载项目的 dist 文件夹。</p>}</section></div>}
  </main>;
}
export default function App() { return <ReactFlowProvider><CanvasApp /></ReactFlowProvider>; }
