// The whole skeleton by its main bones and groups of bones: 24 names.
// Heavy meshes are thinned, since the body is seen whole and from a distance.

const both = (...names) => names.flatMap((name) => [`${name}.l`, `${name}.r`])
const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth']
const FINGERS = ['first', 'second', 'third', 'fourth', 'fifth']
const range = (from, to) => Array.from({ length: to - from + 1 }, (_unused, index) => from + index)

const SKULL = [
  'Frontal bone',
  'Occipital bone',
  'Sphenoid bone',
  'Ethmoid bone',
  'Vomer',
  ...both('Parietal bone', 'Temporal bone', 'Nasal bone', 'Lacrimal bone', 'Zygomatic bone', 'Maxilla', 'Palatine bone', 'Inferior nasal concha bone'),
]

const phalanges = (limb) => [
  ...both(...FINGERS.map((n) => `Proximal phalanx of ${n} finger of ${limb}`)),
  ...both(...FINGERS.slice(1).map((n) => `Middle phalanx of ${n} finger of ${limb}`)),
  ...both(...FINGERS.map((n) => `Distal phalanx of ${n} finger of ${limb}`)),
]

const item = (id, answers, views, clue, explain, targets = [id]) => ({ id, answers, targets, views, clue, explain })
const FRONT = ['anterior']
const BACK = ['posterior']
const SIDE = ['left']

