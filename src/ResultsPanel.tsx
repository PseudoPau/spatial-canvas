import { useState } from 'react';
import type { PageNode } from './types';
import { getPageHost } from './pageDisplay';

export const RESULTS_PAGE_SIZE = 100;

type ResultsPanelProps = {
  pages: PageNode[];
  selection: string[];
  searching: boolean;
  onFit: () => void;
  onFocus: (id: string) => void;
  onSelect: (ids: string[], checked: boolean) => void;
};

export default function ResultsPanel({ pages, selection, searching, onFit, onFocus, onSelect }: ResultsPanelProps) {
  const [requestedPage, setRequestedPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(pages.length / RESULTS_PAGE_SIZE));
  const currentPage = Math.min(requestedPage, pageCount - 1);
  const start = currentPage * RESULTS_PAGE_SIZE;
  const displayed = pages.slice(start, start + RESULTS_PAGE_SIZE);
  return <aside className="results-panel" aria-label="匹配的网页">
    <div>{searching ? '搜索结果' : '当前视图'} · {pages.length}<button onClick={onFit}>查看全部</button></div>
    <div className="results-selection"><label><input type="checkbox" checked={displayed.length > 0 && displayed.every((page) => selection.includes(page.id))}
      onChange={(event) => onSelect(displayed.map((page) => page.id), event.target.checked)} />本页</label>
      <button onClick={() => onSelect(pages.map((page) => page.id), true)}>全选结果</button><button onClick={() => onSelect(pages.map((page) => page.id), false)}>取消选择</button></div>
    {displayed.map((page) => <div className={`result-row ${selection.includes(page.id) ? 'active' : ''}`} key={page.id}>
      <input type="checkbox" aria-label={`选择 ${page.title || '未命名网页'}`} checked={selection.includes(page.id)} onChange={(event) => onSelect([page.id], event.target.checked)} />
      <button onClick={() => onFocus(page.id)}><span>{page.status === 'open' ? '●' : '○'}</span><div>{page.title || '未命名网页'}<small>{getPageHost(page.url)}</small></div></button>
    </div>)}
    {pageCount > 1 && <div className="results-pagination" aria-label="结果分页">
      <button disabled={currentPage === 0} onClick={() => setRequestedPage(currentPage - 1)}>上一页</button>
      <span>{start + 1}–{Math.min(start + RESULTS_PAGE_SIZE, pages.length)} / {pages.length}</span>
      <button disabled={currentPage === pageCount - 1} onClick={() => setRequestedPage(currentPage + 1)}>下一页</button>
    </div>}
  </aside>;
}
