import type { PageNode, Workspace } from './types';

export type ResearchTrack = { id: string; title: string; topic: string; topicKey: string; topicSource: 'manual' | 'group' | 'tag' | 'question' | 'default'; pages: PageNode[]; roots: number; branches: number; sources: number; evidence: number; open: number; suggestions: string[]; canArchive: boolean };
export function researchTracks(workspace: Workspace): ResearchTrack[] {
  const pagesByDrill = new Map<string, PageNode[]>();
  const groupByPage = new Map<string, string>();
  for (const group of Object.values(workspace.groups)) for (const id of group.memberIds) if (!groupByPage.has(id) && group.title.trim()) groupByPage.set(id, group.title.trim());
  for (const page of Object.values(workspace.pages)) {
    const id = page.drillId ?? page.id;
    const list = pagesByDrill.get(id) ?? []; list.push(page); pagesByDrill.set(id, list);
  }
  return Object.values(workspace.drills).map((drill) => {
    const pages = pagesByDrill.get(drill.id) ?? [], labels = new Map<string, number>();
    const children = new Map<string, number>(), hosts = new Set<string>();
    let roots = 0, evidence = 0, open = 0;
    for (const page of pages) {
      const label = groupByPage.get(page.id);
      for (const tag of label ? [label] : page.tags.map((tag) => tag.trim()).filter(Boolean)) labels.set(tag, (labels.get(tag) ?? 0) + 1);
      if (page.openerNodeId && workspace.pages[page.openerNodeId]?.drillId === drill.id) children.set(page.openerNodeId, (children.get(page.openerNodeId) ?? 0) + 1); else roots++;
      try { const url = new URL(page.url); if (url.protocol === 'http:' || url.protocol === 'https:') hosts.add(url.hostname.replace(/^www\./, '')); } catch { /* Invalid historical records are not sources. */ }
      if (page.note.trim()) evidence++;
      if (page.status === 'open') open++;
    }
    const root = pages.find((page) => !page.openerNodeId || workspace.pages[page.openerNodeId]?.drillId !== drill.id) ?? pages[0];
    const title = drill.question.trim() || (root?.title ? `待命名 · ${root.title}` : '待命名探索');
    const label = [...labels].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
    const topicSource = drill.topic?.trim() ? 'manual' : label ? (pages.some((page) => groupByPage.get(page.id) === label) ? 'group' : 'tag') : drill.question.trim() ? 'question' : 'default';
    const topic = drill.topic?.trim() || label || drill.question.trim() || '待整理主题';
    // Shared explicit labels can cluster separate questions without merging their histories.
    const explicit = drill.topic?.trim() || label;
    const topicKey = explicit ? `label:${explicit.toLocaleLowerCase()}` : `question:${drill.id}`;
    const branches = [...children.values()].filter((count) => count > 1).length;
    const suggestions: string[] = [];
    if (!drill.question.trim()) suggestions.push('给这条探索补一个起始问题，明确要回答什么。');
    if (pages.length && !evidence) suggestions.push('挑选关键网页，记录它支持或反驳了什么。');
    if (pages.length > 1 && hosts.size < 2) suggestions.push('目前只有一个网站来源，可以找第二个来源交叉核对。');
    if (branches) suggestions.push('存在并行分支，比较各分支的证据、差异和未解问题。');
    if (evidence && !drill.summary.trim()) suggestions.push('已有笔记，可以整理阶段结论，并标出仍缺的证据。');
    const canArchive = !!pages.length && !open && !!drill.summary.trim() && !drill.archived;
    if (canArchive) suggestions.push('标签页已关闭且有阶段结论，可以考虑归档；关闭不代表研究已完成。');
    return { id: drill.id, title, topic, topicKey, topicSource, pages, roots, branches, sources: hosts.size, evidence, open, suggestions, canArchive };
  });
}
