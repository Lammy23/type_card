---
name: typecard-set
description: Make or change a Type Card set in this vault. A set is a folder with deck.json and items.json that the Type Card app turns into flashcards whose answers are typed. Use when asked to make a set, a deck or cards on a topic ("make a set of the noble gases"), to add items to a set or fix one, or to turn a list, a table or an Anki deck into a set.
---

# Making a Type Card set

Type Card shows a prompt and the person types its name. A set is a folder in this vault. The app watches the vault, so a set appears in it as soon as its files are written, and it waits there: the person reads every item in a table and approves the set before they can study it.

A wrong fact in a set is drilled as hard as a right one. So the set has to be right, and where you could not make sure, you have to say so.

Work through the six steps in order. `format.md`, beside this file, has every field and how answers are judged. Read it before step 4.

## 1. Settle what the whole set is

A good set is a closed list: every member of some group, each with one name. Before writing anything, say what the group is and how many members it has: "the 7 noble gases", "the 50 states of the USA", "the 8 carpal bones".

- If the request is open ("a set about the heart"), choose a closed list inside it, say which you chose, and go on. Do not stop to ask unless the choices lead to quite different sets.
- If the list is long, more than about a hundred, say how many items there will be before you write them.
- What suits typing is a name of one to three words. A definition, a sentence or a list as the answer does not. Turn such material round until the answer is a name: show the definition, type the term.
- Decide whether each member has one fact or several. Noble gases by symbol have one: a symbol, and its name. Provinces have several: a name, a capital, a flag, a place on the map. Several facts make a **set of records**: you write each member once, with all its facts, and list the questions to make from them. Say which questions you will make. See step 4.

## 2. Gather every member from a source you can name

Take the list from a source: a standard, a reference work, a table the person gave you, a page you fetched. Count your items against it. A set that is one short teaches that the list is one shorter than it is.

Write the source into `source` in `deck.json`, for a person who wants to verify the set. If the facts are from your own knowledge and you checked them against nothing, write exactly that. Do not name a source you did not use.

## 3. Choose what is shown

| Prompt | Use it when | You must supply |
| --- | --- | --- |
| `text` | The thing to recognise is a word, a symbol or a short phrase | Nothing more |
| `latex` | It is a formula | LaTeX that KaTeX can draw |
| `image` | It is something seen: a flag, a shape, a diagram | A picture file for every item, inside the set's folder |
| `model3d` | It is a part of a 3D object | A GLB file whose meshes are named. Only when the person gives you one |

- What is shown is the thing to recognise. What is typed is its name. "Au" is shown and "gold" is typed, not the other way round, unless the person asks for the symbols.
- **Pictures.** Draw an SVG yourself only when the picture follows exactly from a rule you can compute: a polygon, a chart, a geometric flag. Do not draw from memory something that has to look like the real thing: a bird, an organ, a coat of arms. A wrong picture is a wrong fact. Use files the person gives you, or files from a source whose licence allows it, and name that source and licence in `source`. Every `<svg>` tag needs `width`, `height` and `viewBox`.
- **3D.** You cannot see the model, so you cannot tell whether a view shows the part. Leave `views` out unless the person tells you which to use, and say that the views were not checked.

## 4. Write the files

Make a folder directly inside the vault, named in lower-case words joined by hyphens, and use the same name as the set's `id`. Write `deck.json`, then `items.json` with one item on each line.

For each item:

- **`id`**: short, plain and stable. The symbol, a code or the name in lower case.
- **`answers`**: the name to teach first, then any other name for the same thing. Do not add versions that differ only in capitals, accents, spaces or punctuation, or "St" for "Saint": the app accepts those already. Prefer the short name: everything is typed.
- **`clue`**: a few words that help recall without giving the answer. Where a word comes from, what a shape has, where a bone sits. It is shown beside the first letter of the answer. It must not contain the answer.
- **`explain`**: one sentence shown after a miss. It may state the answer, and should say something that makes it stick.

**When each member has several facts,** write a set of records instead. `deck.json` gets `fields`, which names each fact and says whether it is `"text"`, `"latex"` or `"image"`, and `cards`, which lists the questions: each shows one field and asks for another to be typed. `items.json` then holds one record on each line, written flat: `{"id":"on","name":"Ontario","capital":"Toronto","flag":"img/on.svg"}`. "Sets of records" in `format.md` has a whole example.

- **One question for each fact worth knowing, and no more.** Capital from province and province from capital are two questions. Do not add a kind of card only because the fields allow it.
- **Only a text field can be typed.** A picture can be shown and never asked for.
- **Put the kinds of card in the order they are best learned.** The app teaches one kind at a time: every flag, then every capital.
- **Give `ask` to every kind of card that shows words:** "Capital", "Is the capital of". Two kinds that show the same field look alike without it, and the checker will say so.
- **Leave a field out of a record that has none.** That record then makes no card that needs it.
- **A field with more than one accepted answer is a list,** the one to teach first: `"capital":["Quebec City","Quebec"]`.
- `clue` and `explain` on a card name text fields that hold them. There is no `prompt`, `answers` or `group` in a record.

For the set:

- **Order.** Lessons take items in the order they are written. Put them in the order they are best learned: the common before the rare, or the order the group is always given in. If no order helps, set `"newOrder": "random"`.
- **`lessonSize`**: leave it out, unless the items come in natural groups of another size.
- **Number answers:** set `"mixups": "enter"`, so a slip of one digit that happens to be another answer is not taken as a mix-up.
- **Near twins:** if two pictures can hardly be told apart, list their ids together in `lookalikes`.

## 5. Check, and fix what is reported

Run the checker from the vault folder:

```
node .typecard/typecard.mjs check <set-folder>
```

- An **error** means the app cannot use the set. Fix every one and run it again.
- A **warning** is probably a mistake. Fix it, or be ready to say why it is right.
- A **note** is a fact about the set. Read it. There is nothing to fix.

Run it until there are no errors. If `node` is not found, use the `check_set` tool of the vault's MCP server, `typecard`, if you have it: it runs the same checker. If you have neither, read `format.md` against your files line by line, and say that the checker was not run.

The checker cannot tell whether a fact is true, whether a picture shows what its answer says, or whether a formula draws. Those are yours to verify.

## 6. Say what was not verified

When you report back, say:

- the set's name, its folder and how many items it has;
- where the facts came from;
- everything you could not verify: facts taken from memory, pictures you could not look at, LaTeX you could not draw, 3D views you could not see;
- that the set is now waiting in the app to be checked, where the person reads each item and approves it.

## Changing a set that is already there

- Never change the set's `id` or an item's `id` once it may have been studied. Progress is kept under them.
- Add new items where they belong in the order of learning. Items already learned stay learned wherever they sit.
- In a set of records, a card's `id` is part of every item's id, so it must not change either. A new kind of card can be added at any time: it makes new items and leaves what was learned alone.
- Do not edit the sets that came with the app. `AGENTS.md` at the top of the vault lists them. Copy one under a new folder name and a new `id` instead.
- After a change the set waits to be checked again, and the app marks which items are new or changed.
- Run the checker again.

## What is in this folder

- [format.md](format.md): every field of `deck.json` and `items.json`, every kind of prompt, how answers are judged, and everything the checker looks for.
- [examples/greek-letters](examples/greek-letters): a set of text prompts. 24 letters, the Unicode block as the source, the alphabet's own order, a use of each letter as the clue.
- [examples/polygons](examples/polygons): a set of pictures drawn as SVG, each computed from its number of sides. Note the second names ("septagon" for "heptagon"), and the clue that gives where the name comes from and not the number of sides, which the picture already shows.
