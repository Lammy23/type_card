// The skull: 22 bones under their 14 names. The first eight can be felt
// through the skin and make the first lesson; the other six are inside.

const pair = (id, atlas) => [
  { id: `${id}-l`, meshes: [`${atlas}.l`] },
  { id: `${id}-r`, meshes: [`${atlas}.r`] },
]

export default {
  deck: {
    id: 'skull',
    name: 'Bones of the skull',
    description: '22 bones under 14 names: the eight you can feel, then the six inside.',
    lessonSize: 8,
  },

  // Paired bones stay two meshes, so the item can point at both sides and the
  // app can face one of them. The teeth are scenery and are never a target.
  spec: {
    parts: [
      { id: 'frontal', meshes: ['Frontal bone'] },
      ...pair('parietal', 'Parietal bone'),
      ...pair('temporal', 'Temporal bone'),
      { id: 'occipital', meshes: ['Occipital bone'] },
      { id: 'sphenoid', meshes: ['Sphenoid bone'] },
      { id: 'ethmoid', meshes: ['Ethmoid bone'] },
      ...pair('nasal', 'Nasal bone'),
      ...pair('lacrimal', 'Lacrimal bone'),
      ...pair('zygomatic', 'Zygomatic bone'),
      ...pair('maxilla', 'Maxilla'),
      ...pair('palatine', 'Palatine bone'),
      ...pair('concha', 'Inferior nasal concha bone'),
      { id: 'vomer', meshes: ['Vomer'] },
      { id: 'mandible', meshes: ['Mandible'] },
      { id: 'teeth-upper', startswith: 'Upper ', collection: 'Teeth' },
      { id: 'teeth-lower', startswith: 'Lower ', collection: 'Teeth' },
    ],
  },

  items: [
    {
      id: 'frontal',
      answers: ['frontal', 'frontal bone'],
      targets: ['frontal'],
      clue: 'the forehead',
      explain: 'The frontal bone is the forehead and the roof of the eye sockets.',
    },
    {
      id: 'parietal',
      answers: ['parietal', 'parietal bone'],
      targets: ['parietal-l', 'parietal-r'],
      clue: 'the roof and upper sides of the head, a pair',
      explain: 'The two parietal bones form the roof and upper sides of the braincase.',
    },
    {
      id: 'temporal',
      answers: ['temporal', 'temporal bone'],
      targets: ['temporal-l', 'temporal-r'],
      clue: 'the temple, around the ear, a pair',
      explain: 'The temporal bones sit at the temples and house the ears.',
    },
    {
      id: 'occipital',
      answers: ['occipital', 'occipital bone'],
      targets: ['occipital'],
      clue: 'the back and base of the head',
      explain: 'The occipital bone is the back and base of the braincase. The spinal cord passes through it.',
    },
    {
      id: 'nasal',
      answers: ['nasal', 'nasal bone'],
      targets: ['nasal-l', 'nasal-r'],
      clue: 'the bridge of the nose, a pair',
      explain: 'The two small nasal bones form the bridge of the nose.',
    },
    {
      id: 'zygomatic',
      answers: ['zygomatic', 'zygomatic bone', 'zygoma'],
      targets: ['zygomatic-l', 'zygomatic-r'],
      clue: 'the cheekbone, a pair',
      explain: 'The zygomatic bones are the cheekbones, below and outside each eye.',
    },
    {
      id: 'maxilla',
      answers: ['maxilla', 'maxillary bone'],
      targets: ['maxilla-l', 'maxilla-r'],
      clue: 'the upper jaw, a pair',
      explain: 'The two maxillae form the upper jaw and hold the upper teeth.',
    },
    {
      id: 'mandible',
      answers: ['mandible'],
      targets: ['mandible'],
      clue: 'the lower jaw',
      explain: 'The mandible is the lower jaw, the only bone of the skull that moves.',
    },
    {
      id: 'sphenoid',
      answers: ['sphenoid', 'sphenoid bone'],
      targets: ['sphenoid'],
      clue: 'butterfly-shaped, behind the eye sockets',
      explain: 'The sphenoid spans the skull behind the eyes and touches every other bone of the braincase.',
    },
    {
      id: 'ethmoid',
      answers: ['ethmoid', 'ethmoid bone'],
      targets: ['ethmoid'],
      clue: 'between the eye sockets, at the roof of the nose',
      explain: 'The ethmoid is a light, spongy bone between the eye sockets.',
    },
    {
      id: 'lacrimal',
      answers: ['lacrimal', 'lacrimal bone'],
      targets: ['lacrimal-l', 'lacrimal-r'],
      clue: 'the inner wall of the eye socket, a pair',
      explain: 'The lacrimal bones are the smallest bones of the face, beside the tear ducts.',
    },
    {
      id: 'palatine',
      answers: ['palatine', 'palatine bone'],
      targets: ['palatine-l', 'palatine-r'],
      clue: 'the back of the roof of the mouth, a pair',
      explain: 'The palatine bones form the back of the hard palate.',
    },
    {
      id: 'inferior-nasal-concha',
      answers: ['inferior nasal concha', 'inferior concha', 'inferior turbinate'],
      targets: ['concha-l', 'concha-r'],
      clue: 'a scroll of bone on the side wall of the nose, a pair',
      explain: 'The inferior nasal conchae are thin scrolls on the side walls of the nose.',
    },
    {
      id: 'vomer',
      answers: ['vomer'],
      targets: ['vomer'],
      clue: 'the lower back part of the wall between the nostrils',
      explain: 'The vomer is the thin blade at the back of the nasal septum.',
    },
  ],
}
