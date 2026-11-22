const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u

/**
 * The Cue stage's hint for the part of the answer not yet typed: the first
 * letter, then a dot for each letter to come. Spaces and punctuation are shown
 * as they are, so the shape of the answer is visible.
 */
export function cueHint(target: string, typedLength: number): string {
  let firstGiven = typedLength > 0
  return Array.from(target)
    .slice(typedLength)
    .map((char) => {
      if (!LETTER_OR_DIGIT.test(char)) return char
      if (firstGiven) return '·'
      firstGiven = true
      return char
    })
    .join('')
}
