import { useEffect, useRef, useState } from 'react';
import type { Drill, RuntimeResponse } from './types';

export default function DrillDialog({ drill, splitting, deleting, pageCount = 0, onClose, onSave }: { drill?: Drill; splitting?: boolean; deleting?: boolean; pageCount?: number; onClose: () => void; onSave: (question: string, summary: string) => Promise<RuntimeResponse> }) {
  const [question, setQuestion] = useState(drill?.question ?? '');
  const [summary, setSummary] = useState(drill?.summary ?? '');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => { const previous = document.activeElement as HTMLElement | null; (dialog.current?.querySelector('input') ?? dialog.current?.querySelector('button'))?.focus(); return () => previous?.focus(); }, []);
  return <div className="modal-backdrop" onClick={() => { if (!busy) onClose(); }}><section ref={dialog} className="dialog" role="dialog" aria-modal="true" aria-labelledby="drill-dialog-title" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
    if (event.key === 'Escape' && !busy) onClose();
    if (event.key !== 'Tab') return;
    const elements = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea') ?? []);
    if (event.shiftKey && document.activeElement === elements[0]) { event.preventDefault(); elements.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === elements.at(-1)) { event.preventDefault(); elements[0]?.focus(); }
  }}>
    <button className="dialog-close" disabled={busy} aria-label="关闭探索编辑" onClick={onClose}>×</button>
    <span className="eyebrow">DRILL · 从问题出发</span><h2 id="drill-dialog-title">{deleting ? '删除整条探索' : splitting ? '把这条分支独立探索' : drill ? '记录问题与阶段结论' : '开始新的探索'}</h2>
    <p>{deleting ? `将移除“${drill?.question || '待命名探索'}”的起始问题、阶段结论和 ${pageCount} 个网页记录（包括笔记和关联）。标签页保持打开，研究会话保留；整批可撤销。` : splitting ? '当前节点和后续分支会移入新探索，实际来源仍然保留。' : drill ? '问题可以逐步明确，结论也可以暂时留空。' : '写下想追问的问题。下一次从地址栏开始的探索会接到这里；也可以稍后命名。'}</p>
    <form onSubmit={(event) => { event.preventDefault(); setBusy(true); void onSave(question, summary).then((response) => { if (response.ok) onClose(); else setError(response.error); }).catch((error: unknown) => setError(error instanceof Error ? error.message : '保存失败')).finally(() => setBusy(false)); }}>
      {!deleting && <label className="field"><span>起始问题</span><input maxLength={300} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="我想弄明白什么？" /></label>}
      {!splitting && !deleting && <label className="field"><span>阶段结论 · 可选</span><textarea value={summary} maxLength={20000} onChange={(event) => setSummary(event.target.value)} placeholder="目前知道了什么，还缺什么证据？" /></label>}
      {error && <p role="alert">{error}</p>}<button className={`primary wide ${deleting ? 'cleanup-destructive' : ''}`} disabled={busy} type="submit">{busy ? '正在处理…' : deleting ? `删除探索及 ${pageCount} 个记录` : '保存探索'}</button>
    </form>
  </section></div>;
}
