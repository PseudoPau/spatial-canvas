import type { PageNode, Workspace } from './types';

export type ResearchTrack = { id: string; title: string; topic: string; topicKey: string; topicSource: 'manual' | 'group' | 'tag' | 'keyword' | 'question' | 'default'; pages: PageNode[]; roots: number; branches: number; sources: number; evidence: number; open: number; suggestions: string[]; canArchive: boolean };

const keywordStopwords = new Set(['网页', '页面', '研究', '问题', '方法', '数据', '关于', '如何', '为什么', '什么', '了解', '进行', '相关', '一个', '这个', '以及', '可以', '是否', 'the', 'and', 'for', 'with', 'from', 'about', 'research', 'study']);
function keywordTokens(text: string): string[] {
  const tokens: string[] = [];
  for (const chunk of text.match(/[\u4e00-\u9fff]{2,}|[A-Za-z][A-Za-z0-9_-]{2,}/g) ?? []) {
    if (/^[A-Za-z]/.test(chunk)) { const token = chunk.toLocaleLowerCase(); if (!keywordStopwords.has(token)) tokens.push(token); continue; }
    if (chunk.length <= 8 && !keywordStopwords.has(chunk)) tokens.push(chunk);
    for (let size = 2; size <= 4; size++) for (let index = 0; index + size <= chunk.length; index++) {
      const token = chunk.slice(index, index + size);
      if (!keywordStopwords.has(token)) tokens.push(token);
    }
  }
  return [...new Set(tokens)];
}
export function researchTracks(workspace: Workspace): ResearchTrack[] {
  const pagesByDrill = new Map<string, PageNode[]>();
  const groupByPage = new Map<string, string>();
  for (const group of Object.values(workspace.groups)) for (const id of group.memberIds ?? []) if (!groupByPage.has(id) && typeof group.title === 'string' && group.title.trim()) groupByPage.set(id, group.title.trim());
  for (const page of Object.values(workspace.pages)) {
    const id = page.drillId ?? page.id;
    const list = pagesByDrill.get(id) ?? []; list.push(page); pagesByDrill.set(id, list);
  }
  const drills = Object.values(workspace.drills);
  const keywordDrills = new Map<string, Set<string>>();
  const drillTokens = new Map<string, string[]>();
  for (const drill of drills) {
    const pages = pagesByDrill.get(drill.id) ?? [];
    const tokens = keywordTokens(pages.map((page) => page.title).join(' '));
    drillTokens.set(drill.id, tokens);
    for (const token of tokens) { const ids = keywordDrills.get(token) ?? new Set<string>(); ids.add(drill.id); keywordDrills.set(token, ids); }
  }
  return drills.map((drill) => {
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
    const keyword = [...(drillTokens.get(drill.id) ?? [])]
      .filter((token) => (keywordDrills.get(token)?.size ?? 0) > 1)
      .sort((a, b) => (keywordDrills.get(b)?.size ?? 0) - (keywordDrills.get(a)?.size ?? 0) || b.length - a.length || a.localeCompare(b))[0];
    const candidateTopic = drill.topicId ? workspace.topics?.[drill.topicId] : undefined;
    // Keep hand-edited legacy records compatible: if the display field changed without
    // updating the entity, treat it as a new explicit assignment until the UI saves it.
    const stableTopic = candidateTopic && (!drill.topic?.trim() || drill.topic.trim() === candidateTopic.title.trim()) ? candidateTopic : undefined;
    const topicSource = stableTopic ? (stableTopic.source === 'manual' ? 'manual' : stableTopic.source === 'auto' ? 'keyword' : 'default') : drill.topic?.trim() ? 'manual' : label ? (pages.some((page) => groupByPage.get(page.id) === label) ? 'group' : 'tag') : keyword ? 'keyword' : drill.question.trim() ? 'question' : 'default';
    const topic = stableTopic?.title || (drill.topicSuppressed ? '未整理主题' : drill.topic?.trim() || label || keyword || drill.question.trim() || '待整理主题');
    // Shared explicit labels can cluster separate questions without merging their histories.
    const explicit = drill.topic?.trim() || label;
    const topicKey = stableTopic ? (stableTopic.id.startsWith('projection:') ? stableTopic.id.slice(11) : `topic:${stableTopic.id}`) : explicit ? `label:${explicit.toLocaleLowerCase()}` : keyword ? `keyword:${keyword.toLocaleLowerCase()}` : `question:${drill.id}`;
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
