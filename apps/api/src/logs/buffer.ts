/** In-memory SSE log buffer (Phase 1 stub until object-store + Redis pub/sub). */

export interface LogLine {
  ts: string;
  line: string;
}

const buffers = new Map<string, LogLine[]>();
const MAX_LINES = 2000;

export function appendLog(deployId: string, line: string): void {
  const entry: LogLine = { ts: new Date().toISOString(), line };
  const existing = buffers.get(deployId) ?? [];
  existing.push(entry);
  if (existing.length > MAX_LINES) {
    existing.splice(0, existing.length - MAX_LINES);
  }
  buffers.set(deployId, existing);
}

export function getLogs(deployId: string): LogLine[] {
  return [...(buffers.get(deployId) ?? [])];
}

export function clearLogs(deployId: string): void {
  buffers.delete(deployId);
}
