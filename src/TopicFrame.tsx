import type { NodeProps } from '@xyflow/react';
import type { LayoutRegion } from './layout';
export type TopicFrameData = LayoutRegion & {
  memberIds: string[];
  onRename: (key: string, title: string) => void;
  onArrange: (key: string) => void;
  onOpen: (id: string) => void;
  onAssign: (id: string, title: string) => void;
  onNudge: (key: string, delta: { x: number; y: number }) => void;
  onDelete: (key: string, title: string, count: number) => void;
};
export default function TopicFrame({ data }: NodeProps) {
  const topic = data as TopicFrameData;
  return <section className="topic-frame" aria-label={`主题容器：${topic.title}`}>
    <header className="topic-drag-handle" tabIndex={0} aria-label={`拖动主题：${topic.title}`} title="拖动标题栏移动整个主题；聚焦后可用方向键移动" onKeyDown={(event) => {
      if (event.target !== event.currentTarget) return;
      const delta = { ArrowLeft: { x: -40, y: 0 }, ArrowRight: { x: 40, y: 0 }, ArrowUp: { x: 0, y: -40 }, ArrowDown: { x: 0, y: 40 } }[event.key];
      if (delta) { event.preventDefault(); event.stopPropagation(); topic.onNudge(topic.key, delta); }
    }}>
      <div className="topic-heading"><strong><span aria-hidden="true">⠿</span> {topic.title}</strong><small>{topic.topicSource === 'manual' ? '手动主题' : topic.topicSource === 'keyword' ? '关键词主题' : '自动主题'} · {topic.lanes.length} 个问题 · {topic.pageIds.length} 个步骤 · 拖动标题整体移动</small></div>
      <div className="topic-actions nodrag"><button onClick={() => topic.onRename(topic.key, topic.title)}>编辑主题</button><button onClick={() => topic.onArrange(topic.key)}>整理此主题</button><button className="topic-delete" onClick={() => topic.onDelete(topic.key, topic.title, topic.pageIds.length)}>解散或删除…</button></div>
    </header>
    {topic.lanes.map((lane, index) => <div className="topic-lane" key={lane.id} style={{ left: lane.x - topic.x, top: lane.y - topic.y, width: lane.width, height: lane.height }}>
      <div className="topic-lane-heading nodrag"><button className="topic-question" onClick={() => topic.onOpen(lane.drillId)} title={lane.title}><span>{String(index + 1).padStart(2, '0')}</span>{lane.title}</button><button className="topic-assign" onClick={() => topic.onAssign(lane.drillId, topic.title)} aria-label={`更换主题：${lane.title}`}>更换主题</button></div>
    </div>)}
  </section>;
}
