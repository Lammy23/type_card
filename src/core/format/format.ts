import { DEFAULT_LESSON_SIZE, GENERATE_RULES } from '../sets/deck.ts'
import { FIELD_KINDS, MIXUPS, MODEL_VIEWS, NEAR_MISS, NEW_ORDERS } from '../sets/types.ts'

/**
 * The set format, written down once.
 *
 * Every field the loader in deck.ts reads is listed here with what it means
 * and the JSON Schema that describes it. The format reference, the two schema
 * files and the checker's list of known fields are all built from these
 * lists, and format.test.ts holds them to the loader: for each field it tries
 * a range of values and requires the schema and the loader to agree on which
 * are allowed.
 */
export type Schema = { [key: string]: unknown }

export interface Field {
  name: string
  /** Its kind of value, in the words the reference uses. */
  kind: string
  required?: boolean
  /** What the app does when the field is left out. */
  absent?: string
  about: string
  schema: Schema
}

/** Text with at least one character that is not a space. */
const TEXT: Schema = { type: 'string', pattern: '\\S' }
const ANY_TEXT: Schema = { type: 'string' }

/** One name in a path: not `.` or `..`, not blank, and without `/`, `\` or `:`. */
const PART = '(?!\\.{1,2}(?:/|$))(?=[^/]*[^/\\s])[^/\\\\:]+'
/** A path inside the set's folder, as `isPathInsideSet` in deck.ts allows. */
const PATH: Schema = { type: 'string', pattern: `^${PART}(?:/${PART})*$` }

const choice = (values: readonly string[]): Schema => ({ enum: [...values] })
const quoted = (values: readonly string[]) => values.map((value) => `\`"${value}"\``).join(' or ')

export const DECK_FIELDS: readonly Field[] = [
  {
    name: 'id',
    kind: 'text',
    required: true,
    about:
      'What the set is called in the progress log. Progress is kept under this id, so it must be unlike every other set in the vault and must not change once the set has been studied. Use lower-case words joined by hyphens, the same as the folder name.',
    schema: TEXT,
  },
  {
    name: 'name',
    kind: 'text',
    required: true,
    about: 'The name shown in the app, such as "Flags of the world".',
    schema: TEXT,
  },
  {
    name: 'description',
    kind: 'text',
    absent: 'Nothing is shown.',
    about: 'One or two sentences shown under the name: how many items, and what order they come in.',
    schema: ANY_TEXT,
  },
  {
    name: 'source',
    kind: 'text',
    absent: 'The checker warns, and the app says no source was given.',
    about:
      'Where the facts and files came from, and under what licence if they are someone else\'s. It is shown at the top of the table the set is checked in before it can be studied, so write it for a person who wants to verify the set.',
    schema: ANY_TEXT,
  },
  {
    name: 'fold',
    kind: '`true` or `false`',
    absent: '`true`.',
    about:
      'Whether case, accents, punctuation and spaces are ignored when an answer is compared. Leave it on unless they carry meaning, as in a set of chemical formulas where `CO` and `Co` differ.',
    schema: { type: 'boolean' },
  },
  {
    name: 'mixups',
    kind: quoted(MIXUPS),
    absent: '`"instant"`.',
    about:
      'What happens when the text typed is another item\'s answer. `"instant"` ends the attempt at once as a mix-up. `"enter"` waits for Enter, which suits sets of numbers, where a slip of one digit often lands on another answer.',
    schema: choice(MIXUPS),
  },
  {
    name: 'nearMiss',
    kind: quoted(NEAR_MISS),
    absent: '`"hard"`.',
    about: 'What an answer that is one or two letters off is graded as. `"again"` is stricter: use it when spelling is the point of the set.',
    schema: choice(NEAR_MISS),
  },
  {
    name: 'lessonSize',
    kind: 'whole number, 1 or more',
    absent: `${DEFAULT_LESSON_SIZE}.`,
    about: 'How many new items one lesson teaches. The person can change it in the app.',
    schema: { type: 'integer', minimum: 1 },
  },
  {
    name: 'newOrder',
    kind: quoted(NEW_ORDERS),
    absent: '`"set"`.',
    about:
      'Which new items a lesson takes. `"set"` takes the next ones in the order the items are written, so put the items in the order they are best learned. `"random"` suits a set with no such order.',
    schema: choice(NEW_ORDERS),
  },
  {
    name: 'lookalikes',
    kind: 'list of lists of item ids',
    absent: 'No prompt is shown beside another.',
    about:
      'Groups of items whose pictures are near twins, such as the flags of Chad and Romania. Each is shown with the others beside it, smaller and unnamed, so the difference can be seen. Each group lists at least two ids of items in this set. Only `image` prompts are shown this way.',
    schema: { type: 'array', items: { type: 'array', minItems: 2, items: { type: 'string' } } },
  },
  {
    name: 'scene',
    kind: 'path, or an object',
    absent: 'Allowed only when the set has no `model3d` prompts.',
    about:
      'The one GLB file that the set\'s `model3d` prompts point into, as a path inside the set\'s folder such as `"scene.glb"`. Written as an object it can also say how the scene is shown: see the scene fields.',
    schema: { oneOf: [PATH, { $ref: '#/definitions/scene' }] },
  },
  {
    name: 'items',
    kind: 'list of items, or of records',
    absent: 'The items are read from `items.json`.',
    about:
      'The items, for a set small enough to keep in one file. A set of more than a handful should put them in `items.json` instead, which holds the same list by itself. When `items.json` exists it is the one that is read. In a set with `cards` the list holds records instead.',
    schema: { type: 'array', minItems: 1 },
  },
  {
    name: 'fields',
    kind: `object: each field's name, with ${quoted(FIELD_KINDS)}`,
    absent: 'The set is a plain list of items.',
    about:
      'For a set of records: every field a record can have, and what it holds. Only a `"text"` field can be typed. Needs `cards`. See sets of records.',
    schema: { type: 'object', minProperties: 1, propertyNames: { pattern: '\\S', not: { const: 'id' } }, additionalProperties: choice(FIELD_KINDS) },
  },
  {
    name: 'cards',
    kind: 'list of card types, at least one',
    absent: 'The set is a plain list of items.',
    about:
      'For a set of records: the kinds of card made from each record, in the order they are taught. Needs `fields`. See sets of records.',
    schema: { type: 'array', minItems: 1, items: { $ref: '#/definitions/card' } },
  },
  {
    name: 'generate',
    kind: 'object',
    absent: 'The items are read from a list.',
    about: 'Builds the items from a rule instead of a list. When it is given, any list of items is ignored. See the generate fields.',
    schema: { $ref: '#/definitions/generate' },
  },
  {
    name: '$schema',
    kind: 'text',
    absent: 'Nothing changes.',
    about:
      'Where an editor can find the schema for this file. The app does not read it. In a vault, `"../.typecard/schema/deck.schema.json"` points at the copy the app keeps there.',
    schema: ANY_TEXT,
  },
]

