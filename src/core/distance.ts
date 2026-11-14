/**
 * Edits needed to turn `a` into `b`: an insertion, a deletion, a substitution
 * or a swap of two neighbouring characters each count as one. Swaps count once
 * because `recieve` is the same kind of slip as `receeve`.
 */
export function editDistance(a: string, b: string): number {
  const s = Array.from(a)
  const t = Array.from(b)
  let beforeLast: number[] = []
  let last = Array.from({ length: t.length + 1 }, (_, j) => j)

  for (let i = 1; i <= s.length; i++) {
    const row = [i]
    for (let j = 1; j <= t.length; j++) {
      const same = s[i - 1] === t[j - 1]
      let best = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (same ? 0 : 1))
      const swapped = i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]
      if (swapped) best = Math.min(best, beforeLast[j - 2] + 1)
      row.push(best)
    }
    beforeLast = last
    last = row
  }
  return last[t.length]
}

/**
 * How many edits still count as a near miss for an answer of this length.
 * Very short answers get none: one edit away from `56` is a different number.
 */
export function nearSlack(length: number): number {
  if (length <= 3) return 0
  if (length <= 8) return 1
  return 2
}
