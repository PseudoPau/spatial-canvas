import { useMemo, useState } from 'react';
import type { Workspace } from './types';
import { researchTracks } from './research';

export const drillStateLabel = { active: '正在探索', parked: '暂存', archived: '已归档' };
export default function DrillNavigation({ workspace, selected, onSelect, onCreate }: { workspace: Workspace; selected?: string; onSelect: (id?: string) => void; onCreate: () => void }) {
  const [state, setState] = useState('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(30);
  const all = useMemo(() => researchTracks(workspace).map((track) => ({ ...workspace.drills[track.id], title: track.title, state: workspace.drills[track.id].archived ? 'archived' as const : track.open ? 'active' as const : 'parked' as const }))
    .sort((a, b) => b.updatedAt - a.updatedAt), [workspace]);
  const items = all.filter((drill) => (state === 'all' ? drill.state !== 'archived' : drill.state === state) && drill.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  return <section className="drill-navigation" aria-label="问题与探索">
    <div className="nav-section-heading"><span className="nav-section-title">问题与探索</span><button onClick={onCreate} aria-label="新建探索">+</button></div>
    <div className="drill-filters"><select aria-label="探索状态" value={state} onChange={(event) => { setState(event.target.value); setLimit(30); }}><option value="all">未归档</option><option value="active">正在探索</option><option value="parked">暂存</option><option value="archived">已归档</option></select><button onClick={() => onSelect()}>探索首页</button></div>
    {all.length > 8 && <input aria-label="查找探索" placeholder="查找问题或探索" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(30); }} />}
    <div className="drill-list">{items.slice(0, limit).map((drill) => <button key={drill.id} className={`${drill.state} ${selected === drill.id ? 'active' : ''}`} onClick={() => onSelect(drill.id)} title={drill.title}><span className={`drill-dot ${drill.state}`} /><span>{drill.title}<small>{drillStateLabel[drill.state]}</small></span></button>)}</div>
    {!items.length && <p className="nav-empty">{all.length ? '没有符合条件的探索。' : '从一个问题开始，留下探索路径。'}</p>}
    {items.length > limit && <button className="drill-more" onClick={() => setLimit(limit + 30)}>再显示 30 条 · 共 {items.length} 条</button>}
  </section>;
}
