import { CHECKS, type Level } from '../sets/check.ts'
import { nearSlack } from '../answers/distance.ts'
import { CARD_FIELDS, DECK_FIELDS, GENERATE_FIELDS, ITEM_FIELDS, PROMPT_KINDS, SCENE_FIELDS, type Field } from './format.ts'
import { SPELLING_RULES } from '../answers/spelling.ts'

/**
 * The format reference, as Markdown. It is put together from the same lists
 * the loader's schema and the checker are built from, so a field or a check
 * cannot be added to the app without appearing here.
 */
export function formatReference(): string {
  return `${[
    INTRO,
    FOLDER,
    section('deck.json', DECK_INTRO, DECK_FIELDS),
    section('The scene fields', SCENE_INTRO, SCENE_FIELDS, 3),
    section('The generate fields', GENERATE_INTRO, GENERATE_FIELDS, 3),
    section('items.json', ITEMS_INTRO, ITEM_FIELDS),
    prompts(),
    section('Sets of records', RECORDS_INTRO, CARD_FIELDS) + RECORDS_RULES,
    judging(),
    checks(),
  ].join('\n\n')}\n`
}

const INTRO = `# The Type Card set format

Type Card is spaced repetition where every answer is typed. A set is what Anki calls a deck: a list of things to learn, each with something shown and something to type. A set is a folder of plain files, so it can be written by hand, by a script or by an agent.

This page is generated from the app's own code. If the app reads a field, it is here.`

const FOLDER = `## The folder

A set is one folder, directly inside the vault. The vault is the folder the app was pointed at.

\`\`\`
my-vault/
  noble-gases/
    deck.json     what the set is called and how it behaves
    items.json    the items: what is shown and what is typed
    img/          pictures, if the prompts are pictures
    scene.glb     one 3D scene, if the prompts are parts of a model
\`\`\`

- The folder name is lower-case words joined by hyphens. A folder whose name begins with a dot is not read.
- Only \`deck.json\` is required. Everything else a set uses must be inside its own folder.
- Paths are written with forward slashes and are relative to the set's folder. Capitals count.
- Files are UTF-8 JSON. Comments and trailing commas are not allowed.`

const DECK_INTRO = `What the set is called and how it behaves. The smallest one that works:

\`\`\`json
{
  "id": "noble-gases",
  "name": "Noble gases",
  "description": "The seven noble gases by their symbols, in order of atomic number.",
  "source": "IUPAC periodic table of the elements, 2022 edition."
}
\`\`\``

const SCENE_INTRO = 'When `scene` is written as an object, these are its fields.'

const GENERATE_INTRO = 'For a set whose items follow a rule. The only rule there is makes multiplication tables.'

const ITEMS_INTRO = `A list of the set's items, in the order they are best learned. For any set of more than a handful, write one item on each line, so that a change to one item is a change to one line:

\`\`\`json
[
  {"id":"He","answers":["helium"],"prompt":{"type":"text","src":"He"},"clue":"Greek helios, the sun","explain":"He is helium, first seen in the light of the sun."},
  {"id":"Ne","answers":["neon"],"prompt":{"type":"text","src":"Ne"},"clue":"Greek neos, new","explain":"Ne is neon, from the Greek for new."}
]
\`\`\``

const RECORDS_INTRO = `Use this when each thing in the set has several facts worth asking about: a province has a name, a capital, a flag and a place on the map. The facts are written once, as a record, and \`cards\` says which questions to make from them. It is what Anki does with a note and its card types.

deck.json names the fields a record can have and lists the kinds of card:

\`\`\`json
{
  "id": "canada",
  "name": "Provinces and territories of Canada",
  "source": "Statistics Canada, Standard Geographical Classification 2021.",
  "fields": { "name": "text", "capital": "text", "flag": "image" },
  "cards": [
    { "id": "flag", "name": "Flags", "show": "flag", "type": "name" },
    { "id": "capital", "name": "Capitals", "show": "name", "type": "capital", "ask": "Capital" },
    { "id": "of", "name": "Capital of", "show": "capital", "type": "name", "ask": "Capital of" }
  ]
}
\`\`\`

items.json then holds the records, one on each line. A record is its \`id\` and its fields, written flat:

\`\`\`json
[
  {"id":"on","name":"Ontario","capital":"Toronto","flag":"img/on.svg"},
  {"id":"qc","name":"Quebec","capital":["Quebec City","Quebec"],"flag":"img/qc.svg"}
]
\`\`\`

These two records and three kinds of card make six items: \`on:flag\`, \`qc:flag\`, \`on:capital\`, \`qc:capital\`, \`on:of\`, \`qc:of\`.

Each entry of \`cards\` is one kind of card:`

