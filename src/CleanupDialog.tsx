import { useEffect, useMemo, useRef, useState } from 'react';
import type { CleanupOptions, CleanupPlan, RuntimeResponse, Workspace } from './types';
import { planCleanup } from './cleanup';
import { getPageHost } from './pageDisplay';

export type CleanupPreset = 'safe' | 'closed' | 'selection' | 'view' | 'duplicates' | 'invalid' | 'all';
const presets: { id: CleanupPreset; title: string; detail: string }[] = [
  { id: 'safe', title: '清理闲置记录', detail: '已关闭且没有研究内容' },
  { id: 'closed', title: '删除全部已关闭内容', detail: '危险操作：包含笔记、标签与主动保留' },
  { id: 'selection', title: '清理选中项', detail: '使用列表勾选或画布框选' },
  { id: 'view', title: '清理当前视图', detail: '沿用当前搜索与分组范围' },
  { id: 'duplicates', title: '清理重复网址', detail: '同一探索内的孤立重复记录' },
  { id: 'invalid', title: '清理无效网址', detail: '空网址及非 HTTP/HTTPS 记录' },
  { id: 'all', title: '清空画布', detail: '移除全部网页和分组' },
];
function defaults(preset: CleanupPreset): CleanupOptions {
  return {
    scope: preset === 'selection' ? 'selection' : preset === 'view' ? 'view' : 'workspace',
    target: preset === 'duplicates' || preset === 'invalid' ? preset : 'all',
    status: preset === 'safe' || preset === 'closed' ? 'closed' : 'all',
    preserveResearch: preset !== 'all' && preset !== 'closed',
    preserveStarred: preset !== 'all' && preset !== 'closed', closeTabs: false,
  };
}

type Props = {
  workspace: Workspace;
  viewIds: string[];
  selectionIds: string[];
  initialPreset: CleanupPreset;
  onClose: () => void;
  onRun: (options: CleanupOptions, plan: CleanupPlan) => Promise<RuntimeResponse>;
  onExport: () => void;
};

