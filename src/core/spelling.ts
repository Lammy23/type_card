/**
 * Short spellings that hold for every set: rules that turn one accepted
 * answer into others, so "Saint Lucia" also takes "St Lucia". They used to be
 * written out by hand in each set's answers. As rules they apply everywhere,
 * and each can be switched off in Settings.
 */

export type SpellingRule = 'saint' | 'mount' | 'and' | 'the'

export interface SpellingRuleInfo {
  id: SpellingRule
  label: string
  /** An answer, and what the rule lets be typed for it. */
  example: [string, string]
}

export const SPELLING_RULES: readonly SpellingRuleInfo[] = [
  { id: 'saint', label: 'Saint as St', example: ['Saint Lucia', 'St Lucia'] },
  { id: 'mount', label: 'Mount as Mt', example: ['Mount Everest', 'Mt Everest'] },
  { id: 'and', label: 'and as &', example: ['Trinidad and Tobago', 'Trinidad & Tobago'] },
  { id: 'the', label: 'A leading The left out', example: ['The Gambia', 'Gambia'] },
]

export const ALL_RULES: ReadonlySet<SpellingRule> = new Set(SPELLING_RULES.map((rule) => rule.id))

const REWRITES: Record<SpellingRule, (form: string) => string[]> = {
  // "St" and "St." are both written: a set with folding off tells them apart.
  saint: (form) => (/\bSaint\b/i.test(form) ? [form.replace(/\bSaint\b/gi, 'St'), form.replace(/\bSaint\b/gi, 'St.')] : []),
  mount: (form) => (/\bMount\b/i.test(form) ? [form.replace(/\bMount\b/gi, 'Mt'), form.replace(/\bMount\b/gi, 'Mt.')] : []),
  and: (form) => (/\sand\s/i.test(form) ? [form.replace(/\s+and\s+/gi, ' & ')] : []),
  the: (form) => (/^the\s+\S/i.test(form) ? [form.replace(/^the\s+/i, '')] : []),
}

/**
 * Every way an answer may be written under the rules that are on, the answer
 * itself first. Rules combine: "The Saint and Mount" gives every mix.
 */
export function spellings(answer: string, rules: ReadonlySet<SpellingRule> = ALL_RULES): string[] {
  let forms = [answer]
  for (const rule of SPELLING_RULES) {
    if (!rules.has(rule.id)) continue
    forms = [...forms, ...forms.flatMap(REWRITES[rule.id])]
  }
  return [...new Set(forms)]
}
