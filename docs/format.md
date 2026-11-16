# The Type Card set format

Type Card is spaced repetition where every answer is typed. A set is what Anki calls a deck: a list of things to learn, each with something shown and something to type. A set is a folder of plain files, so it can be written by hand, by a script or by an agent.

This page is generated from the app's own code. If the app reads a field, it is here.

## The folder

A set is one folder, directly inside the vault. The vault is the folder the app was pointed at.

```
my-vault/
  noble-gases/
    deck.json     what the set is called and how it behaves
    items.json    the items: what is shown and what is typed
    img/          pictures, if the prompts are pictures
    scene.glb     one 3D scene, if the prompts are parts of a model
```

- The folder name is lower-case words joined by hyphens. A folder whose name begins with a dot is not read.
- Only `deck.json` is required. Everything else a set uses must be inside its own folder.
- Paths are written with forward slashes and are relative to the set's folder. Capitals count.
- Files are UTF-8 JSON. Comments and trailing commas are not allowed.

## deck.json

What the set is called and how it behaves. The smallest one that works:

```json
{
  "id": "noble-gases",
  "name": "Noble gases",
  "description": "The seven noble gases by their symbols, in order of atomic number.",
  "source": "IUPAC periodic table of the elements, 2022 edition."
}
```

| Field | Value | Left out | What it is |
| --- | --- | --- | --- |
| `id` | text | Required. | What the set is called in the progress log. Progress is kept under this id, so it must be unlike every other set in the vault and must not change once the set has been studied. Use lower-case words joined by hyphens, the same as the folder name. |
| `name` | text | Required. | The name shown in the app, such as "Flags of the world". |
| `description` | text | Nothing is shown. | One or two sentences shown under the name: how many items, and what order they come in. |
| `source` | text | The checker warns, and the app says no source was given. | Where the facts and files came from, and under what licence if they are someone else's. It is shown at the top of the table the set is checked in before it can be studied, so write it for a person who wants to verify the set. |
| `fold` | `true` or `false` | `true`. | Whether case, accents, punctuation and spaces are ignored when an answer is compared. Leave it on unless they carry meaning, as in a set of chemical formulas where `CO` and `Co` differ. |
| `mixups` | `"instant"` or `"enter"` | `"instant"`. | What happens when the text typed is another item's answer. `"instant"` ends the attempt at once as a mix-up. `"enter"` waits for Enter, which suits sets of numbers, where a slip of one digit often lands on another answer. |
| `nearMiss` | `"hard"` or `"again"` | `"hard"`. | What an answer that is one or two letters off is graded as. `"again"` is stricter: use it when spelling is the point of the set. |
| `lessonSize` | whole number, 1 or more | 8. | How many new items one lesson teaches. The person can change it in the app. |
| `newOrder` | `"set"` or `"random"` | `"set"`. | Which new items a lesson takes. `"set"` takes the next ones in the order the items are written, so put the items in the order they are best learned. `"random"` suits a set with no such order. |
| `lookalikes` | list of lists of item ids | No prompt is shown beside another. | Groups of items whose pictures are near twins, such as the flags of Chad and Romania. Each is shown with the others beside it, smaller and unnamed, so the difference can be seen. Each group lists at least two ids of items in this set. Only `image` prompts are shown this way. |
| `scene` | path, or an object | Allowed only when the set has no `model3d` prompts. | The one GLB file that the set's `model3d` prompts point into, as a path inside the set's folder such as `"scene.glb"`. Written as an object it can also say how the scene is shown: see the scene fields. |
| `items` | list of items, or of records | The items are read from `items.json`. | The items, for a set small enough to keep in one file. A set of more than a handful should put them in `items.json` instead, which holds the same list by itself. When `items.json` exists it is the one that is read. In a set with `cards` the list holds records instead. |
| `fields` | object: each field's name, with `"text"` or `"latex"` or `"image"` | The set is a plain list of items. | For a set of records: every field a record can have, and what it holds. Only a `"text"` field can be typed. Needs `cards`. See sets of records. |
| `cards` | list of card types, at least one | The set is a plain list of items. | For a set of records: the kinds of card made from each record, in the order they are taught. Needs `fields`. See sets of records. |
| `generate` | object | The items are read from a list. | Builds the items from a rule instead of a list. When it is given, any list of items is ignored. See the generate fields. |
| `$schema` | text | Nothing changes. | Where an editor can find the schema for this file. The app does not read it. In a vault, `"../.typecard/schema/deck.schema.json"` points at the copy the app keeps there. |

