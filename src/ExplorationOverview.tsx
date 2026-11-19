import { useMemo, useState } from 'react';
import { researchTracks, type ResearchTrack } from './research';
import type { Workspace } from './types';
import './overview.css';

const PAGE_SIZE = 30;

type ExplorationItem = {
  track: ResearchTrack;
  archived: boolean;
  active: boolean;
  recent?: ResearchTrack['pages'][number];
};

export type ExplorationOverviewProps = {
  workspace: Workspace;
  query: string;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onShowCanvas: () => void;
};

function recentPage(track: ResearchTrack) {
  return [...track.pages].sort((a, b) =>
    (b.lastActiveAt ?? b.updatedAt ?? b.createdAt) - (a.lastActiveAt ?? a.updatedAt ?? a.createdAt),
  )[0];
}

function matches(item: ExplorationItem, query: string) {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  const { track } = item;
  const haystack = [
    track.title,
    track.topic,
    ...track.pages.flatMap((page) => [page.title, page.url, page.note, ...page.tags]),
  ].join(' ').toLocaleLowerCase();
  return haystack.includes(needle);
}

function pageCountLabel(track: ResearchTrack) {
  const pageCount = track.pages.length;
  return `${track.open} 个打开 · ${pageCount} 步`;
}

export default function ExplorationOverview({ workspace, query, onOpen, onCreate, onShowCanvas }: ExplorationOverviewProps) {
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const items = useMemo<ExplorationItem[]>(() => researchTracks(workspace)
    .map((track) => {
      const drill = workspace.drills[track.id];
      const archived = !!drill?.archived;
      const active = !archived && (track.open > 0 || workspace.pendingDrillId === track.id || track.pages.length === 0);
      return { track, archived, active, recent: recentPage(track) };
    })
    .filter((item) => matches(item, query))
    .sort((a, b) => {
      const aTime = a.recent?.lastActiveAt ?? a.recent?.updatedAt ?? workspace.drills[a.track.id]?.updatedAt ?? 0;
      const bTime = b.recent?.lastActiveAt ?? b.recent?.updatedAt ?? workspace.drills[b.track.id]?.updatedAt ?? 0;
      return bTime - aTime;
    }), [workspace, query]);

  const visible = items.filter((item) => tab === 'active' ? item.active : !item.active).slice(0, limit);
  const total = items.filter((item) => tab === 'active' ? item.active : !item.active).length;
  const pendingHint = tab === 'active' ? items.find((item) => item.active && item.track.suggestions.length)?.track.suggestions[0] : undefined;

  const changeTab = (next: 'active' | 'history') => {
    setTab(next);
    setLimit(PAGE_SIZE);
  };

  return <section className="exploration-overview" aria-label="探索摘要">
    <header className="exploration-overview__header">
      <div>
        <p className="exploration-overview__eyebrow">浏览过程</p>
        <h1>继续你的探索</h1>
        <p className="exploration-overview__intro">从最近的问题继续，或回到一条已经收起的浏览路径。</p>
        {pendingHint && <p className="exploration-overview__hint"><span>下一步</span>{pendingHint}</p>}
      </div>
      <div className="exploration-overview__actions">
        <button type="button" className="overview-button overview-button--quiet" onClick={onShowCanvas}>查看画布</button>
        <button type="button" className="overview-button overview-button--primary" onClick={onCreate}>新建探索</button>
      </div>
    </header>

    <div className="exploration-overview__tabs" role="tablist" aria-label="探索状态">
      <button type="button" role="tab" aria-selected={tab === 'active'} className={tab === 'active' ? 'is-active' : ''} onClick={() => changeTab('active')}>
        正在探索 <span>{items.filter((item) => item.active).length}</span>
      </button>
      <button type="button" role="tab" aria-selected={tab === 'history'} className={tab === 'history' ? 'is-active' : ''} onClick={() => changeTab('history')}>
        历史探索 <span>{items.filter((item) => !item.active).length}</span>
      </button>
    </div>

    {visible.length ? <div className="exploration-overview__list" role="tabpanel">
      {visible.map(({ track, archived, active, recent }) => <button type="button" className={`exploration-card ${active ? 'is-active' : 'is-history'}`} key={track.id} onClick={() => onOpen(track.id)}>
        <span className="exploration-card__status" aria-hidden="true"><i /></span>
        <span className="exploration-card__body">
          <span className="exploration-card__title">{track.title}</span>
          <span className="exploration-card__meta">{archived ? '已归档' : active ? '正在浏览' : '已收起'} · {pageCountLabel(track)}</span>
          <span className="exploration-card__recent">最近一步：{recent?.title || '还没有页面，等待开始浏览'}</span>
        </span>
        <span className="exploration-card__stats">
          <span><strong>{track.open}</strong> 打开</span>
          <span><strong>{track.branches}</strong> 分支</span>
        </span>
        <span className="exploration-card__arrow" aria-hidden="true">→</span>
      </button>)}
    </div> : <div className="exploration-overview__empty" role="status">
      <div className="exploration-overview__empty-mark" aria-hidden="true">⌁</div>
      <h2>{query ? '没有找到匹配的探索' : tab === 'active' ? '还没有正在进行的探索' : '还没有历史探索'}</h2>
      <p>{query ? '试试问题、网页标题或笔记中的其他词。' : tab === 'active' ? '从一个问题开始，之后的浏览路径会自动出现在这里。' : '关闭或归档一条探索后，它会留在这里，方便稍后继续。'}</p>
      {!query && tab === 'active' && <button type="button" className="overview-button overview-button--primary" onClick={onCreate}>开始一个问题</button>}
    </div>}

    {total > limit && <button type="button" className="exploration-overview__more" onClick={() => setLimit((value) => value + PAGE_SIZE)}>再显示 30 条 <span>· 共 {total} 条</span></button>}
  </section>;
}
