// The right hand: the eight carpal bones by name, then the three kinds of
// bone beyond the wrist. Shown raised, fingers up, as hand diagrams are drawn.

const FINGERS = ['first', 'second', 'third', 'fourth', 'fifth']
const carpal = (id, atlas) => ({ id, meshes: [`${atlas}.r`] })

export default {
  deck: {
    id: 'hand',
    name: 'Bones of the hand',
    description: 'The eight carpals of the wrist, then the metacarpals and the three rows of phalanges. A right hand.',
    lessonSize: 8,
  },

  // Stay well back: a wrist bone is named by where it sits among the fingers.
  closest: 0.72,

  spec: {
    fingers_up: true,
    parts: [
      carpal('scaphoid', 'Scaphoid bone'),
      carpal('lunate', 'Lunate bone'),
      carpal('triquetrum', 'Triquetrum bone'),
      carpal('pisiform', 'Pisiform bone'),
      carpal('trapezium', 'Trapezium bone'),
      carpal('trapezoid', 'Trapezoid bone'),
      carpal('capitate', 'Capitate bone'),
      carpal('hamate', 'Hamate bone'),
      { id: 'metacarpals', meshes: FINGERS.map((n) => `${n[0].toUpperCase()}${n.slice(1)} metacarpal bone.r`) },
      { id: 'phalanges-proximal', meshes: FINGERS.map((n) => `Proximal phalanx of ${n} finger of hand.r`) },
      // The thumb has no middle phalanx.
      { id: 'phalanges-middle', meshes: FINGERS.slice(1).map((n) => `Middle phalanx of ${n} finger of hand.r`) },
      { id: 'phalanges-distal', meshes: FINGERS.map((n) => `Distal phalanx of ${n} finger of hand.r`) },
    ],
  },

  // Palm first, then the back of the hand in Recall.
  items: [
    {
      id: 'scaphoid',
      answers: ['scaphoid', 'scaphoid bone'],
      targets: ['scaphoid'],
      clue: 'wrist row nearest the arm, thumb side; boat-shaped',
      explain: 'The scaphoid sits below the thumb in the row nearest the forearm. It is the carpal most often broken.',
    },
    {
      id: 'lunate',
      answers: ['lunate', 'lunate bone'],
      targets: ['lunate'],
      clue: 'wrist row nearest the arm, beside the scaphoid; moon-shaped',
      explain: 'The lunate is the crescent in the middle of the row nearest the forearm.',
    },
    {
      id: 'triquetrum',
      answers: ['triquetrum', 'triquetral', 'triquetrum bone'],
      targets: ['triquetrum'],
      clue: 'wrist row nearest the arm, little-finger side; three-cornered',
      explain: 'The triquetrum is the three-cornered bone on the little-finger side, with the pisiform resting on it.',
    },
    {
      id: 'pisiform',
      answers: ['pisiform', 'pisiform bone'],
      targets: ['pisiform'],
      clue: 'a pea resting on the triquetrum, on the palm side',
      explain: 'The pisiform is the small pea-shaped bone on the palm side of the triquetrum.',
    },
    {
      id: 'trapezium',
      answers: ['trapezium', 'trapezium bone'],
      targets: ['trapezium'],
      clue: 'wrist row nearest the fingers, under the thumb',
      explain: 'The trapezium carries the thumb. Its saddle joint is what lets the thumb swing across the palm.',
    },
    {
      id: 'trapezoid',
      answers: ['trapezoid', 'trapezoid bone'],
      targets: ['trapezoid'],
      clue: 'wrist row nearest the fingers, under the index finger',
      explain: 'The trapezoid is the small wedge under the index finger, between the trapezium and the capitate.',
    },
    {
      id: 'capitate',
      answers: ['capitate', 'capitate bone'],
      targets: ['capitate'],
      clue: 'wrist row nearest the fingers, in the centre; the largest carpal',
      explain: 'The capitate is the largest carpal, in the centre of the wrist under the middle finger.',
    },
    {
      id: 'hamate',
      answers: ['hamate', 'hamate bone'],
      targets: ['hamate'],
      clue: 'wrist row nearest the fingers, little-finger side; it has a hook',
      explain: 'The hamate is on the little-finger side of the far row. A hook of bone stands out from its palm side.',
    },
    {
      id: 'metacarpals',
      answers: ['metacarpals', 'metacarpal', 'metacarpal bones'],
      targets: ['metacarpals'],
      clue: 'the five bones of the palm',
      explain: 'The five metacarpals are the bones of the palm, one behind each finger.',
    },
    {
      id: 'proximal-phalanges',
      answers: ['proximal phalanges', 'proximal phalanx'],
      targets: ['phalanges-proximal'],
      clue: 'the first bone of each finger, next to the palm',
      explain: 'The proximal phalanges are the finger bones nearest the palm. Every finger has one.',
    },
    {
      id: 'middle-phalanges',
      answers: ['middle phalanges', 'middle phalanx', 'intermediate phalanges'],
      targets: ['phalanges-middle'],
      clue: 'the second bone of each finger; the thumb has none',
      explain: 'The middle phalanges are the second bones of the four fingers. The thumb does not have one.',
    },
    {
      id: 'distal-phalanges',
      answers: ['distal phalanges', 'distal phalanx'],
      targets: ['phalanges-distal'],
      clue: 'the bone at each fingertip',
      explain: 'The distal phalanges are the bones of the fingertips, under the nails.',
    },
  ].map((item) => ({ ...item, views: ['anterior', 'posterior'] })),
}
