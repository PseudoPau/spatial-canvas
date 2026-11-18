import { useEffect, useRef, useState } from 'react';
import type { RuntimeResponse } from './types';

export default function TopicDeleteDialog({ title, count, onClose, onConfirm }: { title: string; count: number; onClose: () => void; onConfirm: () => Promise<RuntimeResponse> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.querySelector<HTMLButtonElement>('[data-confirm]')?.focus(); }, []);
  return <div className="modal-backdrop" onClick={() => { if (!busy) onClose(); }}><section ref={ref} className="dialog" role="dialog" aria-modal="true" aria-labelledby="topic-delete-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onClose(); }}>
    <button className="dialog-close" onClick={onClose} disabled={busy} aria-label="关闭删除主题对话框">×</button>
    <span className="eyebrow">删除主题</span><h2 id="topic-delete-title">移除“{title}”？</h2>
    <p>这个主题下的 {count} 个网页节点、浏览路径和相关手动关系会一起移除。操作可以用“撤销移除”恢复。</p>
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions"><button className="secondary" onClick={onClose} disabled={busy}>取消</button><button data-confirm className="primary danger-solid" onClick={() => { setBusy(true); void onConfirm().then((response) => { if (response.ok) onClose(); else setError(response.error); }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : '删除失败')).finally(() => setBusy(false)); }} disabled={busy}>{busy ? '正在移除…' : '移除主题及节点'}</button></div>
  </section></div>;
}
