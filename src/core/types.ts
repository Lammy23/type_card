/** The three ways a card is shown. Only Recall is ever graded. */
export type Stage = 'copy' | 'cue' | 'recall'

/** How one attempt ended. `clean` is the only success. */
export type Outcome = 'clean' | 'near' | 'wrong' | 'blank' | 'confusion'
export type MissOutcome = Exclude<Outcome, 'clean'>

export interface TextPrompt {
  type: 'text'
  src: string
}

export interface LatexPrompt {
  type: 'latex'
  src: string
}

/** Image and 3D prompts join this union in later milestones. */
export type Prompt = TextPrompt | LatexPrompt
export type PromptType = Prompt['type']

export interface Item {
  id: string
  /** Every accepted answer. The first one is the one displayed. */
  answers: string[]
  prompt: Prompt
  /** Shown in the Cue stage beside the first letter. */
  clue?: string
  /** One line shown with the answer after a miss. */
  explain?: string
  group?: number
}

export interface Deck {
  id: string
  name: string
  description: string
  /** Ignore case, accents, punctuation and spaces when comparing answers. */
  fold: boolean
  /**
   * What happens when the text typed is another item's answer.
   * `instant` ends the attempt at once. `enter` waits for Enter, which suits
   * numeric sets where a slip of one digit often lands on another answer.
   */
  mixups: 'instant' | 'enter'
  lessonSize: number
  items: Item[]
}

/** One row of the attempt log. Storage adds the id, day and rating in M2. */
export interface Attempt {
  itemId: string
  /** Wall-clock time the attempt ended, in ms since the epoch. */
  ts: number
  mode: 'lesson'
  stage: Stage
  outcome: Outcome
  /** The text as it stood when the attempt ended. */
  typed: string
  /** The item whose answer was typed instead, for `confusion`. */
  confusedWith: string | null
  /** From the card appearing to the first key. Null when nothing was typed. */
  firstKeyMs: number | null
  /** From the card appearing to the end of the attempt. */
  totalMs: number
  keystrokes: number
  backspaces: number
}
