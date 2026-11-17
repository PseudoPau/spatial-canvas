import type { NodeProps } from '@xyflow/react';
import type { CanvasGroup } from './types';

export type GroupCardData = CanvasGroup & {
  dimmed?: boolean;
  onUngroup: (id: string) => void;
};

export default function GroupCard({ data, selected }: NodeProps) {
  const group = data as unknown as GroupCardData;
  return (
    <section
      className={`group-card ${selected ? 'is-selected' : ''} ${group.dimmed ? 'is-dimmed' : ''}`}
    >
      <div className="group-card__label">
        <span className="group-mark" />
        <span>{group.title || 'Untitled group'}</span>
        <span className="group-count">{group.memberIds.length}</span>
        <button
          className="ungroup-button nodrag"
          aria-label="解散分组"
          title="解散分组；没有其他保留依据的已关闭节点会被清理，可撤销"
          onClick={(event) => {
            event.stopPropagation();
            group.onUngroup(group.id);
          }}
        >⇱</button>
      </div>
      {group.tags.length > 0 && (
        <div className="group-tags">
          {group.tags.slice(0, 3).map((tag) => <span key={tag}>#{tag}</span>)}
        </div>
      )}
    </section>
  );
}
