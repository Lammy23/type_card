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

/** A stopwatch reading to the tenth of a second, as 1:05.3. */
export function formatClock(ms: number): string {
  const tenths = Math.floor(Math.max(0, ms) / 100)
  const seconds = Math.floor(tenths / 10)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.${tenths % 10}`
}

/** When a study day falls, seen from today: "tomorrow", "in 5 days". */
export function formatDue(due: number | null, today: number): string {
  if (due === null) return NOTHING_YET
  const days = due - today
  if (days <= 0) return 'today'
  if (days === 1) return 'tomorrow'
  return `in ${days} days`
}

/** How long ago a study day was, seen from today: "today", "yesterday", "5 days ago". */
export function formatAgo(day: number, today: number): string {
  const days = today - day
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  return `${days} days ago`
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}
