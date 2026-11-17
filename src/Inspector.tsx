import { useEffect, useRef, useState } from 'react';
import type { CanvasGroup, EntityPatch, PageNode } from './types';
import { isStarred } from './lifecycle';

type SelectedEntity = { kind: 'page'; value: PageNode } | { kind: 'group'; value: CanvasGroup };
type InspectorProps = {
  entity?: SelectedEntity;
  selectionCount: number;
  onSave: (kind: 'page' | 'group', id: string, patch: EntityPatch) => Promise<boolean>;
  onOpenPage: (id: string) => void;
  onDeleteGroup: (id: string) => void;
  onClosePage: (id: string) => void;
  onDeletePage: (id: string) => void;
  onSavePage: (id: string, saved: boolean) => void;
  retentionLabel?: string;
  onClose: () => void;
};

export default function Inspector({ entity, selectionCount, onSave, onOpenPage, onDeleteGroup, onClosePage, onDeletePage, onSavePage, retentionLabel, onClose }: InspectorProps) {
  const [title, setTitle] = useState(entity?.value.title ?? '');
  const [note, setNote] = useState(entity?.value.note ?? '');
  const [tags, setTags] = useState(entity?.value.tags.join(', ') ?? '');
  const [saveState, setSaveState] = useState('自动保存');
  const pending = useRef<(() => Promise<void>) | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const revision = useRef(0);

  const flush = () => { clearTimeout(timer.current); const operation = pending.current; pending.current = undefined; if (operation) void operation(); };
  useEffect(() => () => { clearTimeout(timer.current); const operation = pending.current; pending.current = undefined; if (operation) void operation(); }, []);
  // A dismissed inspector stays mounted; flush its last edit before it disappears.
  useEffect(() => { if (!entity) flush(); }, [entity]);

  if (!entity) return null;
  const page = entity.kind === 'page' ? entity.value : undefined;
  const update = (next: { title: string; note: string; tags: string }) => {
    setTitle(next.title); setNote(next.note); setTags(next.tags); setSaveState('正在保存…');
    const current = ++revision.current;
    const patch: EntityPatch = { ...(entity.kind === 'group' ? { title: next.title.trim() || '未命名分组' } : {}), note: next.note,
      tags: [...new Set(next.tags.split(/[,，]/).map((tag) => tag.trim().replace(/^#/, '')).filter(Boolean))] };
    const operation = async () => {
      const ok = await onSave(entity.kind, entity.value.id, patch);
      if (current !== revision.current) return;
      setSaveState(ok ? '已保存' : '保存失败，点击重试');
      if (!ok) pending.current = operation;
    };
    pending.current = operation;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 550);
  };

  return <aside className="inspector" aria-label="网页详情">
    <div className="inspector__head"><div><span className="eyebrow">{page ? '网页详情' : '主题分组'}</span><span className="selection-context">{selectionCount > 1 ? `已选 ${selectionCount} 项` : '当前选中'}</span></div><button className="icon-button" onClick={onClose} aria-label="关闭详情">×</button></div>
    {page ? <><h2>{page.title}</h2><button className="source-link" onClick={() => onOpenPage(page.id)} title={page.url}>{page.url}</button><div className="retention-explanation"><span>{page.status === 'open' ? '● 正在浏览' : '○ 已收起'}</span><p>{retentionLabel}</p></div><div className="inspector-page-actions"><button className="primary" onClick={() => { flush(); onOpenPage(page.id); }}>{page.status === 'open' ? '前往网页 ↗' : '重新打开 ↗'}</button><button className="secondary" aria-pressed={isStarred(page)} onClick={() => { flush(); onSavePage(page.id, !isStarred(page)); }}>{isStarred(page) ? '★ 已主动保留' : '☆ 保留'}</button></div></> : <label className="field"><span>分组名称</span><input value={title} onChange={(event) => update({ title: event.target.value, note, tags })} onBlur={flush} /></label>}
    <label className="field note-field"><span>笔记 <small>记下为什么值得留下</small></span><textarea value={note} onChange={(event) => update({ title, note: event.target.value, tags })} onBlur={flush} placeholder="这条线索回答了什么？下一步要看什么？" /></label>
    <label className="field"><span>标签</span><input value={tags} onChange={(event) => update({ title, note, tags: event.target.value })} onBlur={flush} placeholder="调研, 待读, 证据" /><small>用逗号分隔，笔记和标签会自动保留网页</small></label>
    <button className="save-status" onClick={flush}>{saveState}</button>
    <div className="inspector-bottom">{page ? <>{page.status === 'open' && <button className="secondary wide" onClick={() => { flush(); onClosePage(page.id); }}>收起网页</button>}<button className="danger-link" onClick={() => { flush(); onDeletePage(page.id); }}>移除记录与标签页 · 可撤销</button></> : <button className="danger-link" onClick={() => { flush(); onDeleteGroup(entity.value.id); }}>解散分组</button>}</div>
  </aside>;
}
