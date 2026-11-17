// Old captures can contain an empty or unfinished URL. Display must not throw.
export function getPageHost(url: unknown): string {
  const value = typeof url === 'string' ? url.trim() : '';
  if (!value) return '未记录网址';
  try {
    const parsed = new URL(value);
    return parsed.hostname.replace(/^www\./, '') || value;
  } catch {
    return value;
  }
}
