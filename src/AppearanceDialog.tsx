import { useEffect, useRef, useState } from 'react';
import { defaultAppearance, type Appearance } from './appearance';
import type { RuntimeResponse, Workspace } from './types';

type Props = { value: Appearance; onChange: (value: Appearance) => void; onClose: () => void; saveError: string; recording: Workspace['recording']; onRecordingChange: (patch: Partial<Workspace['recording']>) => Promise<RuntimeResponse>; onRequestConsent: () => void };
export default function AppearanceDialog({ value, onChange, onClose, saveError, recording, onRecordingChange, onRequestConsent }: Props) {
  const [domains, setDomains] = useState(recording.excludedDomains.join('\n'));
  const [recordingMessage, setRecordingMessage] = useState('');
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => previous?.focus();
  }, []);
  const change = (patch: Partial<Appearance>) => onChange({ ...value, ...patch });
  return <div className="modal-backdrop appearance-backdrop" onClick={onClose}>
    <section ref={dialog} tabIndex={-1} className="dialog appearance-dialog" role="dialog" aria-modal="true" aria-labelledby="appearance-title"
      onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
        if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
        if (event.key !== 'Tab') return;
        const elements = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)') ?? []);
        const first = elements[0], last = elements[elements.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}>
      <button className="dialog-close" aria-label="关闭外观设置" onClick={onClose}>×</button>
      <span className="eyebrow">让空间适合你</span><h2 id="appearance-title">外观与阅读</h2>
      <p>即时预览，自动保存到本机。</p>
      <fieldset className="appearance-section"><legend>浏览记录</legend>
        <label className="appearance-toggle"><span>暂停记录<small>{recording.consent === 'granted' ? '已有路径保留，恢复后从下一次导航继续' : '请先确认允许记录浏览探索'}</small></span><input type="checkbox" checked={recording.consent !== 'granted' || recording.paused} disabled={recording.consent !== 'granted'} onChange={(event) => void onRecordingChange({ paused: event.target.checked }).then((response) => setRecordingMessage(response.ok ? '记录状态已保存' : response.error))} /></label>
        {recording.consent !== 'granted' && <button className="secondary" onClick={onRequestConsent}>了解并开启记录</button>}
        <label className="field"><span>不记录的网站</span><textarea rows={3} value={domains} onChange={(event) => setDomains(event.target.value)} placeholder={'example.com\nprivate.example.org'} /><small>每行一个域名，包含其子域名。只影响之后的记录。</small></label>
        <button className="secondary" onClick={() => void onRecordingChange({ excludedDomains: domains.split(/[\n,，]/) }).then((response) => setRecordingMessage(response.ok ? '网站排除已保存' : response.error))}>保存网站排除</button>
        {recordingMessage && <p role="status">{recordingMessage}</p>}
      </fieldset>
      <fieldset className="appearance-section"><legend>颜色模式</legend><div className="theme-options">
        {([['light', '浅色', '清爽纸面'], ['dark', '深色', '柔和夜色'], ['system', '跟随系统', '随系统自动切换']] as const).map(([theme, label, detail]) =>
          <button key={theme} className={`theme-option ${theme}`} aria-pressed={value.theme === theme} onClick={() => change({ theme })}>
            <span className="theme-sample" aria-hidden="true"><i /><b /><b /><b /></span><strong>{label}</strong><small>{detail}</small>
          </button>)}
      </div></fieldset>
      <fieldset className="appearance-section"><legend>阅读与间距</legend>
        <div className="appearance-row"><label htmlFor="appearance-size">字体大小<small>调整文字，不改变画布缩放比例</small></label>
          <select id="appearance-size" value={value.fontScale} onChange={(event) => change({ fontScale: Number(event.target.value) })}>
            <option value={90}>较小 · 90%</option><option value={100}>标准 · 100%</option><option value={115}>较大 · 115%</option><option value={130}>大 · 130%</option><option value={150}>特大 · 150%</option>
          </select></div>
        <div className="appearance-row"><label htmlFor="appearance-font">字体风格</label><select id="appearance-font" value={value.fontFamily} onChange={(event) => change({ fontFamily: event.target.value as Appearance['fontFamily'] })}><option value="sans">简洁黑体</option><option value="serif">书页宋体</option></select></div>
        <div className="appearance-row"><label htmlFor="appearance-density">界面密度</label><select id="appearance-density" value={value.density} onChange={(event) => change({ density: event.target.value as Appearance['density'] })}><option value="comfortable">舒适 · 留白更多</option><option value="compact">紧凑 · 展示更多</option></select></div>
        <div className="reading-sample"><strong>让探索留下线索</strong><p>记下一个问题，连接相关资料。<br />Research begins with a good question.</p><small>这里和画布文字会一起调整。</small></div>
      </fieldset>
      <fieldset className="appearance-section"><legend>画布与细节</legend>
        <div className="appearance-row"><span>强调色</span><div className="accent-options">{([['sage', '松绿'], ['blue', '湖蓝'], ['amber', '琥珀']] as const).map(([accent, label]) => <button key={accent} className={`accent-choice ${accent}`} aria-pressed={value.accent === accent} onClick={() => change({ accent })}><i aria-hidden="true" />{label}</button>)}</div></div>
        <div className="appearance-row"><label htmlFor="appearance-background">画布背景</label><select id="appearance-background" value={value.background} onChange={(event) => change({ background: event.target.value as Appearance['background'] })}><option value="dots">点阵</option><option value="lines">网格</option><option value="none">纯色</option></select></div>
        <label className="appearance-toggle"><span>显示画布缩略图<small>超过 10 个网页时显示</small></span><input type="checkbox" checked={value.minimap} onChange={(event) => change({ minimap: event.target.checked })} /></label>
        <label className="appearance-toggle"><span>减少动效<small>关闭视图移动动画和界面过渡</small></span><input type="checkbox" checked={value.reduceMotion} onChange={(event) => change({ reduceMotion: event.target.checked })} /></label>
      </fieldset>
      {saveError && <p role="alert">{saveError}</p>}
      <footer className="appearance-footer"><button className="secondary" onClick={() => onChange({ ...defaultAppearance })}>恢复默认</button><span role="status">{saveError ? '未保存' : '已自动保存'}</span><button className="primary" onClick={onClose}>完成</button></footer>
    </section>
  </div>;
}
