export function formatCountdown(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function spokenDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  if (minutes < 1) return 'less than a minute';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const part = (count: number, unit: string) => (count ? `${count} ${unit}${count > 1 ? 's' : ''}` : '');
  return [part(h, 'hour'), part(m, 'minute')].filter(Boolean).join(' ');
}

export function formatClock(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** A day ahead is only worth saying when the same clock time is still to come today. */
export function formatEnd(epochMs: number, now = Date.now()): string {
  const tomorrow = new Date(epochMs).toDateString() !== new Date(now).toDateString();
  return formatClock(epochMs) + (tomorrow && epochMs - now > 12 * 3600000 ? ' tomorrow' : '');
}

export function formatAgo(epochMs: number, now: number): string {
  const minutes = Math.floor((now - epochMs) / 60000);
  if (minutes < 1) return 'less than a minute ago';
  if (minutes < 60) return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days > 1 ? 's' : ''} ago`;
}

export function formatLastSeen(epochMs: number, now = Date.now()): string {
  const day = new Date(epochMs).toDateString();
  if (day === new Date(now).toDateString()) return `Last seen at ${formatClock(epochMs)}`;
  return `Last seen ${new Date(epochMs).toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${formatClock(epochMs)}`;
}
