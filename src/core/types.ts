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

export interface ImagePrompt {
  type: 'image'
  /** Path of the image inside the set's folder, such as `img/jp.svg`. */
  src: string
  /** Where the image can be loaded from. Filled in when the set is loaded. */
  url?: string
}

/** The directions a 3D prompt can be seen from, named as an anatomy atlas names them. */
export const MODEL_VIEWS = ['anterior', 'posterior', 'left', 'right', 'superior', 'inferior'] as const
export type ModelView = (typeof MODEL_VIEWS)[number]

/** One or more parts of the set's 3D scene, lit up while the rest is ghosted. */
export interface ModelPrompt {
  type: 'model3d'
  /** Names of the meshes in the scene. A paired bone names both sides. */
  targets: string[]
  /**
   * Where to look from: the first while studying, the second in Recall.
   * Left out, the app picks views that face the first target.
   */
  views?: ModelView[]
}

export type Prompt = TextPrompt | LatexPrompt | ImagePrompt | ModelPrompt
export type PromptType = Prompt['type']
export const PROMPT_TYPES = ['text', 'latex', 'image', 'model3d'] as const satisfies readonly PromptType[]

/** The values deck.json may give for each of its choices. The first is the default. */
export const MIXUPS = ['instant', 'enter'] as const
export const NEAR_MISS = ['hard', 'again'] as const
export const NEW_ORDERS = ['set', 'random'] as const

/** What a field of a set of records holds. Only a `text` field can be typed. */
export const FIELD_KINDS = ['text', 'latex', 'image'] as const
export type FieldKind = (typeof FIELD_KINDS)[number]

/**
 * One kind of card a set of records makes: show one field, type another.
 * Each record that has both fields gives one item of this kind.
 */
export interface CardType {
  id: string
  /** What the kind is called in the app. The id, when the set gives no name. */
  name: string
  /** The field that is shown. */
  show: string
  /** The field that is typed. Always a `text` field. */
  type: string
  /** A few words shown with the prompt that say what is wanted, such as "Capital". */
  ask?: string
  /** The `text` fields that give this kind's clue and its line after a miss. */
  clue?: string
  explain?: string
}

/** One record of a set of records, as its file gives it: each field it has, by name. */
export interface SetRecord {
  id: string
  values: Record<string, FieldValue>
}

/** A field's value: how it is shown, and for a `text` field, every answer it accepts. */
export interface FieldValue {
  prompt: Prompt
  answers?: string[]
}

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
  /**
   * Ids of items in the same set whose prompts look almost the same. They are
   * shown beside this prompt, so the difference can be seen instead of guessed.
   */
  lookalikes?: string[]
  /**
   * For an item made from a record: the record's id and the card type's id.
   * The item's own id is the two joined by a colon, such as `on:capital`.
   */
  record?: string
  card?: string
  /** A few words shown with the prompt that say what is wanted. From the card type. */
  ask?: string
}

export interface Deck {
  id: string
  name: string
  description: string
  /** Where the set's facts and files came from, in the words of whoever made it. */
  source?: string
  /** Ignore case, accents, punctuation and spaces when comparing answers. */
  fold: boolean
  /**
   * What happens when the text typed is another item's answer.
   * `instant` ends the attempt at once. `enter` waits for Enter, which suits
   * numeric sets where a slip of one digit often lands on another answer.
   */
  mixups: (typeof MIXUPS)[number]
  /** What a near-miss spelling is worth when graded. */
  nearMiss: (typeof NEAR_MISS)[number]
  lessonSize: number
  /**
   * Which new items a lesson takes: the next ones in the set's order, or any,
   * at random. Random suits a set with no order worth learning in, such as
   * the times tables, which in order would teach the 2s, then the 3s.
   */
  newOrder: NewOrder
  /** The 3D scene that the set's `model3d` prompts point into. */
  scene?: SceneFile
  /**
   * For a set of records: the kinds of card it makes, in the order they are
   * taught, and the records as the files give them. A set that is a plain
   * list of items has neither.
   */
  cards?: CardType[]
  records?: SetRecord[]
  /** For a set of records: what each field holds, in the order deck.json names them. */
  fields?: Record<string, FieldKind>
  /** The items are built by a rule in deck.json, so there is no list of them to edit. */
  generated?: boolean
  /** One item for each card of each record, one kind of card after another. */
  items: Item[]
}

export interface SceneFile {
  /** Path of the GLB inside the set's folder, such as `scene.glb`. */
  src: string
  /** Where it can be loaded from. Filled in when the set is loaded. */
  url?: string
  /**
   * How near the view may come to a small part, as a share of the distance
   * that shows the whole scene: 1 never moves in, 0.25 comes in to a quarter.
   * A hand wants most of itself in view to place a wrist bone; a whole
   * skeleton has to come in a long way to show a kneecap. Half when left out.
   */
  closest?: number
  /**
   * Show each prompt's parts by themselves, with their edges drawn in, and
   * nothing else of the scene. For a set of separate objects, such as solid
   * shapes, where the other objects are not context but clutter.
   */
  alone?: boolean
  /**
   * The meshes the view is fitted to, in place of the whole scene. The rest
   * still shows around them, but the picture is not made smaller to hold it.
   * The skull's scene has the top of the neck in it, which left the skull
   * filling half its picture.
   */
  frame?: string[]
}

export type NewOrder = (typeof NEW_ORDERS)[number]

/** The four FSRS grades. The app picks one from what was typed. */
export type Rating = 'again' | 'hard' | 'good' | 'easy'

/**
 * Why a card is being shown: a lesson on new items, a review of due ones, a
 * pre-test that asks new items cold, or a speedrun of a whole set against
 * the clock.
 */
export type StudyMode = 'lesson' | 'review' | 'pretest' | 'speedrun'

/** One row of the attempt log, which is the source of truth for progress. */
export interface Attempt {
  deckId: string
  itemId: string
  /** Wall-clock time the attempt ended, in ms since the epoch. */
  ts: number
  /** The study day `ts` falls in. A day starts at 04:00. */
  day: number
  mode: StudyMode
  stage: Stage
  outcome: Outcome
  /** The grade this attempt gave the item, or null if it was not graded. */
  rating: Rating | null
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
  /**
   * The speedrun this attempt was part of, named by the time the run began.
   * Null, or missing in a log written before speedruns, for everything else.
   */
  run?: number | null
}