### The scene fields

When `scene` is written as an object, these are its fields.

| Field | Value | Left out | What it is |
| --- | --- | --- | --- |
| `src` | path | Required. | The GLB file, as a path inside the set's folder. |
| `closest` | number above 0, up to 1 | 0.5. | How near the view may come to a small part, as a share of the distance that shows the whole scene. 1 never moves in. A hand wants most of itself in view to place a wrist bone (0.72); a whole skeleton has to come in a long way to show a kneecap (0.22). |
| `alone` | `true` or `false` | `false`: the rest of the scene is shown faintly around the part asked about. | Show each prompt's parts by themselves and nothing else of the scene. For a set of separate objects, such as solid shapes. |
| `frame` | `"targets"`, or a list of mesh names | The view is fitted to the whole scene. | The meshes the view is fitted to, when the scene holds more than the set asks about. `"targets"` means every mesh an item points at. |

### The generate fields

For a set whose items follow a rule. The only rule there is makes multiplication tables.

| Field | Value | Left out | What it is |
| --- | --- | --- | --- |
| `rule` | `"times-tables"` | Required. | `"times-tables"` makes one item for every product from `from` × `from` to `to` × `to`. |
| `from` | whole number, 0 or more | 2. | The smallest number multiplied. |
| `to` | whole number, no less than `from` | 12. | The largest number multiplied. |

## items.json

A list of the set's items, in the order they are best learned. For any set of more than a handful, write one item on each line, so that a change to one item is a change to one line:

```json
[
  {"id":"He","answers":["helium"],"prompt":{"type":"text","src":"He"},"clue":"Greek helios, the sun","explain":"He is helium, first seen in the light of the sun."},
  {"id":"Ne","answers":["neon"],"prompt":{"type":"text","src":"Ne"},"clue":"Greek neos, new","explain":"Ne is neon, from the Greek for new."}
]
```

| Field | Value | Left out | What it is |
| --- | --- | --- | --- |
| `id` | text | Required. | What the item is called in the progress log. It must be unlike every other id in the set and must not change once the item has been studied. Short and plain: `"jp"`, `"Au"`, `"frontal"`. |
| `answers` | list of text, at least one | Required. | Every answer that is accepted. The first is the one that is taught and shown; the rest are other names for the same thing. Each must have at least one letter or digit in it. |
| `prompt` | object | Required. | What is shown on the card. See the prompt types. |
| `clue` | text | Only the first letter is given in the Cue round. | A few words shown beside the first letter of the answer in the Cue round, the middle of a lesson. It should help recall without giving the answer away: where a word comes from, what a shape has, where a bone sits. |
| `explain` | text | Only the answer is shown after a miss. | One sentence shown with the answer after a miss. It may state the answer. |
| `group` | number | The item is in no block. | Items with the same number are drawn as one block on the Mastery screen, in order of the number. Use it when the set has parts worth seeing apart, such as countries (1) and territories (2). |

## Prompt types

The `prompt` of an item says what is shown on its card. There are 4 kinds. A set usually uses one kind throughout.

### text

Words or symbols, drawn large on a card. The size is chosen from the length, so keep it to a few words.

| Field | Value | Left out | What it is |
| --- | --- | --- | --- |
| `type` | `"text"` | Required. | Which kind of prompt this is. |
| `src` | text | Required. | The text to show. |

```json
{"id":"Au","answers":["gold"],"prompt":{"type":"text","src":"Au"},"clue":"Latin aurum","explain":"Au is gold, from the Latin aurum."}
```

### latex

A formula, drawn with KaTeX on a card. Remember that a backslash is written twice inside a JSON string: `\\times`, `\\frac{1}{2}`.

| Field | Value | Left out | What it is |
| --- | --- | --- | --- |
| `type` | `"latex"` | Required. | Which kind of prompt this is. |
| `src` | text | Required. | The LaTeX source, in math mode, without `$` around it. |

```json
{"id":"area-circle","answers":["pi r squared","pi r^2"],"prompt":{"type":"latex","src":"\\text{area of a circle of radius } r"},"explain":"The area of a circle is pi r squared."}
```

### image

A picture from the set's folder, shown without a card around it. SVG, PNG, JPEG and WebP all work. An SVG must have `width`, `height` and `viewBox` on its `<svg>` tag: one with only a `viewBox` has proportions but no size, and is drawn at nothing by nothing.

