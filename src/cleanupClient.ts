import type { CleanupOptions, CleanupPlan, RuntimeRequest, RuntimeResponse, Workspace } from './types';
import { planCleanup } from './cleanup';

export const CLEANUP_PROTOCOL = 2;
type Transport = (request: RuntimeRequest) => Promise<RuntimeResponse>;

// A stale service worker can accept an unknown message without doing any work.
// Require support before mutation, then read the committed state independently.
export async function cleanupExtension(options: CleanupOptions, send: Transport, install: (workspace: Workspace) => void, plan?: CleanupPlan): Promise<RuntimeResponse> {
  const ready = await send({ type: 'workspace:get' });
  if (!ready?.ok) return ready ?? { ok: false, error: '扩展后台没有响应，请重新加载扩展。' };
  if (ready.cleanupProtocol !== CLEANUP_PROTOCOL) return { ok: false, error: '画布页面与扩展后台版本不一致。请在 edge://extensions 中找到 Spatial Canvas，点击“重新加载”，再重新打开画布。仅刷新画布页面不会更新后台。' };
  const result = await send({ type: 'workspace:cleanup', options, plan: plan ?? (ready.workspace ? planCleanup(ready.workspace, options) : undefined) });
  if (result && !result.ok && result.errorCode === 'stale_plan') {
    const latest = await send({ type: 'workspace:get' });
    if (latest?.ok && latest.workspace) install(latest.workspace);
    return result;
  }
  if (!result?.ok) return result ?? { ok: false, error: '清理未收到后台结果，请重新打开画布检查。' };
  const receipt = result.cleanupReceipt;
  if (!receipt || result.removedCount !== receipt.pageIds.length || result.removedGroupCount !== receipt.groupIds.length || result.removedSessionCount !== receipt.sessionIds.length) {
    return { ok: false, error: '后台未返回有效的清理结果，无法确认已移除，请重新打开画布检查。' };
  }
  const readback = await send({ type: 'workspace:get' });
  if (!readback?.ok || !readback.workspace) return { ok: false, error: '清理结果暂时无法读取，请重新打开画布确认。' };
  const actual = readback.workspace;
  install(actual);
  if ((actual.revision ?? 0) < receipt.revision || receipt.pageIds.some((id) => actual.pages[id]) || receipt.groupIds.some((id) => actual.groups[id]) || receipt.sessionIds.some((id) => actual.sessions[id])) {
    return { ok: false, error: '回读的数据中仍有待清理内容，尚未确认清理完成。画布已同步实际数据，请检查后重试。' };
  }
  if (!receipt.pageIds.length && !receipt.groupIds.length && !receipt.sessionIds.length) return { ok: false, error: result.failedCount ? `${result.failedCount} 个标签页关闭失败，对应节点仍保留。` : '没有移除任何内容：数据或保护条件已变化，请检查当前清理范围。' };
  return result;
}

export function acceptsWorkspace(current: Workspace | null, next: Workspace): boolean {
  return !current || (next.revision ?? 0) >= (current.revision ?? 0);
}
