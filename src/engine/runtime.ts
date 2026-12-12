export function parseRuntimeSeconds(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function formatRuntime(value?: number | null): string | null {
  const seconds = parseRuntimeSeconds(value);
  if (seconds === null) return null;
  if (seconds < 60) return `${seconds}s`;

  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${minutes}m`;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}