export default {
  deck: {
    id: 'skeleton',
    name: 'Bones of the body',
    description: 'The skeleton by its main bones and groups of bones: 24 names from skull to toes.',
    lessonSize: 8,
  },

  // Come in close: at whole-body distance a kneecap is a speck.
  closest: 0.22,

  spec: {
    max_triangles: 2500,
    parts: [
      { id: 'skull', meshes: SKULL },
      { id: 'teeth-upper', startswith: 'Upper ', collection: 'Teeth' },
      { id: 'mandible', meshes: ['Mandible'] },
      { id: 'teeth-lower', startswith: 'Lower ', collection: 'Teeth' },
      { id: 'clavicle', meshes: both('Clavicle') },
      { id: 'scapula', meshes: both('Scapula') },
      { id: 'sternum', meshes: ['Manubrium of sternum', 'Body of sternum', 'Xiphoid process'] },
      { id: 'ribs', meshes: both(...ORDINALS.map((n) => `${n} rib`)) },
      { id: 'costal-cartilage', meshes: both(...ORDINALS.slice(0, 10).map((n) => `Costal cartilage of ${n.toLowerCase()} rib`)) },
      { id: 'humerus', meshes: both('Humerus') },
      { id: 'radius', meshes: both('Radius') },
      { id: 'ulna', meshes: both('Ulna') },
      {
        id: 'carpals',
        meshes: both('Scaphoid bone', 'Lunate bone', 'Triquetrum bone', 'Pisiform bone', 'Trapezium bone', 'Trapezoid bone', 'Capitate bone', 'Hamate bone'),
      },
      { id: 'metacarpals', meshes: both(...FINGERS.map((n) => `${n[0].toUpperCase()}${n.slice(1)} metacarpal bone`)) },
      { id: 'phalanges-hand', meshes: phalanges('hand').filter((name) => !name.startsWith('Middle phalanx of first')) },
      { id: 'cervical', meshes: ['Atlas (C1)', 'Axis (C2)', ...range(3, 7).map((n) => `Vertebra C${n}`)] },
      { id: 'thoracic', meshes: range(1, 12).map((n) => `Vertebra T${n}`) },
      { id: 'lumbar', meshes: range(1, 5).map((n) => `Vertebra L${n}`) },
      { id: 'sacrum', meshes: ['Sacrum'] },
      { id: 'coccyx', meshes: ['Coccyx'] },
      { id: 'hip', meshes: both('Hip bone') },
      { id: 'femur', meshes: both('Femur') },
      { id: 'patella', meshes: both('Patella') },
      { id: 'tibia', meshes: both('Tibia') },
      { id: 'fibula', meshes: both('Fibula') },
      {
        id: 'tarsals',
        meshes: both('Calcaneus', 'Talus', 'Navicular bone', 'Cuboid bone', 'Medial cuneiform bone', 'Intermediate cuneiform bone', 'Lateral cuneiform bone'),
      },
      { id: 'metatarsals', meshes: both(...FINGERS.map((n) => `${n[0].toUpperCase()}${n.slice(1)} metatarsal bone`)) },
      { id: 'phalanges-foot', meshes: phalanges('foot').filter((name) => !name.startsWith('Middle phalanx of first')) },
    ],
  },

  items: [
    item('skull', ['skull', 'cranium'], FRONT, 'the head', 'The skull is 22 bones: the braincase and the face. It has a set of its own.', ['skull', 'teeth-upper']),
    item('mandible', ['mandible', 'jawbone', 'lower jaw'], FRONT, 'the lower jaw', 'The mandible is the lower jaw, the only bone of the head that moves.', ['mandible', 'teeth-lower']),
    item('clavicle', ['clavicle', 'collarbone'], FRONT, 'the collarbone', 'The clavicle is the collarbone, a strut from the breastbone to the shoulder.'),
    item('scapula', ['scapula', 'shoulder blade'], BACK, 'the shoulder blade', 'The scapula is the shoulder blade, a flat triangle on the back of the ribs.'),
    item('sternum', ['sternum', 'breastbone'], FRONT, 'the breastbone', 'The sternum is the breastbone, at the front of the chest where the ribs meet.'),
    item('ribs', ['ribs', 'rib'], FRONT, 'twelve pairs around the chest', 'There are twelve pairs of ribs. They curve from the spine round to the front of the chest.'),
    item('humerus', ['humerus'], FRONT, 'the upper arm', 'The humerus is the single bone of the upper arm, from shoulder to elbow.'),
    item('radius', ['radius'], FRONT, 'the forearm, thumb side', 'The radius is the forearm bone on the thumb side. It turns around the ulna when the hand turns over.'),
    item('ulna', ['ulna'], FRONT, 'the forearm, little-finger side', 'The ulna is the forearm bone on the little-finger side. Its upper end is the point of the elbow.'),
    item('carpals', ['carpals', 'carpal bones', 'carpal'], FRONT, 'the eight small bones of each wrist', 'The carpals are the eight small bones of the wrist. They have a set of their own.'),
    item('metacarpals', ['metacarpals', 'metacarpal', 'metacarpal bones'], FRONT, 'the five bones of each palm', 'The metacarpals are the five bones of the palm, between the wrist and the fingers.'),
    item(
      'phalanges',
      ['phalanges', 'phalanx'],
      FRONT,
      'the bones of the fingers and toes',
      'The phalanges are the bones of the fingers and the toes: three in each, two in each thumb and big toe.',
      ['phalanges-hand', 'phalanges-foot'],
    ),
    item('cervical-vertebrae', ['cervical vertebrae', 'cervical', 'cervical spine'], SIDE, 'the seven vertebrae of the neck', 'The seven cervical vertebrae are the neck. The top two, the atlas and the axis, carry and turn the head.', ['cervical']),
    item('thoracic-vertebrae', ['thoracic vertebrae', 'thoracic', 'thoracic spine'], SIDE, 'the twelve vertebrae the ribs join', 'The twelve thoracic vertebrae are the part of the spine the ribs are attached to.', ['thoracic']),
    item('lumbar-vertebrae', ['lumbar vertebrae', 'lumbar', 'lumbar spine'], SIDE, 'the five vertebrae of the lower back', 'The five lumbar vertebrae are the lower back. They are the largest, since they carry the most weight.', ['lumbar']),
    item('sacrum', ['sacrum'], BACK, 'five vertebrae fused into one, between the hips', 'The sacrum is five vertebrae fused into a wedge between the two hip bones.'),
    item('coccyx', ['coccyx', 'tailbone'], BACK, 'the tailbone', 'The coccyx is the tailbone, a few small vertebrae fused at the very end of the spine.'),
    item('hip-bone', ['hip bone', 'coxal bone', 'os coxae', 'innominate bone'], FRONT, 'each half of the pelvis', 'The two hip bones, with the sacrum between them, make the pelvis. Each is three bones fused: ilium, ischium and pubis.', ['hip']),
    item('femur', ['femur', 'thigh bone'], FRONT, 'the thigh', 'The femur is the thigh bone, the longest and strongest bone of the body.'),
    item('patella', ['patella', 'kneecap'], FRONT, 'the kneecap', 'The patella is the kneecap, a bone that sits inside the tendon in front of the knee.'),
    item('tibia', ['tibia', 'shin bone'], FRONT, 'the shin, the thicker bone of the lower leg', 'The tibia is the shin bone. It carries the weight of the body between knee and ankle.'),
    item('fibula', ['fibula'], FRONT, 'the thin bone on the outside of the lower leg', 'The fibula is the slender bone beside the tibia. Its lower end is the bump on the outside of the ankle.'),
    item('tarsals', ['tarsals', 'tarsal bones', 'tarsal'], FRONT, 'the seven bones of each ankle and heel', 'The tarsals are the seven bones of the ankle and the back of the foot. The largest is the heel bone.'),
    item('metatarsals', ['metatarsals', 'metatarsal', 'metatarsal bones'], FRONT, 'the five long bones of each foot', 'The metatarsals are the five long bones of the foot, between the ankle and the toes.'),
  ],
}
