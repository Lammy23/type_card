/** Letters that Unicode decomposition leaves alone but a keyboard user would spell out. */
const SPELLED_OUT: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ł: 'l',
  ı: 'i',
}

/**
 * Reduce text to what has to be right: letters and digits, in order.
 * Case, accents, punctuation and spaces are all dropped, so `cote d ivoire`,
 * `Cote dIvoire` and `Côte d'Ivoire` fold to the same key.
 */
export function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[ßæœøđðþłı]/g, (letter) => SPELLED_OUT[letter] ?? letter)
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

/**
 * For sets that switch folding off: every character counts, apart from
 * leading, trailing and doubled spaces.
 */
export function exact(text: string): string {
  return text.normalize('NFC').trim().replace(/\s+/g, ' ')
}

export type Normalize = (text: string) => string

export function normalizer(folding: boolean): Normalize {
  return folding ? fold : exact
}