| Field | Value | Left out | What it is |
| --- | --- | --- | --- |
| `type` | `"image"` | Required. | Which kind of prompt this is. |
| `src` | path | Required. | The picture, as a path inside the set's folder with forward slashes, such as `"img/jp.svg"`. Capitals must match the file's name exactly. |

```json
{"id":"jp","answers":["Japan"],"prompt":{"type":"image","src":"img/jp.svg"},"clue":"a red disc on white"}
```

### model3d

One or more parts of the set's 3D scene, lit up while the rest is shown faintly. The set needs `scene` in deck.json. Each target is the name of a mesh in that GLB file.

| Field | Value | Left out | What it is |
| --- | --- | --- | --- |
| `type` | `"model3d"` | Required. | Which kind of prompt this is. |
| `targets` | list of mesh names, at least one | Required. | The meshes to light up. A paired bone names both sides: `["parietal-l", "parietal-r"]`. |
| `views` | list of one or two of `"anterior"`, `"posterior"`, `"left"`, `"right"`, `"superior"`, `"inferior"` | The app picks views that face the first target. | Where to look from: the first while studying, the second in Recall. Named as an anatomy atlas names them. |

```json
{"id":"parietal","answers":["parietal","parietal bone"],"prompt":{"type":"model3d","targets":["parietal-l","parietal-r"]},"clue":"the roof and upper sides of the head, a pair"}
```

## Sets of records

Use this when each thing in the set has several facts worth asking about: a province has a name, a capital, a flag and a place on the map. The facts are written once, as a record, and `cards` says which questions to make from them. It is what Anki does with a note and its card types.

deck.json names the fields a record can have and lists the kinds of card:

```json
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
```

items.json then holds the records, one on each line. A record is its `id` and its fields, written flat:

```json
[
  {"id":"on","name":"Ontario","capital":"Toronto","flag":"img/on.svg"},
  {"id":"qc","name":"Quebec","capital":["Quebec City","Quebec"],"flag":"img/qc.svg"}
]
```

These two records and three kinds of card make six items: `on:flag`, `qc:flag`, `on:capital`, `qc:capital`, `on:of`, `qc:of`.

Each entry of `cards` is one kind of card:

| Field | Value | Left out | What it is |
| --- | --- | --- | --- |
| `id` | text, without a colon | Required. | What this kind of card is called in the progress log. Each item's id is the record's id and this one joined by a colon, such as `"on:capital"`, so it must not change once the set has been studied. |
| `name` | text | The id is used. | What this kind of card is called in the app, such as "Capitals". |
| `show` | name of a field | Required. | The field that is shown on the card. |
| `type` | name of a `"text"` field | Required. | The field that is typed. It cannot be the field that is shown. |
| `ask` | text | Only the field is shown. | A few words shown with the prompt that say what is wanted, such as "Capital". Two kinds of card that show the same field need one each, or nothing on the card says which is being asked. |
| `clue` | name of a `"text"` field | Only the first letter is given in the Cue round. | The field that holds this kind of card's clue. A record without it gets no clue. |
| `explain` | name of a `"text"` field | Only the answer is shown after a miss. | The field that holds the sentence shown with the answer after a miss. |

- **A field's value.** A `"text"` field is text, or a list of the answers accepted for it with the one to teach first. When the field is shown, the first is what is shown. A `"latex"` field is LaTeX source. An `"image"` field is a path inside the set's folder. Text fields are the only ones that can be typed.
- **A record need not have every field.** Leave a field out when a record has none, and the record makes no card that needs it. Do not write it as empty text.
- **One kind of card is taught at a time,** in the order `cards` lists them: every flag before any capital. Put first the kind that is best learned first.
- **Ids.** An item's id is the record's id and the card's id joined by a colon. Progress is kept under it, so neither may change once the set has been studied. A kind of card can be added later without touching what has been learned. `lookalikes` names items by these ids: `["td:flag", "ro:flag"]`.
- **What is compared.** Answers are compared only within one kind of card. "Quebec" typed at Ontario's flag is a mix-up with Quebec's flag. "Toronto" typed there is a wrong answer.
- **`ask`.** Two kinds of card that show the same field look alike unless each says what it wants. The checker warns when they do not.
- **Not in a set of records:** `generate`, and 3D prompts. `group` is not written either: each kind of card is its own block on the Mastery screen.

## How an answer is judged

This is what the app does with the answers a set gives it. It decides which answers are worth listing.

