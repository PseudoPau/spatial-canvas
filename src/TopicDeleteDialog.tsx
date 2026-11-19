import { useRef, useEffect, useState } from 'react';
import type { RuntimeResponse } from './types';

export default function TopicDeleteDialog({ title, count, hiddenCount, openCount, protectedCount, drillCount, onClose, onConfirm }: {
  title: string; count: number; hiddenCount: number; openCount: number; protectedCount: number; drillCount: number;
  onClose: () => void; onConfirm: (mode: 'delete' | 'dissolve') => Promise<RuntimeResponse>;
}) {
  const [mode, setMode] = useState<'delete' | 'dissolve'>('dissolve');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return <div className="modal-backdrop" onClick={() => { if (!busy) onClose(); }}><section ref={ref} tabIndex={-1} className="dialog" role="dialog" aria-modal="true" aria-labelledby="topic-delete-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onClose(); }}>
    <button className="dialog-close" onClick={onClose} disabled={busy} aria-label="关闭主题管理">×</button>
    <h2 id="topic-delete-title">整理“{title}”</h2>
    <p>{drillCount} 条探索 · {count} 个节点，其中 {hiddenCount} 个不在当前视图、{openCount} 个网页打开、{protectedCount} 个有整理内容。</p>
    <label className="cleanup-check"><input type="radio" name="topic-action" checked={mode === 'dissolve'} onChange={() => setMode('dissolve')} disabled={busy} />解散主题，保留内容</label>
    <label className="cleanup-check"><input type="radio" name="topic-action" checked={mode === 'delete'} onChange={() => setMode('delete')} disabled={busy} />删除主题及全部探索和节点</label>
    <p>{mode === 'dissolve' ? '仅解除主题归属，笔记、路径和位置保留。' : '包括隐藏和已整理节点，打开的网页保持不变。'}可以通过撤销恢复。</p>
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions"><button className="secondary" onClick={onClose} disabled={busy}>取消</button><button className={`primary ${mode === 'delete' ? 'danger-solid' : ''}`} onClick={() => { setBusy(true); void onConfirm(mode).then((response) => { if (response.ok) onClose(); else setError(response.error); }).catch((reason: unknown) => setError(String(reason))).finally(() => setBusy(false)); }} disabled={busy}>{busy ? '正在处理…' : mode === 'delete' ? '删除主题及内容' : '解散主题'}</button></div>
  </section></div>;
}