export const SCENE_FIELDS: readonly Field[] = [
  {
    name: 'src',
    kind: 'path',
    required: true,
    about: 'The GLB file, as a path inside the set\'s folder.',
    schema: PATH,
  },
  {
    name: 'closest',
    kind: 'number above 0, up to 1',
    absent: '0.5.',
    about:
      'How near the view may come to a small part, as a share of the distance that shows the whole scene. 1 never moves in. A hand wants most of itself in view to place a wrist bone (0.72); a whole skeleton has to come in a long way to show a kneecap (0.22).',
    schema: { type: 'number', exclusiveMinimum: 0, maximum: 1 },
  },
  {
    name: 'alone',
    kind: '`true` or `false`',
    absent: '`false`: the rest of the scene is shown faintly around the part asked about.',
    about: 'Show each prompt\'s parts by themselves and nothing else of the scene. For a set of separate objects, such as solid shapes.',
    schema: { type: 'boolean' },
  },
  {
    name: 'frame',
    kind: '`"targets"`, or a list of mesh names',
    absent: 'The view is fitted to the whole scene.',
    about:
      'The meshes the view is fitted to, when the scene holds more than the set asks about. `"targets"` means every mesh an item points at.',
    schema: { oneOf: [{ const: 'targets' }, { type: 'array', minItems: 1, items: { type: 'string', minLength: 1 } }] },
  },
]

export const GENERATE_FIELDS: readonly Field[] = [
  {
    name: 'rule',
    kind: quoted(GENERATE_RULES),
    required: true,
    about: '`"times-tables"` makes one item for every product from `from` × `from` to `to` × `to`.',
    schema: choice(GENERATE_RULES),
  },
  {
    name: 'from',
    kind: 'whole number, 0 or more',
    absent: '2.',
    about: 'The smallest number multiplied.',
    schema: { type: 'integer', minimum: 0 },
  },
  {
    name: 'to',
    kind: 'whole number, no less than `from`',
    absent: '12.',
    about: 'The largest number multiplied.',
    schema: { type: 'integer', minimum: 0 },
  },
]

