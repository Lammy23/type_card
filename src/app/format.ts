const NOTHING_YET = '–'

export function formatSpeed(perMinute: number | null): string {
  return perMinute === null ? NOTHING_YET : `${Math.round(perMinute)}/min`
}

export function formatPercent(fraction: number | null): string {
  return fraction === null ? NOTHING_YET : `${Math.round(fraction * 100)}%`
}

/** Minutes and seconds, as 1:05. */
export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