- **The first answer is the one that is taught.** A lesson shows it to be copied, then gives its first letter and the clue, then asks for it cold. Only that last round, Recall, is graded.
- **Every other answer is accepted too.** List other names for the same thing, such as "Burma" for "Myanmar". The person can turn any of them off in the app.
- **With `fold` on, only letters and digits count.** Case, accents, punctuation and spaces are ignored, so "cote divoire" is accepted for "Côte d'Ivoire". Do not list those as separate answers.
- **Short spellings are added by the app:** "St Lucia" for "Saint Lucia", "Mt Everest" for "Mount Everest", "Trinidad & Tobago" for "Trinidad and Tobago", "Gambia" for "The Gambia". Do not list those either.
- **A right answer is accepted the moment its last letter is typed.** There is no Enter to press, unless the answer begins a longer one, as "Niger" begins "Nigeria". Then the app waits for Enter or a short pause.
- **Typing another item's answer is a mix-up.** The app records which two items were confused and brings them back together.
- **A slip is a near miss.** One wrong, missing, extra or swapped letter in an answer of 4 letters or more, and two in an answer of 9 or more, counts as a near miss, graded as `nearMiss` says. Shorter answers get none.
- **Everything is typed.** An answer of more than three or four words is slow to type and easy to slip on. Prefer the short name, and put the long one second.

## Checking a set

The checker runs the app's own loader over a set and then looks at the files the set points at. In a vault the app keeps a copy of it in `.typecard`, which needs Node:

```
node .typecard/typecard.mjs check noble-gases
```

Given a vault instead of a set, it checks every set in it. `--json` prints the report as JSON, and `--strict` counts warnings as failures. It exits with 0 when nothing fails and 1 when something does.

Where `node` is not found, the `check_set` tool of the vault's MCP server runs the same checker. That server starts with the Node that comes with Type Card.

The checker cannot tell whether a fact is true, whether a picture shows what its answer says, or whether a LaTeX formula draws. Those are for whoever wrote the set to verify, and for the person to see when they check the set in the app.

### Errors

The app cannot use the set as it is.

- `json`: deck.json or items.json is not valid JSON.
- `load`: The app cannot load the set: a field is missing or of the wrong kind, two items share an id, an answer has nothing to type in it, `lookalikes` names an item that is not there, a 3D prompt has no scene, or a card names a field that `fields` does not have.
- `same-id`: Two sets in the vault have the same id. Only one of them would be loaded.
- `picture-missing`: An image prompt names a file that is not in the set's folder. Capitals count.
- `picture-size`: An SVG picture has no `width`, `height` or `viewBox` on its `<svg>` tag, so it has no size to be drawn at.
- `scene-missing`: The file named by `scene` is not in the set's folder.
- `scene-unreadable`: The file named by `scene` is not a GLB file.
- `scene-part`: A 3D prompt, or `scene.frame`, names a mesh that is not in the scene.

### Warnings

The set loads, and something in it is probably a mistake. Fix it, or be ready to say why it is right.

- `unknown-field`: A field the app does not read, which is usually a misspelling: `explanation` for `explain`, `answer` for `answers`.
- `items-ignored`: Items are given in two places, and one of them is not read.
- `no-source`: deck.json has no `source`, so whoever checks the set cannot tell where its facts came from.
- `same-prompt`: Two items show exactly the same prompt, so nothing on the card says which answer is wanted. In a set of records, two kinds of card that show the same field need a different `ask` each.
- `card-unused`: In a set of records, a kind of card that no record has both fields for, a record that makes no card at all, or a field that no card uses.
- `answer-spacing`: An answer begins or ends with a space, or has two spaces together.
- `answer-twice`: An item lists an answer that is already accepted because of another: the same words in other capitals, or a short spelling the app adds itself, such as St for Saint.
- `picture-kind`: A picture is not an SVG, PNG, JPEG, WebP, GIF or AVIF file by its name.
- `latex-braces`: A LaTeX prompt opens more braces than it closes, or closes more than it opens.

### Notes

Facts about the set that are worth knowing. There is nothing to fix.

- `shared-answer`: An answer is accepted by more than one item. That is allowed. Typing it can then never be counted as a mix-up between those items. In a set of records only items of the same kind of card are compared.
- `answer-begins`: An answer begins another item's answer, as Niger begins Nigeria. That is allowed. The app waits for Enter or a short pause before it accepts the shorter one.