export default function CleanupDialog({ workspace, viewIds, selectionIds, initialPreset, onClose, onRun, onExport }: Props) {
  const [preset, setPreset] = useState(initialPreset);
  const [settings, setSettings] = useState(() => defaults(initialPreset));
  const [excluded, setExcluded] = useState<string[]>([]);
  const [previewPage, setPreviewPage] = useState(0);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState(workspace);
  const dialog = useRef<HTMLElement>(null);
  const options = useMemo(() => ({ ...settings, ids: settings.scope === 'selection' ? selectionIds : settings.scope === 'view' ? viewIds : undefined }), [settings, selectionIds, viewIds]);
  const preview = useMemo(() => planCleanup(snapshot, options), [snapshot, options]);
  const plan = useMemo(() => planCleanup(snapshot, { ...options, excludeIds: excluded }), [snapshot, options, excluded]);
  const stale = (workspace.revision ?? 0) !== plan.revision;
  const pageCount = Math.max(1, Math.ceil(preview.ids.length / 30));
  const page = Math.min(previewPage, pageCount - 1);
  const shown = preview.ids.slice(page * 30, (page + 1) * 30);
  const canRun = plan.ids.length + plan.groupCount + plan.sessionCount > 0;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => previous?.focus();
  }, []);
  const changePreset = (next: CleanupPreset) => { setPreset(next); setSettings(defaults(next)); setExcluded([]); setPreviewPage(0); setError(''); };
  const run = async () => {
    setWorking(true); setError('');
    try {
      const response = await onRun({ ...options, excludeIds: excluded }, plan);
      if (response.ok) onClose(); else setError(response.error);
    } catch (failure) { setError(failure instanceof Error ? failure.message : '清理失败，请重试。'); }
    finally { setWorking(false); }
  };

  return <div className="modal-backdrop" onClick={() => { if (!working) onClose(); }}>
    <section ref={dialog} tabIndex={-1} className="dialog cleanup-dialog" role="dialog" aria-modal="true" aria-labelledby="cleanup-title"
      onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
        if (event.key === 'Escape' && !working) onClose();
        if (event.key !== 'Tab') return;
        const focusable = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)') ?? []);
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}>
      <button className="dialog-close" disabled={working} aria-label="关闭清理面板" onClick={onClose}>×</button>
      <span className="eyebrow">整理研究空间</span><h2 id="cleanup-title">清理画布</h2>
      <p>关闭状态和保留价值分别判断。选择范围、保护条件，再检查将要移除的内容。</p>
      <div className="cleanup-presets">{presets.map((item) => <button key={item.id} disabled={working || (item.id === 'selection' && !selectionIds.length)}
        className={preset === item.id ? 'active' : ''} aria-pressed={preset === item.id} onClick={() => changePreset(item.id)}><strong>{item.title}</strong><small>{item.detail}</small></button>)}</div>
      <fieldset disabled={working} className="cleanup-settings">
        <legend>筛选和保护</legend>
        <label>状态<select aria-label="清理状态" value={settings.status} onChange={(event) => setSettings({ ...settings, status: event.target.value as CleanupOptions['status'] })}><option value="all">全部状态</option><option value="closed">仅已关闭</option><option value="open">仅打开中</option></select></label>
        <label>最近使用<select aria-label="最近使用时间" value={settings.olderThanDays ?? 0} onChange={(event) => setSettings({ ...settings, olderThanDays: Number(event.target.value) })}><option value={0}>不限时间</option><option value={7}>超过 7 天</option><option value={30}>超过 30 天</option><option value={90}>超过 90 天</option></select></label>
        <label className="cleanup-domain">网站<input aria-label="清理网站" value={settings.domain ?? ''} onChange={(event) => setSettings({ ...settings, domain: event.target.value })} placeholder="不限，或填写 example.com" /></label>
        <label className="cleanup-check"><input type="checkbox" checked={settings.preserveResearch} onChange={(event) => setSettings({ ...settings, preserveResearch: event.target.checked })} />保护研究内容<span>有笔记、标签、分组或手动关联的节点</span></label>
        <label className="cleanup-check"><input type="checkbox" checked={settings.preserveStarred} onChange={(event) => setSettings({ ...settings, preserveStarred: event.target.checked })} />保护主动星标<span>旧版自动保留和撤销恢复不算主动星标</span></label>
        <label className="cleanup-check"><input type="checkbox" checked={settings.closeTabs} onChange={(event) => setSettings({ ...settings, closeTabs: event.target.checked })} />同时关闭对应标签页<span>不勾选则只移出画布，网页仍可继续浏览</span></label>
        {preset === 'all' && <label className="cleanup-check"><input type="checkbox" checked={!!settings.clearSessions} onChange={(event) => setSettings({ ...settings, clearSessions: event.target.checked })} />同时移除研究会话<span>仅在不限状态、网站和时间时生效</span></label>}
      </fieldset>
      {preset === 'duplicates' && <p className="cleanup-explanation">只比较同一探索内没有来源和后续路径的孤立节点，按完整网址保留一份；路径中的重复访问和不同探索中的同一网址不会被合并。</p>}
      <div className="cleanup-summary" aria-live="polite"><strong>将移除 {plan.ids.length} 个网页</strong><span>保护 {plan.protectedResearchCount} 个已整理节点 · {plan.protectedStarredCount} 个主动保留节点</span>
        <span>{plan.openCount ? settings.closeTabs ? `同时关闭 ${plan.openCount} 个标签页` : `${plan.openCount} 个标签页继续打开；跳转网址或重启浏览器后会重新捕获` : '不影响打开中的标签页'}</span>
        <span>移除 {plan.groupCount} 个分组 · {plan.sessionCount} 个研究会话 · 整批可撤销</span></div>
      <div className="cleanup-preview" aria-label="待清理网页">
        <div className="cleanup-preview-head"><span>取消勾选可排除个别网页</span><span>{preview.ids.length ? `${page * 30 + 1}–${Math.min((page + 1) * 30, preview.ids.length)} / ${preview.ids.length}` : '没有符合条件的网页'}</span></div>
        {shown.map((id) => { const item = snapshot.pages[id]; return <label key={id}><input type="checkbox" disabled={working} checked={!excluded.includes(id)}
          onChange={(event) => setExcluded((current) => event.target.checked ? current.filter((value) => value !== id) : [...current, id])} /><span>{item.title || '未命名网页'}<small>{getPageHost(item.url)} · {item.status === 'open' ? '打开中' : '已关闭'}</small></span></label>; })}
        {pageCount > 1 && <div className="cleanup-pager"><button disabled={working || page === 0} onClick={() => setPreviewPage(page - 1)}>上一页</button><button disabled={working || page === pageCount - 1} onClick={() => setPreviewPage(page + 1)}>下一页</button></div>}
      </div>
      {!!plan.protectedItems.length && <details className="cleanup-protected"><summary>查看 {plan.protectedItems.length} 个受保护网页及原因</summary><div>{plan.protectedItems.slice(0, 30).map(({ id, reasons }) => { const item = snapshot.pages[id]; return item ? <p key={id}><strong>{item.title || '未命名网页'}</strong><small>{reasons.map((reason) => ({ 'Has a note': '有笔记', 'Has tags': '有标签', 'In a group': '已分组', 'Has a manual relationship': '有手动关联', 'Saved by you': '主动保留' } as Record<string, string>)[reason] ?? reason).join(' · ')}</small></p> : null; })}</div></details>}
      {(stale || error) && <p className="cleanup-explanation">{stale && '数据已变化，确认最新范围后再执行。'} <button disabled={working} onClick={() => { setSnapshot(workspace); setExcluded([]); setPreviewPage(0); setError(''); }}>刷新预览</button></p>}
      {error && <p role="alert">{error}</p>}
      <div className="cleanup-footer"><button className="secondary" onClick={onExport} disabled={working}>导出备份</button><button className="secondary" onClick={onClose} disabled={working}>取消</button>
        <button className={`primary ${!settings.preserveResearch ? 'cleanup-destructive' : ''}`} disabled={working || !canRun || stale} onClick={() => void run()}>{working ? '正在清理…' : `执行清理（${plan.ids.length} 个网页）`}</button></div>
    </section>
  </div>;
}
