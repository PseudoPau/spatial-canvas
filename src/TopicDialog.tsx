import { useEffect, useRef, useState } from 'react';
import type { RuntimeResponse } from './types';
export default function TopicDialog({ title, assigning, options, onSave, onClose }: { title: string; assigning: boolean; options: string[]; onSave: (title: string) => Promise<RuntimeResponse>; onClose: () => void }) {
  const [value, setValue] = useState(title), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { const previous = document.activeElement as HTMLElement | null; ref.current?.querySelector('input')?.select(); return () => previous?.focus(); }, []);
  return <div className="modal-backdrop" onClick={() => { if (!busy) onClose(); }}><section ref={ref} className="dialog" role="dialog" aria-modal="true" aria-labelledby="topic-dialog-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
    if (event.key === 'Escape' && !busy) onClose();
    if (event.key !== 'Tab') return;
    const controls = Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)') ?? []);
    if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
  }}>
    <button className="dialog-close" onClick={onClose} disabled={busy} aria-label="关闭主题编辑">×</button>
    <span className="eyebrow">ORGANIZE YOUR QUESTIONS</span><h2 id="topic-dialog-title">{assigning ? '把这个问题放到哪个主题？' : '编辑主题名称'}</h2>
    <p>{assigning ? '选择已有主题，或输入一个新名称。整个问题及其浏览分支会一起归入该主题。' : '修改此容器中所有问题的主题名称。使用已有名称时，会合并到同一个主题容器。'}</p>
    <form onSubmit={(event) => { event.preventDefault(); setBusy(true); void onSave(value).then((response) => { if (response.ok) onClose(); else setError(response.error); }).catch((error: unknown) => setError(error instanceof Error ? error.message : '保存失败')).finally(() => setBusy(false)); }}>
      <label className="field"><span>主题名称</span><input autoFocus required maxLength={80} list="topic-options" value={value} onChange={(event) => setValue(event.target.value)} disabled={busy} /></label><datalist id="topic-options">{[...new Set(options)].map((option) => <option key={option} value={option} />)}</datalist>
      {error && <p role="alert">{error}</p>}<button className="primary wide" disabled={busy || !value.trim()}>{busy ? '正在保存…' : '保存主题'}</button>
    </form>
  </section></div>;
}
