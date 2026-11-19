import { useEffect, useRef, useState } from 'react';
import type { ResearchTrack } from './research';
import type { Workspace } from './types';

export type DraftPatch = { title?: string; topic?: string; summary?: string };

function localDraft(track: ResearchTrack, workspace: Workspace): DraftPatch {
  const drill = workspace.drills[track.id];
  return {
    title: track.title.startsWith('待命名') ? `${track.topic}：研究路径` : track.title,
    topic: track.topic,
    summary: drill?.summary?.trim() || (track.pages.length ? `这条路径包含 ${track.pages.length} 个步骤、${track.branches} 处分叉和 ${track.sources} 个网站，可继续比较分支证据并整理阶段结论。` : '资料还不足以生成路径摘要。'),
  };
}

export default function ResearchPanel({ tracks, workspace, onClose, onSelect, onEdit, onArchive, onOrganize, onApplyDraft }: {
  tracks: ResearchTrack[]; workspace: Workspace; onClose: () => void; onSelect: (id: string) => void;
  onEdit: (id: string) => void; onArchive: (id: string) => Promise<boolean>; onOrganize: (includeManual: boolean) => Promise<void>; onApplyDraft: (id: string, patch: DraftPatch) => Promise<boolean>;
}) {
  const panel = useRef<HTMLElement>(null), [includeManual, setIncludeManual] = useState(false), [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(20), [query, setQuery] = useState('');
  const [draftId, setDraftId] = useState<string>(), [draft, setDraft] = useState<DraftPatch>();
  useEffect(() => { const previous = document.activeElement as HTMLElement | null; panel.current?.querySelector('button')?.focus(); return () => previous?.focus(); }, []);
  const matching = tracks.filter((track) => `${track.title} ${track.topic}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  return <div className="modal-backdrop" onClick={() => { if (!busy) onClose(); }}><section className="dialog research-panel" ref={panel} role="dialog" aria-modal="true" aria-labelledby="research-panel-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
    if (event.key === 'Escape' && !busy) onClose();
    if (event.key !== 'Tab') return;
    const controls = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)') ?? []);
    if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
  }}>
    <button className="dialog-close" aria-label="关闭研究脉络" disabled={busy} onClick={onClose}>×</button>
    <span className="eyebrow">研究结构</span><h2 id="research-panel-title">研究脉络与下一步</h2>
    <p>从问题出发，沿分支找证据，再比较并形成结论。以下建议依据本机的问题、标签、笔记和浏览路径，不会自动判定研究完成。</p>
    <div className="research-pipeline" aria-label="研究流程"><span>提出问题</span><b>→</b><span>并行探索</span><b>→</b><span>记录证据</span><b>→</b><span>比较与结论</span><b>→</b><span>复盘 / 归档</span></div>
    <div className="research-layout"><div><strong>全画布按主题聚簇</strong><p>相同分组名或标签放在一起；其余按起始问题分开。每个问题保留独立路径，不改变清理保护。</p></div><label><input type="checkbox" checked={includeManual} onChange={(event) => setIncludeManual(event.target.checked)} />包括手动摆放的节点</label><button className="primary" disabled={busy || !Object.keys(workspace.pages).length} onClick={() => { setBusy(true); void onOrganize(includeManual).finally(() => setBusy(false)); }}>{busy ? '正在整理…' : '应用主题布局'}</button></div>
    <label className="field"><span>查找问题或主题</span><input value={query} onChange={(event) => { setQuery(event.target.value); setLimit(20); }} /></label>
    <div className="research-tracks">{matching.slice(0, limit).map((track) => <article key={track.id}>
      <div className="research-track-heading"><div><small>主题 · {track.topic}</small><h3>{track.title}</h3></div><button disabled={busy} onClick={() => { onSelect(track.id); onClose(); }}>查看路径</button></div>
      <div className="research-metrics"><span>{track.pages.length} 个步骤</span><span>{track.roots} 个起点</span><span>{track.branches} 处分叉</span><span>{track.sources} 个网站</span><span>{track.evidence} 条笔记</span><span>{track.open} 个打开中</span></div>
      {workspace.drills[track.id]?.summary && <blockquote>{workspace.drills[track.id].summary}</blockquote>}
      <ul>{track.suggestions.map((suggestion) => <li key={suggestion}>{suggestion}</li>)}</ul>
      {!track.suggestions.length && <p>当前没有额外的结构建议，可以继续补充证据或复盘结论。</p>}
      <div className="research-track-actions"><button disabled={busy} onClick={() => { onEdit(track.id); onClose(); }}>编辑问题与结论</button><button disabled={busy} onClick={() => { setDraftId(track.id); setDraft(localDraft(track, workspace)); }}>整理建议</button>{track.canArchive && <button disabled={busy} onClick={() => { setBusy(true); void onArchive(track.id).finally(() => setBusy(false)); }}>采纳建议：归档</button>}</div>
      {draftId === track.id && draft && <section className="ai-draft" aria-label="整理建议"><div className="ai-draft-heading"><div><small>本地建议 · 未调用模型</small><strong>整理草案</strong></div><button onClick={() => setDraftId(undefined)} aria-label="关闭整理建议">×</button></div><p>只修改标题、主题和路径摘要，不改变浏览路径、网页笔记或清理保护。</p><label><span>标题</span><div className="ai-diff"><mark>{track.title || '尚未填写'}</mark><b>→</b><input value={draft.title ?? ''} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></div></label><label><span>主题</span><div className="ai-diff"><mark>{track.topic || '未归类'}</mark><b>→</b><input value={draft.topic ?? ''} onChange={(event) => setDraft({ ...draft, topic: event.target.value })} /></div></label><label><span>摘要</span><div className="ai-diff"><mark>{workspace.drills[track.id]?.summary || '尚未填写'}</mark><b>→</b><textarea value={draft.summary ?? ''} rows={3} onChange={(event) => setDraft({ ...draft, summary: event.target.value })} /></div></label><div className="ai-draft-actions"><button onClick={() => setDraft(localDraft(track, workspace))}>恢复建议</button><button className="primary" disabled={busy} onClick={() => { setBusy(true); void onApplyDraft(track.id, draft).then((ok) => { if (ok) setDraftId(undefined); }).finally(() => setBusy(false)); }}>{busy ? '正在应用…' : '应用整理'}</button></div></section>}
    </article>)}</div>
    {!matching.length && <p>还没有匹配的问题。先从一次浏览探索开始。</p>}
    {matching.length > limit && <button className="secondary wide" onClick={() => setLimit(limit + 20)}>再显示 20 条 · 共 {matching.length} 条</button>}
  </section></div>;
}
