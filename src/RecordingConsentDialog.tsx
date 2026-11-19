import { useEffect, useRef, useState } from 'react';
import type { RuntimeResponse } from './types';

export default function RecordingConsentDialog({ onChoose }: { onChoose: (choice: 'granted' | 'declined') => Promise<RuntimeResponse> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    dialog.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? []);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
  const choose = (choice: 'granted' | 'declined') => { setError(''); setBusy(true); void onChoose(choice).then((response) => { if (!response.ok) setError(response.error); }).catch(() => setError('无法保存选择，请重试。')).finally(() => setBusy(false)); };
  return <div className="modal-backdrop" role="presentation"><section ref={dialog} tabIndex={-1} className="dialog recording-consent" role="dialog" aria-modal="true" aria-labelledby="recording-consent-title">
    <span className="eyebrow">开始之前</span>
    <h2 id="recording-consent-title">要记录你的浏览探索吗？</h2>
    <p>Spatial Canvas 会保存网页地址、标题和页面之间的跳转关系，用来还原一条探索路径。</p>
    <p>它不读取网页正文、Cookie 或表单内容。记录可以随时暂停，也可以排除网站；数据只保存在这台设备上。</p>
    <p><a href="privacy.html" target="_blank" rel="noreferrer">查看隐私说明</a></p>
    {error && <p role="alert">{error}</p>}
    <div className="dialog-actions"><button className="secondary" onClick={() => choose('declined')} disabled={busy}>暂不记录</button><button className="primary" onClick={() => choose('granted')} disabled={busy}>{busy ? '正在保存…' : '开始记录'}</button></div>
  </section></div>;
}
