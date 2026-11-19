import { emptyWorkspace, type Workspace } from '../../src/types';

export function largeClosedWorkspace(): Workspace {
  const workspace = emptyWorkspace('granted');
  for (let index = 0; index < 2212; index++) {
    const id = `fixture_${index}`;
    workspace.pages[id] = {
      id, kind: 'page', title: `模拟历史网页 ${index + 1}`,
      url: index === 0 ? '' : index === 1 ? 'not a valid url' : `https://example.com/research/${index}`,
      status: index < 2200 ? 'closed' : 'open', saved: true, saveSource: 'legacy',
      note: index === 10 ? '需要保留的研究笔记' : '', tags: index === 11 ? ['证据'] : [],
      position: { x: (index % 40) * 310, y: Math.floor(index / 40) * 190 },
      manuallyPositioned: false, createdAt: 1, updatedAt: 1,
    };
  }
  workspace.groups.fixture_group = { id: 'fixture_group', kind: 'group', title: '保留这个分组',
    position: { x: 3680, y: -60 }, width: 340, height: 240, memberIds: ['fixture_12'],
    note: '', tags: [], createdAt: 1, updatedAt: 1 };
  workspace.relations.fixture_link = { id: 'fixture_link', sourceId: 'fixture_13', targetId: 'fixture_14', createdAt: 1 };
  return workspace;
}
