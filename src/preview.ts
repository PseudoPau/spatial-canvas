import type { Workspace } from './types';
export const previewWorkspace = (): Workspace => {
  const now = Date.now();
  return {
    version: 6,
    topics: {},
    drills: { preview: { id: 'preview', question: '如何让网页探索更有条理？', summary: '', archived: false, createdAt: now, updatedAt: now } },
    tabTrails: {},
    excludedTabs: {},
    undo: [],
    sessions: {},
    recording: { paused: false, excludedDomains: [], consent: 'granted' },
    pages: {
      temporary: {
        id: 'temporary', kind: 'page', drillId: 'preview', url: 'https://example.com/explore', title: '试试关闭网页，暂存这条探索路径',
        position: { x: 120, y: 400 }, manuallyPositioned: false, saved: false, status: 'open', tabId: 3,
        openerNodeId: 'welcome', note: '', tags: [], createdAt: now, updatedAt: now,
      },
      welcome: {
        id: 'welcome', kind: 'page', drillId: 'preview', url: 'https://example.com/research', title: '从一个问题开始探索',
        position: { x: 120, y: 180 }, manuallyPositioned: false, saved: false, status: 'open', tabId: 1,
        note: '研究问题：如何让网页探索更有条理？', tags: ['starting-point'],
        createdAt: now, updatedAt: now,
      },
      branch: {
        id: 'branch', kind: 'page', drillId: 'preview', url: 'https://example.com/idea', title: '一条值得继续的线索',
        position: { x: 470, y: 80 }, manuallyPositioned: false, saved: false, status: 'open', tabId: 2,
        openerNodeId: 'welcome', note: '', tags: ['read'], createdAt: now, updatedAt: now,
      },
      closed: {
        id: 'closed', kind: 'page', drillId: 'preview', url: 'https://example.com/reference', title: '关闭网页后，资料仍然保留',
        position: { x: 470, y: 300 }, manuallyPositioned: true, saved: true, status: 'closed',
        openerNodeId: 'welcome', note: 'The node remains part of the canvas.', tags: [], createdAt: now, updatedAt: now,
      },
    },
    groups: {
      evidence: {
        id: 'evidence', kind: 'group', title: '有价值的资料', position: { x: 430, y: 30 },
        width: 330, height: 430, memberIds: ['branch', 'closed'], note: 'Sources to revisit together.',
        tags: ['evidence'], createdAt: now, updatedAt: now,
      },
    },
    relations: {
      manual_preview: { id: 'manual_preview', sourceId: 'branch', targetId: 'closed', createdAt: now },
    },
  };
};

