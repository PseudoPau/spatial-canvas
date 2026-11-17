import type { NodeProps } from '@xyflow/react';
export type TopicFrameData = { title: string; subtitle: string };
export default function TopicFrame({ data }: NodeProps) {
  const topic = data as TopicFrameData;
  return <section className="topic-frame" aria-label={`主题簇：${topic.title}`}><header><strong>{topic.title}</strong><span>{topic.subtitle}</span></header></section>;
}