const RECORDS_RULES = `

- **A field's value.** A \`"text"\` field is text, or a list of the answers accepted for it with the one to teach first. When the field is shown, the first is what is shown. A \`"latex"\` field is LaTeX source. An \`"image"\` field is a path inside the set's folder. Text fields are the only ones that can be typed.
- **A record need not have every field.** Leave a field out when a record has none, and the record makes no card that needs it. Do not write it as empty text.
- **One kind of card is taught at a time,** in the order \`cards\` lists them: every flag before any capital. Put first the kind that is best learned first.
- **Ids.** An item's id is the record's id and the card's id joined by a colon. Progress is kept under it, so neither may change once the set has been studied. A kind of card can be added later without touching what has been learned. \`lookalikes\` names items by these ids: \`["td:flag", "ro:flag"]\`.
- **What is compared.** Answers are compared only within one kind of card. "Quebec" typed at Ontario's flag is a mix-up with Quebec's flag. "Toronto" typed there is a wrong answer.
- **\`ask\`.** Two kinds of card that show the same field look alike unless each says what it wants. The checker warns when they do not.
- **Not in a set of records:** \`generate\`, and 3D prompts. \`group\` is not written either: each kind of card is its own block on the Mastery screen.`

function section(title: string, intro: string, fields: readonly Field[], depth = 2): string {
  return `${'#'.repeat(depth)} ${title}\n\n${intro}\n\n${table(fields)}`
}

function table(fields: readonly Field[]): string {
  const rows = fields.map((field) => `| \`${field.name}\` | ${cell(field.kind)} | ${field.required ? 'Required.' : cell(field.absent ?? '')} | ${cell(field.about)} |`)
  return ['| Field | Value | Left out | What it is |', '| --- | --- | --- | --- |', ...rows].join('\n')
}

/** A pipe would end the table cell it is in. */
const cell = (text: string) => text.replace(/\|/g, '\\|')

function prompts(): string {
  const kinds = PROMPT_KINDS.map(
    (kind) => `### ${kind.type}\n\n${kind.about}\n\n${table(kind.fields)}\n\n\`\`\`json\n${JSON.stringify(kind.example)}\n\`\`\``,
  )
  return `## Prompt types

The \`prompt\` of an item says what is shown on its card. There are ${PROMPT_KINDS.length} kinds. A set usually uses one kind throughout.

${kinds.join('\n\n')}`
}

function judging(): string {
  const short = SPELLING_RULES.map((rule) => `"${rule.example[1]}" for "${rule.example[0]}"`).join(', ')
  // The lengths at which one more slip is forgiven, read from the rule itself.
  const lengths = Array.from({ length: 40 }, (_, index) => index + 1)
  const one = lengths.find((length) => nearSlack(length) === 1)
  const two = lengths.find((length) => nearSlack(length) === 2)
  return `## How an answer is judged

This is what the app does with the answers a set gives it. It decides which answers are worth listing.

- **The first answer is the one that is taught.** A lesson shows it to be copied, then gives its first letter and the clue, then asks for it cold. Only that last round, Recall, is graded.
- **Every other answer is accepted too.** List other names for the same thing, such as "Burma" for "Myanmar". The person can turn any of them off in the app.
- **With \`fold\` on, only letters and digits count.** Case, accents, punctuation and spaces are ignored, so "cote divoire" is accepted for "Côte d'Ivoire". Do not list those as separate answers.
- **Short spellings are added by the app:** ${short}. Do not list those either.
- **A right answer is accepted the moment its last letter is typed.** There is no Enter to press, unless the answer begins a longer one, as "Niger" begins "Nigeria". Then the app waits for Enter or a short pause.
- **Typing another item's answer is a mix-up.** The app records which two items were confused and brings them back together.
- **A slip is a near miss.** One wrong, missing, extra or swapped letter in an answer of ${one} letters or more, and two in an answer of ${two} or more, counts as a near miss, graded as \`nearMiss\` says. Shorter answers get none.
- **Everything is typed.** An answer of more than three or four words is slow to type and easy to slip on. Prefer the short name, and put the long one second.`
}

function checks(): string {
  const level = (wanted: Level, title: string, about: string) => {
    const lines = Object.entries(CHECKS)
      .filter(([, check]) => check.level === wanted)
      .map(([code, check]) => `- \`${code}\`: ${check.about}`)
    return `### ${title}\n\n${about}\n\n${lines.join('\n')}`
  }
  return `## Checking a set

The checker runs the app's own loader over a set and then looks at the files the set points at. In a vault the app keeps a copy of it in \`.typecard\`, which needs Node:

\`\`\`
node .typecard/typecard.mjs check noble-gases
\`\`\`

Given a vault instead of a set, it checks every set in it. \`--json\` prints the report as JSON, and \`--strict\` counts warnings as failures. It exits with 0 when nothing fails and 1 when something does.

Where \`node\` is not found, the \`check_set\` tool of the vault's MCP server runs the same checker. That server starts with the Node that comes with Type Card.

The checker cannot tell whether a fact is true, whether a picture shows what its answer says, or whether a LaTeX formula draws. Those are for whoever wrote the set to verify, and for the person to see when they check the set in the app.

${level('error', 'Errors', 'The app cannot use the set as it is.')}

${level('warning', 'Warnings', 'The set loads, and something in it is probably a mistake. Fix it, or be ready to say why it is right.')}

${level('note', 'Notes', 'Facts about the set that are worth knowing. There is nothing to fix.')}`
}