export const ITEM_FIELDS: readonly Field[] = [
  {
    name: 'id',
    kind: 'text',
    required: true,
    about:
      'What the item is called in the progress log. It must be unlike every other id in the set and must not change once the item has been studied. Short and plain: `"jp"`, `"Au"`, `"frontal"`.',
    schema: TEXT,
  },
  {
    name: 'answers',
    kind: 'list of text, at least one',
    required: true,
    about:
      'Every answer that is accepted. The first is the one that is taught and shown; the rest are other names for the same thing. Each must have at least one letter or digit in it.',
    schema: { type: 'array', minItems: 1, items: TEXT },
  },
  {
    name: 'prompt',
    kind: 'object',
    required: true,
    about: 'What is shown on the card. See the prompt types.',
    schema: { $ref: '#/definitions/prompt' },
  },
  {
    name: 'clue',
    kind: 'text',
    absent: 'Only the first letter is given in the Cue round.',
    about:
      'A few words shown beside the first letter of the answer in the Cue round, the middle of a lesson. It should help recall without giving the answer away: where a word comes from, what a shape has, where a bone sits.',
    schema: ANY_TEXT,
  },
  {
    name: 'explain',
    kind: 'text',
    absent: 'Only the answer is shown after a miss.',
    about: 'One sentence shown with the answer after a miss. It may state the answer.',
    schema: ANY_TEXT,
  },
  {
    name: 'group',
    kind: 'number',
    absent: 'The item is in no block.',
    about:
      'Items with the same number are drawn as one block on the Mastery screen, in order of the number. Use it when the set has parts worth seeing apart, such as countries (1) and territories (2).',
    schema: { type: 'number' },
  },
]

export const CARD_FIELDS: readonly Field[] = [
  {
    name: 'id',
    kind: 'text, without a colon',
    required: true,
    about:
      'What this kind of card is called in the progress log. Each item\'s id is the record\'s id and this one joined by a colon, such as `"on:capital"`, so it must not change once the set has been studied.',
    schema: { type: 'string', pattern: '^[^:]*[^:\\s][^:]*$' },
  },
  {
    name: 'name',
    kind: 'text',
    absent: 'The id is used.',
    about: 'What this kind of card is called in the app, such as "Capitals".',
    schema: TEXT,
  },
  {
    name: 'show',
    kind: 'name of a field',
    required: true,
    about: 'The field that is shown on the card.',
    schema: TEXT,
  },
  {
    name: 'type',
    kind: 'name of a `"text"` field',
    required: true,
    about: 'The field that is typed. It cannot be the field that is shown.',
    schema: TEXT,
  },
  {
    name: 'ask',
    kind: 'text',
    absent: 'Only the field is shown.',
    about:
      'A few words shown with the prompt that say what is wanted, such as "Capital". Two kinds of card that show the same field need one each, or nothing on the card says which is being asked.',
    schema: ANY_TEXT,
  },
  {
    name: 'clue',
    kind: 'name of a `"text"` field',
    absent: 'Only the first letter is given in the Cue round.',
    about: 'The field that holds this kind of card\'s clue. A record without it gets no clue.',
    schema: TEXT,
  },
  {
    name: 'explain',
    kind: 'name of a `"text"` field',
    absent: 'Only the answer is shown after a miss.',
    about: 'The field that holds the sentence shown with the answer after a miss.',
    schema: TEXT,
  },
]

/** A record: its id, and any of the set's fields. Which names are fields is for the loader to say. */
const RECORD: Schema = {
  type: 'object',
  description: 'One record of a set with cards: an id, and a value for each field the record has.',
  required: ['id'],
  properties: { id: TEXT },
  additionalProperties: { anyOf: [TEXT, { type: 'array', minItems: 1, items: TEXT }] },
}

export interface PromptKind {
  type: string
  about: string
  fields: readonly Field[]
  /** A whole item that uses it, as it would be written in items.json. */
  example: unknown
}

const promptType = (type: string): Field => ({
  name: 'type',
  kind: `\`"${type}"\``,
  required: true,
  about: 'Which kind of prompt this is.',
  schema: { const: type },
})

