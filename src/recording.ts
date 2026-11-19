import type { RuntimeResponse, Workspace } from './types';

export function normalizeExcludedDomains(values: string[]): string[] {
  return [...new Set(values.map((value) => {
    const input = value.trim().toLowerCase().replace(/^\*\./, '');
    if (!input) return '';
    try {
      const parsed = new URL(input.includes('://') ? input : `https://${input}`);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.port || parsed.pathname !== '/' || parsed.search || parsed.hash) throw new Error();
      return parsed.hostname.replace(/\.$/, '');
    } catch { throw new Error(`网站格式无效：${value}。请填写域名，例如 example.com。`); }
  }).filter(Boolean))];
}

export function recordingAllows(workspace: Workspace, url: string): boolean {
  if (workspace.recording?.paused) return false;
  let host: string;
  try { host = new URL(url).hostname.toLowerCase().replace(/\.$/, ''); } catch { return true; }
  return !(workspace.recording?.excludedDomains ?? []).some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export function recordingUrlHash(url: string): string {
  let hash = 2166136261;
  for (const character of url.split('#')[0]) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(16);
}

export function interruptRecording(workspace: Workspace, tabId: number, url?: string): void {
  const key = String(tabId);
  const page = Object.values(workspace.pages).find((item) => item.tabId === tabId);
  workspace.tabTrails[key] = { ids: page ? [page.id] : [], cursor: page ? 0 : -1, interrupted: true,
    interruptedUrlHash: url ? recordingUrlHash(url) : page ? recordingUrlHash(page.url) : workspace.tabTrails[key]?.interruptedUrlHash };
}

export function updateRecording(workspace: Workspace, patch: { paused?: boolean; excludedDomains?: string[] }): RuntimeResponse {
  try {
    const next = { paused: patch.paused ?? workspace.recording?.paused ?? false,
      excludedDomains: patch.excludedDomains ? normalizeExcludedDomains(patch.excludedDomains) : workspace.recording?.excludedDomains ?? [] };
    workspace.recording = next;
    for (const page of Object.values(workspace.pages)) if (page.tabId !== undefined && !recordingAllows(workspace, page.url)) interruptRecording(workspace, page.tabId);
    return { ok: true };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : '记录设置无效。' }; }
}
