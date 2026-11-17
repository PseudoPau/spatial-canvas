import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { PageNode } from './types';
import { getPageHost } from './pageDisplay';
import { isStarred } from './lifecycle';

export type PageCardData = PageNode & {
  dimmed?: boolean;
  relationMode?: boolean;
  relationSource?: boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: (id: string) => void;
  onSave: (id: string, saved: boolean) => void;
  retained: boolean;
  researched: boolean;
  retentionLabel: string;
};

export default function PageCard({ data, selected }: NodeProps) {
  const page = data as unknown as PageCardData;
  const faviconLetter = getPageHost(page.url).slice(0, 1).toUpperCase();
  const starred = isStarred(page);

  return (
    <article
      className={`page-card ${selected ? 'is-selected' : ''} ${page.status === 'closed' ? 'is-closed' : ''} ${page.dimmed ? 'is-dimmed' : ''} ${page.relationMode ? 'is-relating' : ''} ${page.relationSource ? 'is-relation-source' : ''}`}
    >
      <Handle type="target" position={Position.Left} className="page-handle" />
      <div className="page-card__topline">
        <div className="favicon-wrap">
          {page.favIconUrl ? (
            <img src={page.favIconUrl} alt="" className="favicon" />
          ) : (
            <span>{faviconLetter}</span>
          )}
        </div>
        <span className={`status-pill ${page.status}`}>
          <span className="status-dot" />
          {page.status === 'open' ? '浏览中' : '已收起'}
        </span>
        <div className="card-actions nodrag">
          <button className={`card-action save-page ${starred ? 'is-saved' : ''}`}
            onClick={(event) => { event.stopPropagation(); page.onSave(page.id, !starred); }}
            aria-label={starred ? '取消主动保留' : '保留网页'} title={starred ? '取消主动保留' : '标记重要网页，可在清理时选择保护星标'}
            aria-pressed={starred}>{starred ? '★' : '☆'}</button>
          <button
            className="card-action open-page"
            onClick={(event) => {
              event.stopPropagation();
              page.onOpen(page.id);
            }}
            aria-label={page.status === 'open' ? '前往网页' : '重新打开'}
            title={page.status === 'open' ? '前往网页' : '重新打开'}
          >↗</button>
          <button
            className="card-action delete-page"
            onClick={(event) => {
              event.stopPropagation();
              if (page.status === 'open') page.onClose(page.id);
              else page.onDelete(page.id);
            }}
            aria-label={page.status === 'open' ? '关闭标签页' : '移除记录'}
            title={page.status === 'open' ? (page.retained ? '关闭标签页，保留记录' : '关闭标签页，暂存探索路径') : '移除记录（可撤销）'}
          >×</button>
        </div>
      </div>
      <h3 title={page.title}>{page.title || 'Untitled page'}</h3>
      <p className="page-host" title={page.url}>{getPageHost(page.url)}</p>
      <div className={`retention-label ${page.retained ? 'retained' : ''}`} title={page.retentionLabel}>
        {page.researched ? '◆ 研究资料 · 默认清理保护' : starred ? '★ 主动星标' : page.saveSource === 'legacy' && page.saved ? '○ 旧版留存 · 可清理' : page.status === 'closed' ? '○ 已收起 · 可清理' : '○ 浏览步骤 · 关闭后暂存'}
      </div>
      {(page.tags.length > 0 || page.note) && (
        <div className="page-card__meta">
          {page.note && <span className="note-mark" title="Has a note">≡</span>}
          {page.tags.slice(0, 2).map((tag) => (
            <span className="tag" key={tag}>#{tag}</span>
          ))}
          {page.tags.length > 2 && <span className="tag-more">+{page.tags.length - 2}</span>}
        </div>
      )}
      <Handle type="source" position={Position.Right} className="page-handle" />
      {page.relationMode && <span className="relation-mode-ring" />}
    </article>
  );
}