export const PROMPT_KINDS: readonly PromptKind[] = [
  {
    type: 'text',
    about: 'Words or symbols, drawn large on a card. The size is chosen from the length, so keep it to a few words.',
    fields: [
      promptType('text'),
      { name: 'src', kind: 'text', required: true, about: 'The text to show.', schema: TEXT },
    ],
    example: {
      id: 'Au',
      answers: ['gold'],
      prompt: { type: 'text', src: 'Au' },
      clue: 'Latin aurum',
      explain: 'Au is gold, from the Latin aurum.',
    },
  },
  {
    type: 'latex',
    about:
      'A formula, drawn with KaTeX on a card. Remember that a backslash is written twice inside a JSON string: `\\\\times`, `\\\\frac{1}{2}`.',
    fields: [
      promptType('latex'),
      { name: 'src', kind: 'text', required: true, about: 'The LaTeX source, in math mode, without `$` around it.', schema: TEXT },
    ],
    example: {
      id: 'area-circle',
      answers: ['pi r squared', 'pi r^2'],
      prompt: { type: 'latex', src: '\\text{area of a circle of radius } r' },
      explain: 'The area of a circle is pi r squared.',
    },
  },
  {
    type: 'image',
    about:
      'A picture from the set\'s folder, shown without a card around it. SVG, PNG, JPEG and WebP all work. An SVG must have `width`, `height` and `viewBox` on its `<svg>` tag: one with only a `viewBox` has proportions but no size, and is drawn at nothing by nothing.',
    fields: [
      promptType('image'),
      {
        name: 'src',
        kind: 'path',
        required: true,
        about: 'The picture, as a path inside the set\'s folder with forward slashes, such as `"img/jp.svg"`. Capitals must match the file\'s name exactly.',
        schema: { allOf: [TEXT, PATH] },
      },
    ],
    example: { id: 'jp', answers: ['Japan'], prompt: { type: 'image', src: 'img/jp.svg' }, clue: 'a red disc on white' },
  },
  {
    type: 'model3d',
    about:
      'One or more parts of the set\'s 3D scene, lit up while the rest is shown faintly. The set needs `scene` in deck.json. Each target is the name of a mesh in that GLB file.',
    fields: [
      promptType('model3d'),
      {
        name: 'targets',
        kind: 'list of mesh names, at least one',
        required: true,
        about: 'The meshes to light up. A paired bone names both sides: `["parietal-l", "parietal-r"]`.',
        schema: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1 } },
      },
      {
        name: 'views',
        kind: `list of one or two of ${MODEL_VIEWS.map((view) => `\`"${view}"\``).join(', ')}`,
        absent: 'The app picks views that face the first target.',
        about: 'Where to look from: the first while studying, the second in Recall. Named as an anatomy atlas names them.',
        schema: { type: 'array', minItems: 1, maxItems: 2, items: choice(MODEL_VIEWS) },
      },
    ],
    example: {
      id: 'parietal',
      answers: ['parietal', 'parietal bone'],
      prompt: { type: 'model3d', targets: ['parietal-l', 'parietal-r'] },
      clue: 'the roof and upper sides of the head, a pair',
    },
  },
]

/** The names of the fields in a list, for telling a known field from a slip of the keyboard. */
export const namesOf = (fields: readonly Field[]): string[] => fields.map((field) => field.name)

function objectSchema(fields: readonly Field[], about?: string): Schema {
  return {
    type: 'object',
    ...(about ? { description: about } : {}),
    required: fields.filter((field) => field.required).map((field) => field.name),
    additionalProperties: false,
    properties: Object.fromEntries(fields.map((field) => [field.name, { description: plain(field.about), ...field.schema }])),
  }
}

/** Markdown code marks are noise in the hover text an editor shows. */
const plain = (text: string) => text.replace(/`/g, '')

const DRAFT = 'http://json-schema.org/draft-07/schema#'

function definitions(): Schema {
  return {
    item: objectSchema(ITEM_FIELDS, 'One thing to learn: what is shown, and what must be typed.'),
    record: RECORD,
    card: objectSchema(CARD_FIELDS, 'One kind of card made from each record: show one field, type another.'),
    prompt: { oneOf: PROMPT_KINDS.map((kind) => objectSchema(kind.fields, plain(kind.about))) },
    scene: objectSchema(SCENE_FIELDS),
    generate: objectSchema(GENERATE_FIELDS),
  }
}

/** The JSON Schema for a set's deck.json. */
export function deckSchema(): Schema {
  return {
    $schema: DRAFT,
    title: 'Type Card set',
    description: 'deck.json: what a set is called and how it behaves. Its items are here, in items.json beside it, or built by a rule.',
    ...objectSchema(DECK_FIELDS),
    // A set of records has both, and its list holds records. Any other set has neither, and its list holds items.
    dependencies: { fields: ['cards'], cards: ['fields'] },
    if: { required: ['cards'] },
    then: { not: { required: ['generate'] }, properties: { items: { type: 'array', items: { $ref: '#/definitions/record' } } } },
    else: { properties: { items: { type: 'array', items: { $ref: '#/definitions/item' } } } },
    definitions: definitions(),
  }
}

/** The JSON Schema for a set's items.json. */
export function itemsSchema(): Schema {
  return {
    $schema: DRAFT,
    title: 'Type Card items',
    description: 'items.json: the list of a set\'s items, or of its records when deck.json has cards.',
    type: 'array',
    minItems: 1,
    // Which of the two the list holds is said in deck.json, which this file cannot see.
    items: { anyOf: [{ $ref: '#/definitions/item' }, { $ref: '#/definitions/record' }] },
    definitions: definitions(),
  }
}
