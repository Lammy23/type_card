/**
 * Writes the two worked examples that go into every vault with the agent
 * skill: kit/skill/examples/greek-letters (text prompts) and
 * kit/skill/examples/polygons (pictures drawn as SVG).
 *
 *   node tools/build-kit-examples.mjs
 *
 * They are real sets, held to the checker by a test, and small enough for an
 * agent to read whole.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'kit', 'skill', 'examples')

const write = (path, text) => {
  const file = join(out, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
}
const pretty = (value) => `${JSON.stringify(value, null, 2)}\n`
/** One item on each line, so a change to one item is a change to one line. */
const lines = (items) => `[\n${items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')}\n]\n`

rmSync(out, { recursive: true, force: true })

// ---------------------------------------------------------------- Greek letters

/** Lower-case letter, its name, its place in the alphabet, and something it stands for. */
const GREEK = [
  ['α', 'alpha', 'an angle; the first of anything'],
  ['β', 'beta', 'a second angle; a test version'],
  ['γ', 'gamma', 'the rays with the most energy'],
  ['δ', 'delta', 'a small change'],
  ['ε', 'epsilon', 'a number as small as you like'],
  ['ζ', 'zeta', 'the sixth letter, and the Z of this alphabet'],
  ['η', 'eta', 'efficiency'],
  ['θ', 'theta', 'the usual name for an angle'],
  ['ι', 'iota', 'the smallest letter: "not one ..."'],
  ['κ', 'kappa', 'curvature'],
  ['λ', 'lambda', 'wavelength'],
  ['μ', 'mu', 'micro: a millionth'],
  ['ν', 'nu', 'frequency'],
  ['ξ', 'xi', 'the letter between nu and omicron'],
  ['ο', 'omicron', 'the "little o"'],
  ['π', 'pi', 'a circle\'s circumference over its diameter'],
  ['ρ', 'rho', 'density'],
  ['σ', 'sigma', 'standard deviation'],
  ['τ', 'tau', 'torque; a time constant'],
  ['υ', 'upsilon', 'the letter between tau and phi'],
  ['φ', 'phi', 'the golden ratio'],
  ['χ', 'chi', 'the squared test in statistics'],
  ['ψ', 'psi', 'the wave function'],
  ['ω', 'omega', 'the last of anything; the "great o"'],
]
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth', 'twenty-first', 'twenty-second', 'twenty-third', 'last']

write(
  'greek-letters/deck.json',
  pretty({
    id: 'greek-letters',
    name: 'Greek letters',
    description: 'The 24 letters of the Greek alphabet in lower case, in alphabetical order.',
    source: 'The modern Greek alphabet as given in the Unicode Greek and Coptic block (U+03B1 to U+03C9, without final sigma). The uses in the clues are the common ones in mathematics and physics.',
  }),
)
write(
  'greek-letters/items.json',
  lines(
    GREEK.map(([letter, name, use], index) => ({
      id: name,
      answers: [name],
      prompt: { type: 'text', src: letter },
      clue: use,
      explain: `${letter} is ${name}, the ${ORDINALS[index]} letter of the Greek alphabet.`,
    })),
  ),
)

// ---------------------------------------------------------------- Polygons

/** Sides, the name taught, other names accepted, and where the name comes from. */
const POLYGONS = [
  [3, 'triangle', ['trigon'], 'Latin tri, three, and angulus, corner'],
  [4, 'square', ['regular quadrilateral'], 'Latin quadra, a square'],
  [5, 'pentagon', [], 'Greek pente, five'],
  [6, 'hexagon', [], 'Greek hex, six'],
  [7, 'heptagon', ['septagon'], 'Greek hepta, seven'],
  [8, 'octagon', [], 'Greek okto, eight'],
  [9, 'nonagon', ['enneagon'], 'Latin nonus, ninth'],
  [10, 'decagon', [], 'Greek deka, ten'],
  [11, 'hendecagon', ['undecagon'], 'Greek hendeka, eleven'],
  [12, 'dodecagon', [], 'Greek dodeka, twelve'],
]

/** A regular polygon with one side flat along the bottom, in a 240 by 240 picture. */
function polygonSvg(sides) {
  const points = []
  for (let corner = 0; corner < sides; corner++) {
    // Start half a step round from straight down, so the bottom side is level.
    const angle = Math.PI / 2 + Math.PI / sides + (corner * 2 * Math.PI) / sides
    points.push(`${(120 + 100 * Math.cos(angle)).toFixed(1)},${(120 + 100 * Math.sin(angle)).toFixed(1)}`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">
  <polygon points="${points.join(' ')}" fill="#dbe6fb" stroke="#2353c4" stroke-width="4" stroke-linejoin="round"/>
</svg>
`
}

write(
  'polygons/deck.json',
  pretty({
    id: 'polygons',
    name: 'Regular polygons',
    description: 'Ten regular polygons by name, from three sides to twelve.',
    source: 'Names as in any school geometry text. The pictures were drawn for this set by tools/build-kit-examples.mjs, each from its number of sides, and are free to use.',
    lessonSize: 5,
  }),
)
write(
  'polygons/items.json',
  lines(
    POLYGONS.map(([sides, name, others, origin]) => ({
      id: name,
      answers: [name, ...others],
      prompt: { type: 'image', src: `img/${sides}.svg` },
      clue: origin,
      explain: `A polygon with ${sides} sides is a ${name}.`,
    })),
  ),
)
for (const [sides] of POLYGONS) write(`polygons/img/${sides}.svg`, polygonSvg(sides))

console.log(`wrote ${GREEK.length} Greek letters and ${POLYGONS.length} polygons to kit/skill/examples`)
