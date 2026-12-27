import * as THREE from 'three';
import { PEOPLE } from '../config/tuning.js';
import { createHeroMesh, heroAssetReady, HERO_RIM } from './HeroModel.js';
import { BONES, PARENT, B } from './HeroRig.js';
import { composePerson, peopleMaterial, peopleReady, setSkeleton } from './People.js';
import { SKIN_TONES, FACE_TYPES, faceUV, torsoUV, armUV, skinRow, WHITE_UV, FACE_V0, HERO_SKIN, HERO_HAIR, faceAtlas } from './FacePainter.js';

// Humanoid built from rounded primitives (prisms, ellipsoids, lofts), skinned to a 36-bone
// skeleton: pelvis, a three-part spine, chest, neck and head; collarbones, upper arms, forearms,
// hands with the index finger, the other three together and the thumb, each with two joints; thighs, shins, feet and toes. Vertices near
// a joint are shared between the two bones that meet there, so elbows, knees, the waist and the
// ankles bend smoothly instead of opening up. Still one draw call per character. Two levels of detail:
// LOD 0 has the full face (eyes, brows, nose, mouth, ears), clothing details and accessories;
// LOD 1 keeps the silhouette and colours for characters further away.
//
// Frame: the character faces +z, its left side is +x, feet at y = 0, about 1.8 m tall.

/** Joint positions in the bind pose (arms hanging down, facing +z). */
export const JOINT = [
  [0, 0, 0],
  [0, 0.95, 0],
  [0, 1.0, 0],
  [0, 1.2, 0],
  [0, 1.47, 0],
  [0, 1.55, 0],
  [0.22, 1.42, 0],
  [0.24, 1.14, 0],
  [-0.22, 1.42, 0],
  [-0.24, 1.14, 0],
  [0.1, 0.93, 0],
  [0.1, 0.5, 0],
  [-0.1, 0.93, 0],
  [-0.1, 0.5, 0],
  [0, 1.07, 0],
  [0, 1.135, 0],
  [0.04, 1.41, -0.01],
  [-0.04, 1.41, -0.01],
  [0.241, 0.878, 0.008],
  [-0.241, 0.878, 0.008],
  [0.242, 0.808, 0.012],
  [-0.242, 0.808, 0.012],
  [0.232, 0.842, 0.04],
  [-0.232, 0.842, 0.04],
  [0.1, 0.085, -0.004],
  [-0.1, 0.085, -0.004],
  [0.1, 0.022, 0.105],
  [-0.1, 0.022, 0.105],
  [0.247, 0.804, 0.04],
  [-0.247, 0.804, 0.04],
  [0.238, 0.769, 0.042],
  [-0.238, 0.769, 0.042],
  [0.237, 0.77, 0.008],
  [-0.237, 0.77, 0.008],
  [0.223, 0.813, 0.062],
  [-0.223, 0.813, 0.062],
];
export const BONE_COUNT = BONES.length;
export { B };

// ------------------------------------------------------------------ palettes
// (The tones most people here have come up more often.)
const SKIN = [1, 2, 2, 3, 3, 0, 1, 2, 4, 3, 2, 5, 1, 3].map((i) => SKIN_TONES[i]);
const HAIR_NATURAL = ['#141210', '#1c1512', '#2a1d15', '#33231a', '#1a1411', '#3f2a1c', '#241812', '#5e4028', '#17120f'];
const HAIR_GREY = ['#8f8f8f', '#b4b4b0', '#d8d8d2', '#efefea'];
const HAIR_DYED = ['#7d5230', '#6e2f22', '#a8763f', '#4a2030'];
const EYES = ['#3b2414', '#5a3a1e', '#2e5d8a', '#3f7a4a', '#6b6b4a', '#1c1c1c'];
const BRIGHT = ['#8f3b44', '#3f6f78', '#c2a24a', '#a8683a', '#3f7a70', '#7d4a68', '#3a5f85', '#64784a', '#5d4a7a', '#7d2c33'];
const SOFT = ['#f4f1e8', '#e9e2d0', '#cfd8dc', '#b8c5d6', '#f6c6c6', '#c7e8d8', '#f3e1a8', '#d9c2ef'];
const DARK = ['#22223b', '#2b2d42', '#1d3557', '#3d405b', '#283618', '#3a2e39', '#4a4e69', '#111418'];
const DENIM = ['#2b4c7e', '#34567f', '#1f3657', '#4a6fa5', '#23272e', '#5d6d7e'];
const CHINOS = ['#c9b79c', '#a89880', '#6c757d', '#4b5320', '#8d6e63', '#2b2d42'];
const SUIT = ['#1f2533', '#2b2f3a', '#3b3f4a', '#4a4236', '#24324a', '#5b5f66'];
const SHOE = { sneakers: ['#e4e4e0', '#222222', '#6b2a2e', '#1d3557', '#5c6066', '#3b3f46'], boots: ['#5a3a22', '#2b1d14', '#1a1a1a', '#7a5a34'], dress: ['#151515', '#3b2416', '#5a2e1a'], sandals: ['#6b4a2b', '#7d5c38', '#222222', '#4a3a30'], heels: ['#151515', '#5a1f28', '#8a7664', '#2b2d42'] };

// ------------------------------------------------------------------ colour helpers
const _c = new THREE.Color();
const _c2 = new THREE.Color();
function shade(hex, k) {
  _c.set(hex).multiplyScalar(k);
  return `#${_c.getHexString()}`;
}
function mix(a, b, t) {
  _c.set(a).lerp(_c2.set(b), t);
  return `#${_c.getHexString()}`;
}

// ------------------------------------------------------------------ appearance generation
const pickFrom = (rng) => (arr) => arr[Math.floor(rng() * arr.length)];

/**
 * NPC archetypes. `w` is the base weight; `beach`, `city`, `medic` boost it near those places.
 * `pace` scales walking speed, `temper` is how the NPC reacts to violence ('flee' or 'fight').
 */
export const ARCHETYPES = {
  casual: { w: 24, pace: 1, temper: 'flee' },
  business: { w: 12, city: 10, pace: 1.12, temper: 'flee' },
  tourist: { w: 10, beach: 10, pace: 0.82, temper: 'flee' },
  jogger: { w: 6, beach: 5, pace: 2.6, temper: 'flee' },
  beach: { w: 1, beach: 26, pace: 0.85, temper: 'flee' },
  worker: { w: 7, pace: 0.95, temper: 'fight' },
  elderly: { w: 7, pace: 0.7, temper: 'flee' },
  street: { w: 9, pace: 1, temper: 'fight' },
  skater: { w: 6, pace: 1.05, temper: 'flee' },
  medic: { w: 1, medic: 30, pace: 1.1, temper: 'flee' },
};

const q = (v) => Math.round(v * 1000) / 1000;

/** Painted face type for a gender and age (0 young, 1 middle-aged, 2 old). */
function pickFace(fem, age, rng) {
  if (fem) return age >= 2 ? 7 : age >= 1 ? (rng() < 0.65 ? 7 : 6) : rng() < 0.55 ? 5 : 6;
  return age >= 2 ? 4 : age >= 1 ? (rng() < 0.5 ? 2 : 3) : rng() < 0.5 ? 0 : 1;
}

/** Face traits: painted face type plus head shape, nose, brows and ears, so no two look alike. */
function faceTraits(rng, fem, age) {
  const r = () => rng() * 2 - 1;
  return {
    age,
    face: pickFace(fem, age, rng),
    head: [q(1 + r() * 0.06), q(1 + r() * 0.05), q(1 + r() * 0.04), q((fem ? 0.79 : 0.85) + r() * 0.05)],
    nose: [q(1 + r() * 0.1), q(1 + r() * 0.2), q(1 + r() * 0.22)],
    brow: [q(1 + r() * 0.3), q(r() * 0.12), q(r() * 0.003)],
    ear: q(1 + r() * 0.12),
  };
}

/** Weight: about a fifth heavy, a fifth slim, the rest in between (-1 slim .. 1 heavy). */
function weightRoll(rng) {
  const w = rng();
  return q(w < 0.22 ? 0.35 + rng() * 0.65 : w < 0.45 ? -(0.1 + rng() * 0.3) : rng() * 0.15);
}

function setAge(l, age, rng) {
  l.age = age;
  l.face = pickFace(l.fem, age, rng);
}

function baseLook(rng, fem) {
  const p = pickFrom(rng);
  const hair = rng() < 0.06 ? p(HAIR_DYED) : p(HAIR_NATURAL);
  return {
    fem,
    // Height 1.57-1.84 m for women, 1.67-2.0 m for men; frame and weight vary independently.
    build: q(fem ? 0.88 + rng() * 0.14 : 0.92 + rng() * 0.22),
    height: q(fem ? 0.87 + rng() * 0.15 : 0.93 + rng() * 0.18),
    heavy: weightRoll(rng),
    ...faceTraits(rng, fem, rng() < 0.58 ? 0 : 1),
    skin: p(SKIN),
    hair,
    eyes: p(EYES),
    hairStyle: fem ? p(['long', 'long', 'ponytail', 'bun', 'bob', 'curly', 'afro']) : p(['short', 'short', 'side', 'buzz', 'curly', 'bald', 'afro', 'mohawk', 'long']),
    facial: !fem && rng() < 0.42 ? p(['beard', 'stubble', 'stubble', 'mustache', 'goatee']) : null,
    hat: null,
    glasses: rng() < 0.12 ? 'round' : null,
    top: 'tee',
    topColor: p(BRIGHT),
    accent: p(SOFT),
    sleeves: 'short',
    jacket: null,
    bottom: 'jeans',
    bottomColor: p(DENIM),
    shoes: 'sneakers',
    shoeColor: p(SHOE.sneakers),
    acc: [],
    archetype: 'casual',
  };
}

const DRESSERS = {
  casual(l, rng, p) {
    l.top = p(['tee', 'tee', 'polo', 'hoodie', 'shirt', 'jacket']);
    l.topColor = l.top === 'shirt' ? p(SOFT) : p([...BRIGHT, ...SOFT]);
    if (l.top === 'jacket') {
      l.top = 'tee';
      l.jacket = p(['#1d1d1f', '#5a3a22', '#2b4c7e', '#4b5320', '#7d1d2b']);
      l.sleeves = 'long';
    }
    if (l.top === 'hoodie' || l.top === 'shirt') l.sleeves = 'long';
    l.bottom = l.fem ? p(['jeans', 'skirt', 'shorts', 'leggings']) : p(['jeans', 'jeans', 'chinos', 'shorts']);
    l.bottomColor = l.bottom === 'jeans' ? p(DENIM) : l.bottom === 'chinos' ? p(CHINOS) : l.bottom === 'leggings' ? p(DARK) : p([...CHINOS, ...DARK]);
    if (rng() < 0.18) l.hat = 'cap';
    if (rng() < 0.2) l.acc.push(l.fem ? 'bag' : 'backpack');
    if (rng() < 0.15) l.acc.push('headphones');
    if (rng() < 0.25) l.acc.push('watch');
  },
  business(l, rng, p) {
    l.top = rng() < 0.7 ? 'suit' : 'shirt';
    l.topColor = p(SUIT);
    l.accent = p(['#f4f4f2', '#dce8f5', '#f3e9f0', '#e8f0e0']);
    l.tie = l.fem ? null : p(['#b3122e', '#1d3557', '#5a2e1a', '#2b6e5e', '#c9a227']);
    l.sleeves = 'long';
    l.bottom = l.fem && rng() < 0.5 ? 'skirt' : 'pants';
    l.bottomColor = l.top === 'suit' ? l.topColor : p(CHINOS);
    l.shoes = l.fem && rng() < 0.6 ? 'heels' : 'dress';
    l.shoeColor = p(SHOE[l.shoes]);
    if (l.hairStyle === 'mohawk' || l.hairStyle === 'afro') l.hairStyle = l.fem ? 'bun' : 'side';
    if (l.age === 0 && rng() < 0.45) setAge(l, 1, rng);
    if (rng() < 0.5) l.acc.push(l.fem ? 'bag' : 'briefcase');
    l.acc.push('watch');
    if (rng() < 0.25) l.glasses = 'round';
  },
  tourist(l, rng, p) {
    l.top = p(['hawaiian', 'hawaiian', 'tee', 'polo']);
    l.topColor = p(['#ff5d73', '#2ec4b6', '#00bbf9', '#ffd23f', '#f4f1e8', '#ff9f1c']);
    l.accent = p(['#ffffff', '#ffd23f', '#f15bb5', '#8ac926']);
    l.bottom = l.fem && rng() < 0.4 ? 'skirt' : 'shorts';
    l.bottomColor = p(['#c9b79c', '#f4f1e8', '#3fc1c9', '#6c757d', '#e9e2d0']);
    l.shoes = rng() < 0.55 ? 'sandals' : 'sneakers';
    l.shoeColor = p(SHOE[l.shoes]);
    l.hat = rng() < 0.6 ? 'sunhat' : 'cap';
    l.glasses = rng() < 0.6 ? 'sun' : null;
    l.acc.push(rng() < 0.6 ? 'camera' : 'backpack');
  },
  jogger(l, rng, p) {
    l.top = rng() < 0.6 ? 'tank' : 'tee';
    l.topColor = p(['#ff3d8b', '#2ee6d6', '#ffd23f', '#74f07a', '#ff9f1c', '#00bbf9']);
    l.sleeves = 'short';
    l.bottom = l.fem ? 'leggings' : 'shorts';
    l.bottomColor = p(['#111418', '#22223b', '#2b2d42', '#3d405b']);
    l.shoes = 'sneakers';
    l.shoeColor = p(['#f4f4f4', '#ff3d8b', '#2ee6d6', '#ffd23f']);
    if (l.hairStyle === 'long' || l.hairStyle === 'bob') l.hairStyle = 'ponytail';
    l.heavy = q(Math.min(l.heavy, 0.1) - 0.1);
    l.hat = rng() < 0.4 ? 'headband' : null;
    if (rng() < 0.6) l.acc.push('headphones');
    l.acc.push('watch');
  },
  beach(l, rng, p) {
    l.top = l.fem ? 'bikini' : 'bare';
    l.topColor = p(['#ff3d8b', '#2ee6d6', '#ffd23f', '#00bbf9', '#e63946', '#f15bb5', '#2b2d42']);
    l.bottom = 'trunks';
    l.bottomColor = l.fem ? l.topColor : p(['#00bbf9', '#ff9f1c', '#e63946', '#2ec4b6', '#9b5de5', '#ffd23f']);
    l.accent = p(['#ffffff', '#ffd23f', '#111111']);
    l.shoes = 'sandals';
    l.shoeColor = p(SHOE.sandals);
    l.glasses = rng() < 0.65 ? 'sun' : null;
    if (rng() < 0.35) l.hat = l.fem ? 'sunhat' : 'cap';
    l.facial = l.facial === 'beard' ? 'stubble' : l.facial;
  },
  worker(l, rng, p) {
    l.top = 'hivis';
    l.topColor = p(['#3d405b', '#6c757d', '#1d3557', '#f4f1e8']);
    l.accent = p(['#ffd400', '#ff7a00', '#c6ff00']);
    l.sleeves = rng() < 0.5 ? 'long' : 'short';
    l.bottom = rng() < 0.6 ? 'chinos' : 'jeans';
    l.bottomColor = l.bottom === 'jeans' ? p(DENIM) : p(['#4b5320', '#5e5240', '#3d405b']);
    l.shoes = 'boots';
    l.shoeColor = p(SHOE.boots);
    l.hat = rng() < 0.7 ? 'hardhat' : 'beanie';
    l.hatColor = p(['#ffd400', '#ff7a00', '#f4f4f4', '#2e86de']);
    if (l.facial === null && rng() < 0.4) l.facial = 'stubble';
    l.build = q(l.build + 0.05);
  },
  elderly(l, rng, p) {
    setAge(l, 2, rng);
    l.hair = p(HAIR_GREY);
    l.hairStyle = l.fem ? p(['bun', 'bob', 'curly']) : p(['side', 'bald', 'short']);
    l.facial = !l.fem && rng() < 0.4 ? p(['mustache', 'beard']) : null;
    l.top = p(['cardigan', 'shirt', 'polo']);
    l.topColor = p(['#8d6e63', '#6d597a', '#b56576', '#355070', '#e9e2d0', '#a3b18a', '#c9ada7']);
    l.accent = p(SOFT);
    l.sleeves = 'long';
    l.bottom = l.fem && rng() < 0.6 ? 'skirt' : 'chinos';
    l.bottomColor = p(['#6c757d', '#8d6e63', '#3d405b', '#a89880', '#4a4e69']);
    l.shoes = 'dress';
    l.shoeColor = p(SHOE.dress);
    l.glasses = 'round';
    l.height *= 0.96;
    if (rng() < 0.3) l.hat = l.fem ? 'sunhat' : 'fedora';
    l.acc.push(l.fem ? 'bag' : 'watch');
  },
  street(l, rng, p) {
    l.top = p(['hoodie', 'hoodie', 'tank', 'tee']);
    l.topColor = p(['#111418', '#2b2d42', '#7d1d2b', '#3a2e39', '#4b5320', '#f4f4f4', '#b3122e']);
    l.sleeves = l.top === 'hoodie' ? 'long' : 'short';
    if (l.top === 'tee' && rng() < 0.5) l.jacket = p(['#111111', '#2b1d14', '#3b2a1e']);
    if (l.jacket) l.sleeves = 'long';
    l.bottom = rng() < 0.6 ? 'jeans' : 'chinos';
    l.bottomColor = l.bottom === 'jeans' ? p(['#23272e', '#1f3657', '#2b4c7e']) : p(['#111418', '#4b5320', '#2b2d42']);
    l.shoes = rng() < 0.7 ? 'sneakers' : 'boots';
    l.shoeColor = p(SHOE[l.shoes]);
    l.hat = p([null, 'beanie', 'cap', 'bandana']);
    l.hatColor = p(['#b3122e', '#111111', '#1d3557', '#f4f4f4']);
    if (rng() < 0.55) l.acc.push('chain');
    if (rng() < 0.3) l.glasses = 'sun';
  },
  skater(l, rng, p) {
    l.top = rng() < 0.5 ? 'flannel' : 'tee';
    l.topColor = p(['#b3122e', '#1d3557', '#2b6e5e', '#5a2e1a', '#ffd23f']);
    l.accent = p(['#111111', '#f4f1e8', '#2b2d42']);
    l.sleeves = l.top === 'flannel' ? 'long' : 'short';
    l.bottom = rng() < 0.5 ? 'jeans' : 'shorts';
    l.bottomColor = l.bottom === 'jeans' ? p(DENIM) : p(CHINOS);
    l.shoes = 'sneakers';
    l.shoeColor = p(['#111111', '#f4f4f4', '#b3122e']);
    l.hat = rng() < 0.55 ? 'beanie' : 'cap';
    l.hatColor = p(['#ffd23f', '#111111', '#ff5d73', '#2ec4b6']);
    if (l.age) setAge(l, 0, rng);
    l.acc.push('backpack');
  },
  medic(l, rng, p) {
    l.top = 'scrubs';
    l.topColor = p(['#2a9d8f', '#3a86ff', '#6fb3b8', '#7b8cde']);
    l.sleeves = 'short';
    l.bottom = 'scrubs';
    l.bottomColor = l.topColor;
    l.shoes = 'sneakers';
    l.shoeColor = p(['#f4f4f4', '#cfd8dc']);
    if (l.hairStyle === 'afro' || l.hairStyle === 'mohawk') l.hairStyle = l.fem ? 'bun' : 'short';
    l.acc.push('watch');
  },
};

/**
 * Random pedestrian look. `hint` = { beach, city, medic } (0..1 closeness to those places) biases
 * which kinds of people appear.
 */
/** How likely a kind of person is at a place (see PedSystem.lookHint). */
export function archetypeWeight(id, hint) {
  const a = ARCHETYPES[id];
  return a.w + (a.beach || 0) * (hint.beach || 0) + (a.city || 0) * (hint.city || 0) + (a.medic || 0) * (hint.medic || 0);
}

export function randomAppearance(rng = Math.random, hint = {}, only = null) {
  const ids = only ? [only] : Object.keys(ARCHETYPES);
  const weights = ids.map((id) => archetypeWeight(id, hint));
  let r = rng() * weights.reduce((s, w) => s + w, 0);
  let id = ids[0];
  for (let i = 0; i < ids.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      id = ids[i];
      break;
    }
  }
  const fem = rng() < 0.48;
  const look = baseLook(rng, fem);
  look.archetype = id;
  DRESSERS[id](look, rng, pickFrom(rng));
  look.pace = ARCHETYPES[id].pace;
  look.temper = ARCHETYPES[id].temper;
  return look;
}

// The main character: a tall, muscular, bearded man, shirtless in dark jeans and a leather belt.
export const PLAYER_LOOK = {
  fem: false,
  hero: true,
  build: 1.12,
  muscle: 1,
  height: 1.03,
  heavy: 0,
  age: 1,
  face: 0,
  head: [0.87, 0.92, 0.9, 0.88],
  nose: [1.12, 0.95, 1.0],
  brow: [1.35, 0.16, 0.0],
  ear: 1,
  skin: HERO_SKIN,
  hair: HERO_HAIR,
  eyes: '#7f98a6',
  hairStyle: 'messy',
  facial: 'full',
  hat: null,
  glasses: null,
  top: 'tank',
  topColor: '#17181b',
  accent: '#c9ced3',
  sleeves: 'short',
  jacket: null,
  bottom: 'jeans',
  bottomColor: '#1d1f24',
  belt: '#1f1c1a',
  buckle: '#c2c7cc',
  shoes: 'sneakers',
  shoeColor: '#1b1b1e',
  acc: [],
  archetype: 'player',
};

export const POLICE_LOOK = {
  fem: false,
  build: 1.06,
  height: 1.02,
  heavy: 0,
  age: 1,
  face: 2,
  skin: '#b57b55',
  hair: '#1d1a17',
  eyes: '#3b2414',
  hairStyle: 'short',
  facial: null,
  hat: 'police',
  glasses: null,
  top: 'uniform',
  topColor: '#2a4a8c',
  accent: '#ffd23f',
  sleeves: 'short',
  jacket: null,
  bottom: 'pants',
  bottomColor: '#18203a',
  shoes: 'dress',
  shoeColor: '#0d0d0d',
  acc: ['radio', 'watch'],
  police: true,
  archetype: 'police',
};

/** Police officer look with some variety (skin, sunglasses, moustache). */
export function policeAppearance(rng = Math.random) {
  const p = pickFrom(rng);
  const fem = rng() < 0.3;
  return {
    ...POLICE_LOOK,
    ...faceTraits(rng, fem, rng() < 0.6 ? 0 : 1),
    fem,
    build: q(fem ? 0.92 + rng() * 0.08 : 1.0 + rng() * 0.12),
    height: q(fem ? 0.93 + rng() * 0.08 : 0.98 + rng() * 0.1),
    heavy: q(rng() < 0.2 ? 0.3 + rng() * 0.4 : rng() * 0.2 - 0.1),
    skin: p(SKIN),
    hair: p(HAIR_NATURAL.slice(0, 6)),
    hairStyle: fem ? 'bun' : p(['short', 'buzz', 'side']),
    facial: !fem && rng() < 0.3 ? p(['mustache', 'stubble']) : null,
    glasses: rng() < 0.35 ? 'sun' : null,
    sleeves: rng() < 0.5 ? 'short' : 'long',
  };
}

/**
 * The Violet Kings street gang: purple and black, bandanas, chains. Hangs out in groups on
 * their turf and fights back as a group.
 */
export function gangAppearance(rng = Math.random) {
  const p = pickFrom(rng);
  const fem = rng() < 0.25;
  const look = baseLook(rng, fem);
  look.archetype = 'gang';
  look.top = p(['hoodie', 'tank', 'tee', 'hoodie']);
  look.topColor = p(['#5b2a86', '#7b2cbf', '#141218', '#3c096c', '#141218']);
  look.sleeves = look.top === 'hoodie' ? 'long' : 'short';
  if (look.top === 'tee' && rng() < 0.6) {
    look.jacket = p(['#141218', '#2a1740']);
    look.jacketTrim = '#b26bff';
    look.sleeves = 'long';
  }
  look.bottom = rng() < 0.5 ? 'jeans' : 'pants';
  look.bottomColor = p(['#141218', '#1f1b2b', '#23272e', '#2a1740']);
  look.shoes = 'sneakers';
  look.shoeColor = p(['#141218', '#f4f4f4']);
  look.shoeAccent = '#b26bff';
  look.hat = p(['bandana', 'bandana', 'cap', 'beanie', null]);
  look.hatColor = p(['#7b2cbf', '#b26bff', '#141218']);
  look.acc = ['chain'];
  if (rng() < 0.4) look.glasses = 'sun';
  look.build = q(fem ? 0.95 + rng() * 0.08 : 1.02 + rng() * 0.14);
  look.heavy = q(rng() * 0.3 - 0.1);
  if (look.age) setAge(look, 0, rng);
  look.pace = 1;
  look.temper = 'gang';
  return look;
}

// ------------------------------------------------------------------ geometry builder
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _uv = [0, 0];

class Builder {
  constructor(lod) {
    this.lod = lod;
    this.pos = [];
    this.nrm = [];
    this.col = [];
    this.si = [];
    this.uv = [];
    // Matte (hair) flag per vertex: the hero's material makes these rough and keeps its rim off.
    this.mt = [];
    this.matte = 0;
    // Face projection (painted face): set while building the front of the head.
    this.proj = null;
  }

  /** Sets the transform for the next primitive: position + Euler rotation (radians). */
  at(x, y, z, rx = 0, ry = 0, rz = 0) {
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s);
    _nm.getNormalMatrix(_m);
    return this;
  }

  vert(bone, x, y, z, nx, ny, nz) {
    _v.set(x, y, z).applyMatrix4(_m);
    _n.set(nx, ny, nz).applyMatrix3(_nm).normalize();
    const P = this.proj;
    // A face is flatter than the round skull: lean the front normals forward so the lower face
    // is not lit like the underside of a ball (no change at the sides, where it meets the back).
    if (P && _n.z > 0) _n.z += _n.z * 0.7;
    _n.normalize();
    this.pos.push(_v.x, _v.y, _v.z);
    this.nrm.push(_n.x, _n.y, _n.z);
    if (P) {
      // Painted face: the atlas cell carries the skin tone, the vertex colour only corrects it.
      faceUV(P.row, P.col, (_v.x - P.cx) / P.rx, (_v.y - P.cy) / P.ry, _uv);
      this.uv.push(_uv[0], _uv[1]);
      this.col.push(P.tint.r * P.k, P.tint.g * P.k, P.tint.b * P.k);
    } else {
      this.uv.push(WHITE_UV[0], WHITE_UV[1]);
      this.col.push(_c.r, _c.g, _c.b);
    }
    this.mt.push(this.matte);
    this.si.push(bone);
  }

  /** A vertex already in character space with its own atlas uv and colour. */
  raw(bone, p, n, uv, c) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(uv[0], uv[1]);
    this.col.push(c.r, c.g, c.b);
    this.mt.push(this.matte);
    this.si.push(bone);
  }

  /** Two triangles of a quad a-b-c-d (counter-clockwise from outside) with per-vertex normals. */
  quad(bone, a, b, c, d, na, nb, nc, nd) {
    this.vert(bone, ...a, ...na);
    this.vert(bone, ...b, ...nb);
    this.vert(bone, ...c, ...nc);
    this.vert(bone, ...a, ...na);
    this.vert(bone, ...c, ...nc);
    this.vert(bone, ...d, ...nd);
  }

  /** Box centred on the current transform. taper scales the top (+y) face in x and z. */
  box(bone, w, h, d, color, taper = 1, taperZ = taper) {
    _c.set(color);
    const hx = w / 2;
    const hy = h / 2;
    const hz = d / 2;
    const P = (x, y, z) => (y > 0 ? [x * taper, y, z * taperZ] : [x, y, z]);
    const v = [P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(-hx, hy, -hz), P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz)];
    const F = [
      [4, 5, 6, 7],
      [1, 0, 3, 2],
      [5, 1, 2, 6],
      [0, 4, 7, 3],
      [7, 6, 2, 3],
      [0, 1, 5, 4],
    ];
    for (const f of F) {
      const a = v[f[0]];
      const b = v[f[1]];
      const c = v[f[2]];
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      this.quad(bone, a, b, c, v[f[3]], n, n, n, n);
    }
  }

  /**
   * Tapered prism along y (from -h/2 with radii r0 to +h/2 with radii r1), `sides` faces,
   * smooth side normals. Angle 0 points to +z (the front).
   */
  prism(bone, h, rx0, rz0, rx1, rz1, color, sides = 8, caps = true, color1 = null) {
    const y0 = -h / 2;
    const y1 = h / 2;
    const ph = Math.PI / sides;
    const drx = rx1 - rx0;
    const drz = rz1 - rz0;
    const ring = (i, top) => {
      const a = (i / sides) * Math.PI * 2 + ph;
      const s = Math.sin(a);
      const c = Math.cos(a);
      const rx = top ? rx1 : rx0;
      const rz = top ? rz1 : rz0;
      const n = [rz * h * s, -(rz * drx * s * s + rx * drz * c * c), rx * h * c];
      return { p: [rx * s, top ? y1 : y0, rz * c], n };
    };
    for (let i = 0; i < sides; i++) {
      const a0 = ring(i, false);
      const a1 = ring(i + 1, false);
      const b1 = ring(i + 1, true);
      const b0 = ring(i, true);
      _c.set(color);
      if (color1) {
        // Vertical gradient (bottom colour -> top colour).
        this.vert(bone, ...a0.p, ...a0.n);
        this.vert(bone, ...a1.p, ...a1.n);
        _c.set(color1);
        this.vert(bone, ...b1.p, ...b1.n);
        _c.set(color);
        this.vert(bone, ...a0.p, ...a0.n);
        _c.set(color1);
        this.vert(bone, ...b1.p, ...b1.n);
        this.vert(bone, ...b0.p, ...b0.n);
      } else {
        this.quad(bone, a0.p, a1.p, b1.p, b0.p, a0.n, a1.n, b1.n, b0.n);
      }
    }
    if (caps) {
      _c.set(color1 || color);
      for (let i = 0; i < sides; i++) {
        const b0 = ring(i, true).p;
        const b1 = ring(i + 1, true).p;
        this.vert(bone, 0, y1, 0, 0, 1, 0);
        this.vert(bone, ...b0, 0, 1, 0);
        this.vert(bone, ...b1, 0, 1, 0);
      }
      _c.set(color);
      for (let i = 0; i < sides; i++) {
        const a0 = ring(i, false).p;
        const a1 = ring(i + 1, false).p;
        this.vert(bone, 0, y0, 0, 0, -1, 0);
        this.vert(bone, ...a1, 0, -1, 0);
        this.vert(bone, ...a0, 0, -1, 0);
      }
    }
  }

  /**
   * Lofted limb along y through rings [y, rx, front depth, back depth] (top to bottom or bottom
   * to top), centred on the current transform, with smooth normals: muscles flow into each
   * other without the seams of intersecting primitives.
   */
  loft(bone, rings, color, sides = 10) {
    const P = rings.map(([y, rx, zf, zb]) => {
      const ring = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const c = Math.cos(a);
        ring.push([rx * Math.sin(a), y, (c >= 0 ? zf : zb) * c]);
      }
      return ring;
    });
    this.surface(bone, P, color, true);
  }

  /**
   * A closed surface over P[row][col] whose last column repeats the first (a texture seam), with
   * a uv per point (null: the plain white texel) and a colour; smooth normals across the seam.
   * Points are in character space (the current transform is not applied).
   */
  surfaceUV(bone, P, color, UV) {
    const R = P.length;
    const C = P[0].length - 1; // distinct columns
    const at = (j, i) => P[Math.max(0, Math.min(R - 1, j))][((i % C) + C) % C];
    const down = P[0][0][1] > P[R - 1][0][1];
    const N = P.map((row, j) =>
      row.map((p, i) => {
        // A ring shrunk to a point (the top of a cap) takes the next ring's spread instead.
        const jr = j === 0 && Math.hypot(at(0, 1)[0] - at(0, 0)[0], at(0, 1)[2] - at(0, 0)[2]) < 1e-5 ? 1 : j;
        const a = at(jr, i + 1);
        const b = at(jr, i - 1);
        const u = at(j + 1, i);
        const d = at(j - 1, i);
        const ax = a[0] - b[0];
        const ay = a[1] - b[1];
        const az = a[2] - b[2];
        const yx = u[0] - d[0];
        const yy = u[1] - d[1];
        const yz = u[2] - d[2];
        const nx = ay * yz - az * yy;
        const ny = az * yx - ax * yz;
        const nz = ax * yy - ay * yx;
        const l = Math.hypot(nx, ny, nz);
        if (l < 1e-12) return [0, down ? -1 : 1, 0];
        return [nx / l, ny / l, nz / l];
      }),
    );
    if (down) for (const row of N) for (const n of row) (n[0] = -n[0]), (n[1] = -n[1]), (n[2] = -n[2]);
    const V = (j, i) => this.raw(bone, P[j][i], N[j][i], UV[j][i] || WHITE_UV, color);
    for (let j = 0; j < R - 1; j++)
      for (let i = 0; i < C; i++) {
        const q = down ? [[j + 1, i], [j + 1, i + 1], [j, i + 1], [j, i]] : [[j, i], [j, i + 1], [j + 1, i + 1], [j + 1, i]];
        for (const k of [0, 1, 2, 0, 2, 3]) V(...q[k]);
      }
  }

  /**
   * Quads over a grid of points P[row][col] (rows along the surface, columns around it; `wrap`
   * closes the columns). Normals from the grid (smooth). Rows run so that col x row faces out.
   */
  surface(bone, P, color, wrap, skip = null) {
    _c.set(color);
    const R = P.length;
    const C = P[0].length;
    const at = (j, i) => P[Math.max(0, Math.min(R - 1, j))][wrap ? (i + C) % C : Math.max(0, Math.min(C - 1, i))];
    const N = P.map((row, j) =>
      row.map((p, i) => {
        const a = at(j, i + 1);
        const b = at(j, i - 1);
        const u = at(j + 1, i);
        const d = at(j - 1, i);
        const ax = a[0] - b[0];
        const ay = a[1] - b[1];
        const az = a[2] - b[2];
        const yx = u[0] - d[0];
        const yy = u[1] - d[1];
        const yz = u[2] - d[2];
        let nx = ay * yz - az * yy;
        let ny = az * yx - ax * yz;
        let nz = ax * yy - ay * yx;
        const l = Math.hypot(nx, ny, nz) || 1;
        return [nx / l, ny / l, nz / l];
      }),
    );
    if (P[0][0][1] > P[R - 1][0][1]) for (const row of N) for (const n of row) (n[0] = -n[0]), (n[1] = -n[1]), (n[2] = -n[2]);
    const down = P[0][0][1] > P[R - 1][0][1];
    for (let j = 0; j < R - 1; j++) {
      for (let i = 0; i < (wrap ? C : C - 1); i++) {
        const i1 = (i + 1) % C;
        if (skip && skip(j, i)) continue;
        if (down) this.quad(bone, P[j + 1][i], P[j + 1][i1], P[j][i1], P[j][i], N[j + 1][i], N[j + 1][i1], N[j][i1], N[j][i]);
        else this.quad(bone, P[j][i], P[j][i1], P[j + 1][i1], P[j + 1][i], N[j][i], N[j][i1], N[j + 1][i1], N[j + 1][i]);
      }
    }
  }

  /**
   * Ellipsoid patch. v0..v1 = latitude range (0 = top, 1 = bottom), u0..u1 = longitude range
   * (0 = front +z, going round through +x). `low` narrows the lower half (jaw, chin).
   */
  ellipsoid(bone, rx, ry, rz, color, seg = 10, rings = 7, v0 = 0, v1 = 1, u0 = 0, u1 = 1, low = 1, skip = null) {
    _c.set(color);
    const P = (u, v) => {
      const th = v * Math.PI;
      const phi = u * Math.PI * 2;
      const st = Math.sin(th);
      const ct = Math.cos(th);
      const k = ct < 0 ? 1 - (1 - low) * -ct : 1;
      const x = rx * k * st * Math.sin(phi);
      const y = ry * ct;
      const z = rz * k * st * Math.cos(phi);
      const n = [x / (rx * rx), y / (ry * ry), z / (rz * rz)];
      return { p: [x, y, z], n };
    };
    const nu = Math.max(1, Math.round(seg * (u1 - u0)));
    const nv = Math.max(1, Math.round(rings * (v1 - v0)));
    for (let j = 0; j < nv; j++) {
      const va = v0 + ((v1 - v0) * j) / nv;
      const vb = v0 + ((v1 - v0) * (j + 1)) / nv;
      for (let i = 0; i < nu; i++) {
        const ua = u0 + ((u1 - u0) * i) / nu;
        const ub = u0 + ((u1 - u0) * (i + 1)) / nu;
        const a = P(ua, va);
        const b = P(ua, vb);
        const c = P(ub, vb);
        const d = P(ub, va);
        if (skip && skip((a.p[0] + c.p[0]) / 2 / rx, (a.p[1] + c.p[1]) / 2 / ry)) continue;
        this.quad(bone, a.p, b.p, c.p, d.p, a.n, b.n, c.n, d.n);
      }
    }
  }
}

// ------------------------------------------------------------------ body construction
const HEAD0 = { y: 1.655, z: 0.01, rx: 0.114, ry: 0.13, rz: 0.124 };
// The head being built (set per look by setHead): proportions vary from person to person.
let HEAD = HEAD0;
let JAW = 0.82; // the lower half of the skull narrows to this
let KX = 1; // this head's width / height against the reference head (the painted face scales with it)
let KY = 1;
let EYE_Y = -0.008; // eye line relative to the head centre

/** Fat (0..1) and thinness (0..1) from look.heavy (-1..1; `true` from older looks). */
function fatOf(L) {
  return L.heavy === true ? 0.7 : Math.max(0, Number(L.heavy) || 0);
}
function thinOf(L) {
  return L.heavy === true ? 0 : Math.max(0, -(Number(L.heavy) || 0));
}

function setHead(L) {
  const h = L.head || [1, 1, 1, L.fem ? 0.8 : 0.85];
  const fat = fatOf(L);
  const narrow = L.fem ? 0.97 : 1;
  HEAD = {
    y: HEAD0.y,
    z: HEAD0.z,
    rx: HEAD0.rx * h[0] * narrow * (1 + fat * 0.05),
    ry: HEAD0.ry * h[1] * (L.fem ? 0.98 : 1),
    rz: HEAD0.rz * h[2] * narrow,
  };
  JAW = Math.min(0.94, (h[3] ?? 0.82) + fat * 0.07);
  KX = HEAD.rx / HEAD0.rx;
  KY = HEAD.ry / HEAD0.ry;
  EYE_Y = -0.008 * KY;
}

/** z of the face surface at offset (dx, dy) from the head centre (follows the narrower jaw). */
function faceZ(dx, dy) {
  const k = dy < 0 ? 1 - (1 - JAW) * (-dy / HEAD.ry) : 1;
  return HEAD.z + HEAD.rz * k * Math.sqrt(Math.max(0.04, 1 - (dx / (HEAD.rx * k)) ** 2 - (dy / HEAD.ry) ** 2));
}

/** Painted face type (atlas column) of a look. */
function faceOf(L) {
  if (Number.isInteger(L.face) && L.face >= 0 && L.face < FACE_TYPES.length) return L.face;
  const age = L.age ?? 0;
  if (L.fem) return age >= 1 ? 7 : 5;
  return age >= 2 ? 4 : age >= 1 ? 2 : 0;
}

/** Projection of the front of the head onto the look's cell of the face atlas. */
function faceProjection(L) {
  const row = L.hero ? -1 : skinRow(L.skin);
  const want = _c.set(L.skin).clone();
  const have = _c2.set(L.hero ? HERO_SKIN : SKIN_TONES[row]);
  const tint = new THREE.Color(want.r / have.r, want.g / have.g, want.b / have.b);
  return { row, col: faceOf(L), cx: 0, cy: HEAD.y, rx: HEAD.rx, ry: HEAD.ry, k: 1, tint };
}

function buildHead(b, L) {
  const hi = b.lod === 0;
  const skin = L.skin;
  const H = HEAD;
  // Neck.
  if (L.hero) b.at(0, 1.515, 0.004).prism(B.neck, 0.13, 0.07, 0.064, 0.06, 0.056, shade(skin, 0.9), hi ? 12 : 6, false);
  else b.at(0, 1.5, 0.0).prism(B.neck, 0.12, 0.06, 0.056, 0.054, 0.052, skin, hi ? 8 : 6, false);
  // Skull with a narrower jaw: the front half carries the painted face, the back is plain skin.
  const seg = hi ? 16 : 8;
  const rings = hi ? 10 : 6;
  b.proj = faceProjection(L);
  b.at(0, H.y, H.z).ellipsoid(B.head, H.rx, H.ry, H.rz, skin, seg, rings, 0, 1, -0.25, 0.25, JAW);
  if (hi) buildNose(b, L);
  b.proj = null;
  b.at(0, H.y, H.z).ellipsoid(B.head, H.rx, H.ry, H.rz, skin, seg, rings, 0, 1, 0.25, 0.75, JAW);
  // Ears, with a darker inner fold up close.
  const e = L.ear || 1;
  for (const sd of [1, -1]) {
    if (L.hero) b.at(sd * (H.rx - 0.002), H.y - 0.014, H.z - 0.016, 0, sd * 0.3, 0).ellipsoid(B.head, 0.011 * e, 0.03 * e, 0.019 * e, shade(skin, 0.86), hi ? 10 : 6, hi ? 6 : 4);
    else b.at(sd * (H.rx - 0.004), H.y - 0.012, H.z - 0.014, 0, sd * 0.25, 0).box(B.head, 0.026 * e, 0.058 * e, 0.042 * e, shade(skin, 0.94), 0.85);
    if (hi && !L.hero) b.at(sd * (H.rx + 0.0085 * e), H.y - 0.014, H.z - 0.012, 0, sd * 0.25, 0).box(B.head, 0.004, 0.034 * e, 0.022 * e, shade(skin, 0.76));
  }
  // Hair, brows and beard are matte on the hero's material.
  b.matte = L.hero ? 1 : 0;
  if (hi) buildFace(b, L);
  b.matte = 1;
  buildHair(b, L);
  b.matte = 0;
  buildHat(b, L);
  if (hi && L.glasses) buildGlasses(b, L);
}

/** Nose: bridge, rounded tip and wings, sharing the painted shading (built with the projection on). */
function buildNose(b, L) {
  const [len, wid, pro] = L.nose || [1, 1, 1];
  const H = HEAD;
  const skin = L.skin;
  const yb = -0.023 * KY;
  b.at(0, H.y + yb, faceZ(0, yb) - 0.004 + (pro - 1) * 0.004, -0.18, 0, 0).box(B.head, 0.022 * wid * KX, 0.042 * len * KY, 0.024, skin, 0.55, 0.6);
  const yt = -0.044 * KY * (0.5 + len * 0.5);
  b.at(0, H.y + yt, faceZ(0, yt) + 0.003 + (pro - 1) * 0.006).ellipsoid(B.head, 0.0128 * wid * KX, 0.0095, 0.0112 * pro, skin, 8, 5);
  for (const sd of [1, -1]) {
    const x = sd * 0.0125 * wid * KX;
    const y = yt - 0.0035;
    const w = L.hero ? 0.82 : 1;
    b.at(x, H.y + y, faceZ(x, y) - 0.001 - (L.hero ? 0.0015 : 0)).ellipsoid(B.head, 0.0075 * wid * w, 0.0072 * w, 0.007 * w, skin, 6, 4);
  }
}

/**
 * Hair that has grown rather than been put on: gives the vertices added since `c0` the colour of the
 * hair, in strands, thinning into the skin where `k(x, y, z)` (head frame) falls to 0.
 */
function strands(b, c0, skin, hair, k) {
  const from = new THREE.Color(skin);
  const to = new THREE.Color(hair);
  const H = HEAD;
  const C = b.col;
  const P = b.pos;
  for (let i = c0; i < C.length; i += 3) {
    const x = P[i];
    const y = P[i + 1];
    const z = P[i + 2];
    const n = vnoise(x * 210, y * 45, z * 210, 3) * 0.65 + vnoise(x * 420, y * 90, z * 420, 7) * 0.35;
    const t = Math.max(0, Math.min(1, k(x, y - H.y, z - H.z) * (0.72 + 0.5 * n)));
    const s = 0.78 + 0.44 * n;
    C[i] = from.r + (to.r * s - from.r) * t;
    C[i + 1] = from.g + (to.g * s - from.g) * t;
    C[i + 2] = from.b + (to.b * s - from.b) * t;
  }
}

/** A line over the head given by points [across, height], read at x. */
const lineAt = (L, x) => {
  for (let k = 1; k < L.length; k++) if (x <= L[k][0]) return L[k - 1][1] + ((L[k][1] - L[k - 1][1]) * (x - L[k - 1][0])) / (L[k][0] - L[k - 1][0]);
  return L[L.length - 1][1];
};

// Where a beard begins, from the nose (0) round to the ear (turns), as a share of the way from crown to chin.
const CHEEK = [[0, 0.655], [0.05, 0.65], [0.1, 0.625], [0.16, 0.565], [0.2, 0.51], [0.24, 0.46], [0.3, 0.44]];
const CHIN = [[0, 0.79], [0.04, 0.78], [0.075, 0.8], [0.1, 0.86], [0.12, 0.97]];

/**
 * A beard (or, `short`, a few days' stubble; or, `chin`, a goatee) that follows the cheek and the jaw,
 * grows thicker away from its edge and thins into the skin along it.
 */
function grownBeard(b, L, { short = false, chin = false } = {}) {
  const H = HEAD;
  const top = chin ? CHIN : CHEEK;
  const W = chin ? 0.115 : 0.285;
  const NU = chin ? 16 : 34;
  const NV = 12;
  const thick = short ? 0.0022 : chin ? 0.013 : 0.0105;
  const lips = (x, y) => ((x / H.rx) / 0.27) ** 2 + ((y / H.ry + 0.61) / 0.13) ** 2;
  const at = (x, y, z) => {
    // How far below its upper edge a point lies.
    const ny = Math.max(-1, Math.min(1, y / H.ry));
    const v = Math.acos(ny) / Math.PI;
    return v - lineAt(top, Math.abs(Math.atan2(x, z)) / (Math.PI * 2));
  };
  const P = [];
  for (let j = 0; j <= NV; j++) {
    const row = [];
    for (let i = 0; i <= NU; i++) {
      const w = -W + (2 * W * i) / NU;
      const vt = lineAt(top, Math.abs(w));
      const t = j / NV;
      const v = vt + (0.95 - vt) * t ** 1.25;
      const th = v * Math.PI;
      const phi = w * Math.PI * 2;
      const st = Math.sin(th);
      const ct = Math.cos(th);
      const k = ct < 0 ? 1 - (1 - JAW) * -ct : 1;
      const x = H.rx * k * st * Math.sin(phi);
      const y = H.ry * ct;
      const z = H.rz * k * st * Math.cos(phi);
      const n = new THREE.Vector3(x / H.rx ** 2, y / H.ry ** 2, z / H.rz ** 2).normalize();
      const m = lips(x, y);
      const lump = short ? 0 : (vnoise(x * 70, y * 70, z * 70, 11) - 0.45) * 0.007;
      const low = short ? 0 : 0.007 * Math.exp(-(((v - 0.88) / 0.09) ** 2)) * Math.max(0, 1 - Math.abs(w) / 0.16);
      const g = 0.0009 + ((thick + lump) * sstep(0, 0.11, v - vt) + low) * sstep(1.0, 2.1, m) - 0.005 * (1 - sstep(0.85, 1.15, m));
      row.push([x + n.x * g, y + n.y * g - low * 0.8, z + n.z * g]);
    }
    P.push(row);
  }
  const c0 = b.col.length;
  b.at(0, H.y, H.z).surface(B.head, P, L.hair, false);
  strands(b, c0, L.skin, L.hair, (x, y, z) => (short ? 0.4 : 1.15) * sstep(-0.01, short ? 0.09 : 0.065, at(x, y, z)) * sstep(0.9, 1.45, lips(x, y)));
}

/** A moustache in two halves, from under the nose down to the corners of the mouth. */
function grownMoustache(b, L, full = 1) {
  const H = HEAD;
  const y = -0.0665 * KY;
  const i0 = b.pos.length;
  for (const sd of [1, -1]) {
    const x = sd * 0.0125 * KX;
    b.at(x, H.y + y, faceZ(x, y) - 0.0035, -0.12, sd * 0.3, sd * -0.2).ellipsoid(B.head, 0.0215 * KX, 0.0074 * full, 0.0092, L.hair, 10, 6);
  }
  roughen(b, i0, 0.0022, 7);
  strands(b, i0, L.skin, L.hair, () => 1.2);
}

/**
 * Short hair as one grown volume: a hairline with temples and sideburns, thicker on top, lifted at
 * the front ('short') or combed over from a parting ('side').
 */
function grownHair(b, L, hidden) {
  const H = HEAD;
  const side = L.hairStyle === 'side';
  const NU = 40;
  const NV = 9;
  // Polar angle of the hairline by azimuth (0 front, pi back).
  const LINE = [[0, 0.98], [0.5, 1.02], [0.8, 1.16], [0.98, 1.24], [1.12, 1.62], [1.34, 1.66], [1.46, 1.36], [1.75, 1.42], [2.2, 1.82], [Math.PI, 2.02]];
  const edge = (phi) => lineAt(LINE, Math.abs(phi));
  const P = [];
  for (let j = 0; j <= NV; j++) {
    const row = [];
    for (let i = 0; i < NU; i++) {
      const phi = (i / NU) * Math.PI * 2 - (i / NU > 0.5 ? Math.PI * 2 : 0);
      const v = j / NV;
      const th = 0.04 + (edge(phi) - 0.04) * v ** 0.9;
      const st = Math.sin(th);
      const ct = Math.cos(th);
      const k = ct < 0 ? 1 - (1 - JAW) * -ct : 1;
      const x = H.rx * k * st * Math.sin(phi);
      const y = H.ry * ct;
      const z = H.rz * k * st * Math.cos(phi);
      const n = new THREE.Vector3(x / H.rx ** 2, y / H.ry ** 2, z / H.rz ** 2).normalize();
      const front = Math.max(0, Math.cos(phi)) * g2(th, 0.72, 0.32);
      let g = 0.011 + 0.009 * (1 - sstep(0.35, 1.2, th));
      if (side) g += 0.017 * front * sstep(-0.045, 0.02, x) + 0.007 * sstep(-0.03, 0.06, x) * (1 - sstep(0.5, 1.1, th));
      else g += 0.011 * front;
      g += (vnoise(x * 75, y * 75, z * 75, 5) - 0.45) * 0.009;
      if (hidden) g = Math.min(g, 0.008);
      g = 0.0012 + g * (1 - sstep(0.72, 1, v));
      row.push([x + n.x * g, y + n.y * g, z + n.z * g]);
    }
    P.push(row);
  }
  const c0 = b.col.length;
  b.at(0, H.y, H.z).surface(B.head, P, L.hair, true);
  strands(b, c0, L.skin, L.hair, (x, y, z) => {
    const r = Math.hypot(x / H.rx, y / H.ry, z / H.rz) || 1;
    const th = Math.acos(Math.max(-1, Math.min(1, y / H.ry / r)));
    return 1.25 * sstep(0.02, -0.09, th - edge(Math.atan2(x, z)));
  });
  // (closes the crown)
  b.at(0, H.y + H.ry + (hidden ? 0.004 : side ? 0.02 : 0.016), H.z).ellipsoid(B.head, 0.012, 0.004, 0.012, L.hair, 8, 3, 0, 0.5);
}

/** Brows, facial hair and earrings (the eyes, lips and shading are painted). */
function buildFace(b, L) {
  const skin = L.skin;
  const H = HEAD;
  const dyed = HAIR_DYED.includes(L.hair);
  const browCol = L.hero ? shade(L.hair, 1.3) : L.hairStyle === 'bald' && !L.facial ? shade(skin, 0.55) : dyed ? '#2a1d15' : shade(L.hair, 0.85);
  const [bt0, tilt, lift] = L.brow || [1, 0, 0];
  const bt = (L.fem ? 0.0056 : 0.0092) * bt0;
  const by = (0.024 + lift) * KY;
  const arch = L.fem ? 0.0042 : 0.0022;
  // The hero's brows are painted hair by hair on his face (FacePainter); the others are built.
  for (const sd of L.hero ? [] : [1, -1]) {
    // Head, arch and tail as overlapping strokes: rising to the arch, then the tail drops.
    const seg = [
      [0.024, 0, 0.018, 1.15],
      [0.04, arch, 0.019, 1],
      [0.055, arch * 0.4 + tilt * 0.004 - 0.0015, 0.016, 0.75],
    ];
    seg.forEach(([x0, dy, len, th], i) => {
      const x = sd * x0 * KX;
      const y = by + dy * KY;
      const rz = sd * (i === 0 ? 0.12 + arch * 20 : i === 1 ? -0.05 : -(0.32 - tilt));
      b.at(x, H.y + y, faceZ(x, y) - 0.0032, 0, sd * (0.08 + i * 0.16), rz).box(B.head, len * KX, bt * th, 0.007, browCol);
    });
  }
  // Facial hair. Beards and stubble leave the painted lips showing.
  const fh = L.facial;
  const my = -0.078 * KY;
  if (fh === 'beard' || fh === 'stubble') {
    grownBeard(b, L, { short: fh === 'stubble' });
    if (fh === 'beard') grownMoustache(b, L);
  } else if (fh === 'full') {
    // A full, thick beard: a grown surface from the cheekbones down over the jaw and under the
    // chin, thinning to nothing at its top edge (painted stubble carries on above it), lumpy,
    // with a heavy moustache and loose tufts at the chin.
    const col = shade(L.hair, 1.05);
    const hi = b.lod === 0;
    const NU = hi ? 40 : 16;
    const NV = hi ? 16 : 7;
    const W = 0.29;
    const TOP = [[0, 0.655], [0.05, 0.645], [0.1, 0.61], [0.16, 0.56], [0.21, 0.5], [0.25, 0.46], [0.29, 0.45]];
    const vTop = (w) => {
      for (let k = 1; k < TOP.length; k++) if (w <= TOP[k][0]) return TOP[k - 1][1] + ((TOP[k][1] - TOP[k - 1][1]) * (w - TOP[k - 1][0])) / (TOP[k][0] - TOP[k - 1][0]);
      return TOP[TOP.length - 1][1];
    };
    const P = [];
    for (let j = 0; j <= NV; j++) {
      const row = [];
      for (let i = 0; i <= NU; i++) {
        const w = -W + (2 * W * i) / NU;
        const aw = Math.abs(w);
        const vt = vTop(aw);
        const v = vt + ((0.97 - vt) * j) / NV;
        const th = v * Math.PI;
        const phi = w * Math.PI * 2;
        const st = Math.sin(th);
        const ct = Math.cos(th);
        const k = ct < 0 ? 1 - (1 - JAW) * -ct : 1;
        const x = H.rx * k * st * Math.sin(phi);
        const y = H.ry * ct;
        const z = H.rz * k * st * Math.cos(phi);
        const n = new THREE.Vector3(x / H.rx ** 2, y / H.ry ** 2, z / H.rz ** 2).normalize();
        const edge = sstep(vt, vt + 0.08, v) * (1 - 0.6 * sstep(0.22, W, aw));
        const chin = Math.exp(-(((v - 0.9) / 0.1) ** 2)) * (1 - aw / W);
        const lump = (vnoise(x * 60, y * 60, z * 60, 11) - 0.45) * 0.012 + (vnoise(x * 150, y * 150, z * 150, 4) - 0.5) * 0.005;
        // Around the lips the beard sinks under the skin, so the painted mouth shows.
        const m = ((x / H.rx) / 0.26) ** 2 + ((y / H.ry + 0.61) / 0.125) ** 2;
        const g = ((0.014 + lump) * edge + 0.012 * chin) * sstep(1.0, 2.2, m) - 0.004 * (1 - sstep(0.9, 1.3, m));
        row.push([x + n.x * g, y + n.y * g - 0.01 * chin, z + n.z * g]);
      }
      P.push(row);
    }
    b.at(0, H.y, H.z).surface(B.head, P, col, false);
    // Moustache: two soft drooping halves meeting the beard at the corners of the mouth.
    const y = my + 0.0125 * KY;
    const i1 = b.pos.length;
    for (const sd of [1, -1]) b.at(sd * 0.0135 * KX, H.y + y, faceZ(sd * 0.0135, y) - 0.002, -0.15, sd * 0.3, sd * 0.32).ellipsoid(B.head, 0.024 * KX, 0.0098, 0.0112, shade(col, 1.08), hi ? 10 : 6, hi ? 6 : 4);
    roughen(b, i1, 0.003, 7);
    if (hi)
      for (let i = 0; i < 9; i++) {
        const t = (i / 8) * 2 - 1;
        const x = t * 0.05 * KX;
        const yy = -H.ry * (0.95 - 0.2 * t * t);
        tuft(b, B.head, [x, H.y + yy, faceZ(x, -H.ry * 0.85) - 0.012], [t * 0.5, -1, 0.2], 0.03 + (i % 3) * 0.008, 0.016, i % 2 ? col : shade(col, 0.85), i, [0, 0, 1]);
      }
  } else if (fh === 'mustache') {
    grownMoustache(b, L, 1.15);
  } else if (fh === 'goatee') {
    grownMoustache(b, L);
    grownBeard(b, L, { chin: true });
  }
  if (L.acc?.includes('earrings')) for (const sd of [1, -1]) b.at(sd * (HEAD.rx + 0.004), H.y - 0.04, H.z).box(B.head, 0.01, 0.018, 0.01, '#ffd23f');
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _tq = new THREE.Quaternion();
const _te = new THREE.Euler();
/** A tapered tuft of hair from `p` along `d` (length len, base radius r), twisted by `seed`. */
const _bx = new THREE.Vector3();
const _bz = new THREE.Vector3();
const _bm = new THREE.Matrix4();
function tuft(b, bone, p, d, len, r, color, seed, n = null, flat = 0.5) {
  _dir.set(d[0], d[1], d[2]).normalize();
  if (n) {
    // A flat clump lying along the surface: its thin axis follows the surface normal.
    _bz.set(n[0], n[1], n[2]);
    _bz.addScaledVector(_dir, -_bz.dot(_dir)).normalize();
    _bx.crossVectors(_dir, _bz).normalize();
    _bm.makeBasis(_bx, _dir, _bz);
    _te.setFromRotationMatrix(_bm);
  } else {
    _tq.setFromUnitVectors(_up, _dir);
    _tq.multiply(new THREE.Quaternion().setFromAxisAngle(_up, seed * 1.7));
    _te.setFromQuaternion(_tq);
  }
  b.at(p[0] + (_dir.x * len) / 2, p[1] + (_dir.y * len) / 2, p[2] + (_dir.z * len) / 2, _te.x, _te.y, _te.z).prism(bone, len, r, r * flat, r * 0.3, r * flat * 0.3, color, 5, false);
}
/** Direction `f` laid onto the plane of normal n, then lifted off it by `lift`. */
function along(f, n, lift) {
  const d = new THREE.Vector3(f[0], f[1], f[2]);
  d.addScaledVector(n, -d.dot(n)).normalize().addScaledVector(n, lift);
  return [d.x, d.y, d.z];
}

// Smooth 3D value noise (lattice hash, trilinear) for lumpy hair and beards.
function vhash(x, y, z, seed) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 144665) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, z, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const sz = fz * fz * (3 - 2 * fz);
  const L = (a, c, t) => a + (c - a) * t;
  const h = (i, j, k) => vhash(xi + i, yi + j, zi + k, seed);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), sx), L(h(0, 1, 0), h(1, 1, 0), sx), sy), L(L(h(0, 0, 1), h(1, 0, 1), sx), L(h(0, 1, 1), h(1, 1, 1), sx), sy), sz);
}
/** Pushes the vertices built since index i0 in or out along their normals (same at shared points). */
function roughen(b, i0, amp, seed) {
  const P = b.pos;
  const N = b.nrm;
  for (let k = i0; k < P.length; k += 3) {
    const n = vnoise(P[k] * 55, P[k + 1] * 55, P[k + 2] * 55, seed) * 0.7 + vnoise(P[k] * 140, P[k + 1] * 140, P[k + 2] * 140, seed + 9) * 0.3;
    const d = (n - 0.45) * amp;
    P[k] += N[k] * d;
    P[k + 1] += N[k + 1] * d;
    P[k + 2] += N[k + 2] * d;
  }
}

function buildHair(b, L) {
  const hi = b.lod === 0;
  const H = HEAD;
  const col = L.hair;
  const seg = hi ? 12 : 8;
  const g = 0.014; // shell growth over the skull
  // Cap over the skull down to the hairline (v1), and a back shell lower down behind the ears.
  const cap = (v1 = 0.36, grow = g, u0 = 0, u1 = 1, c = col) => b.at(0, H.y + 0.004, H.z - 0.004).ellipsoid(B.head, H.rx + grow, H.ry + grow, H.rz + grow, c, seg, 8, 0, Math.min(v1, 0.36), u0, u1, 0.9);
  const backShell = (v0, v1, u0 = 0.22, u1 = 0.78, c = col) => b.at(0, H.y + 0.004, H.z - 0.004).ellipsoid(B.head, H.rx + g, H.ry + g, H.rz + g, c, seg, 8, Math.min(v0, 0.33), v1, u0, u1, 0.9);
  // Any hat but a headband covers the crown: no fringe, curls or buns poking through it.
  const hatHides = !!L.hat && L.hat !== 'headband';
  if (hi && (L.hairStyle === 'short' || L.hairStyle === 'side')) return grownHair(b, L, hatHides);
  switch (L.hairStyle) {
    case 'bald':
      break;
    case 'messy': {
      // Thick, tousled hair swept up and back from the forehead. A lumpy volume grows from the
      // scalp, thickest over the top and front and thinning to nothing at the hairline (with
      // sideburns down to the beard), and long flat locks lie over it following the head round:
      // up and back from the hairline, back over the crown, back and down at the sides, down at
      // the nape, a couple fallen forward. Lock heights are measured from the volume's surface.
      const NU = hi ? 40 : 14;
      const NV = hi ? 14 : 5;
      // Hairline: polar angle from the top (radians) by azimuth |phi| (0 front, pi back).
      const HL = [[0, 1.0], [0.6, 1.1], [0.95, 1.28], [1.1, 1.38], [1.22, 1.62], [1.4, 1.62], [1.5, 1.4], [1.75, 1.46], [2.2, 1.8], [Math.PI, 2.12]];
      const hairline = (phi) => {
        const a = Math.abs(phi);
        for (let k = 1; k < HL.length; k++) if (a <= HL[k][0]) return HL[k - 1][1] + ((HL[k][1] - HL[k - 1][1]) * (a - HL[k - 1][0])) / (HL[k][0] - HL[k - 1][0]);
        return HL[HL.length - 1][1];
      };
      const hatK = hatHides ? 0.4 : 1;
      const vol = (th, phi) => {
        const v = th / hairline(phi);
        const G = 0.024 + 0.012 * Math.max(0, Math.cos(phi)) * g2(th, 0.55, 0.45) - 0.007 * Math.abs(Math.sin(phi)) * sstep(0.9, 1.4, th);
        return 0.003 + (G - 0.003) * hatK * (1 - sstep(0.68, 1.0, v));
      };
      const V = (x, y, z) => new THREE.Vector3(x, y, z);
      // Skull point and normal at polar angle th, azimuth phi (head frame, as the head ellipsoid).
      const skull = (th, phi) => {
        const st = Math.sin(th);
        const ct = Math.cos(th);
        const k = ct < 0 ? 1 - (1 - JAW) * -ct : 1;
        const x = H.rx * k * st * Math.sin(phi);
        const y = H.ry * ct;
        const z = H.rz * k * st * Math.cos(phi);
        return [V(x, y, z), V(x / H.rx ** 2, y / H.ry ** 2, z / H.rz ** 2).normalize()];
      };
      const darkC = shade(col, 0.85);
      const P = [];
      for (let j = 0; j <= NV; j++) {
        const row = [];
        for (let i = 0; i < NU; i++) {
          const phi = (i / NU) * Math.PI * 2 - (i / NU > 0.5 ? Math.PI * 2 : 0);
          const v = j / NV;
          const th = 0.05 + (hairline(phi) - 0.05) * v;
          const [p, n] = skull(th, phi);
          const lump = (vnoise(p.x * 60, p.y * 60, p.z * 60, 5) - 0.45) * 0.014 * hatK * (1 - 0.75 * sstep(0.6, 1, v));
          const g = Math.max(0.002, vol(th, phi) + lump);
          row.push([p.x + n.x * g, p.y + n.y * g, p.z + n.z * g]);
        }
        P.push(row);
      }
      b.at(0, H.y, H.z).surface(B.head, P, mix(col, darkC, 0.5), true);
      // A small disc closing the crown.
      b.at(0, H.y + H.ry + vol(0, 0) - 0.002, H.z).ellipsoid(B.head, 0.016, 0.005, 0.016, mix(col, darkC, 0.5), 8, 3, 0, 0.5);
      const rnd = mulberry(23);
      // Dark brown with warm chestnut lights, close enough in tone that the locks read as one mass.
      const light = mix(col, '#84603f', 0.4);
      const warm = mix(col, '#5e3d26', 0.45);
      const pick = () => {
        const r = rnd();
        return r < 0.18 ? light : r < 0.55 ? warm : r < 0.7 ? darkC : col;
      };
      // A point g above the hair volume in direction u (unit, head frame), and the normal there.
      const surf = (u, g) => {
        const th = Math.acos(Math.max(-1, Math.min(1, u.y)));
        const phi = Math.atan2(u.x, u.z);
        const [p, n] = skull(th, phi);
        p.addScaledVector(n, Math.max(0.002, vol(th, phi) + g)).add(V(0, H.y, H.z));
        return [p, n];
      };
      const count = hi ? 1 : 0.35;
      const segs = hi ? 4 : 3;
      /**
       * One lock from direction u0, combed along `flow` (a function of the point), `len` long
       * over the skull, base half-width r, rising from g0 to g1 above the hair volume, with
       * `droop` bending it down along its length.
       */
      const lock = (u0, flow, len, r, g0, g1, droop, color) => {
        let u = u0.clone().normalize();
        const twist = (rnd() - 0.5) * 0.9;
        const pts = [];
        for (let k = 0; k <= segs; k++) {
          const t = k / segs;
          pts.push(surf(u, g0 + (g1 - g0) * t * t));
          const f = flow(u).add(V(0, -1, 0).multiplyScalar(droop * t));
          // Comb along the surface, swaying a little.
          const n = pts[k][1];
          f.addScaledVector(n, -f.dot(n));
          const side = V().crossVectors(n, f).normalize();
          f.normalize().addScaledVector(side, twist * 0.5 + (rnd() - 0.5) * 0.35).normalize();
          u = u.clone().addScaledVector(f, len / segs / 0.11).normalize();
        }
        for (let k = 0; k < segs; k++) {
          const [p, n] = pts[k];
          const [q] = pts[k + 1];
          const d = q.clone().sub(p);
          const l = d.length();
          if (l < 1e-4) continue;
          d.divideScalar(l);
          const ra = r * (1 - (0.8 * k) / segs);
          const rb = r * (1 - (0.8 * (k + 1)) / segs);
          _bz.copy(n).addScaledVector(d, -n.dot(d)).normalize();
          _bx.crossVectors(d, _bz).normalize();
          _bm.makeBasis(_bx, d, _bz);
          _te.setFromRotationMatrix(_bm);
          const m = p.clone().addScaledVector(d, l / 2);
          b.at(m.x, m.y, m.z, _te.x, _te.y, _te.z).prism(B.head, l * 1.08, ra, ra * 0.3, rb, rb * 0.3, color, 4, false);
        }
      };
      const fromAngles = (lat, lon) => V(Math.sin(lat) * Math.sin(lon), Math.cos(lat), Math.sin(lat) * Math.cos(lon));
      const back = () => V(0, 0.25, -1);
      const sideFlow = (u) => V(Math.sign(u.x) * 0.15, -0.55, -1);
      const nape = () => V(0, -1, -0.15);
      const lift = hatHides ? 0.4 : 1;
      if (!hatHides) {
        // The hairline: locks rising off the forehead and swept up and back over the top.
        for (let i = 0; i < 40 * count; i++) {
          const lon = (rnd() - 0.5) * 2.0;
          lock(fromAngles(hairline(lon) - 0.03 - rnd() * 0.08, lon), (u) => V(u.x * 0.3, 0.75, -0.7), 0.08 + rnd() * 0.05, 0.017 + rnd() * 0.009, -0.003, 0.003 + rnd() * 0.01, 0, pick());
        }
        // Top: back over the crown, lifting at the front.
        for (let i = 0; i < 40 * count; i++) {
          const lon = (rnd() - 0.5) * 1.9;
          const lat = 0.3 + rnd() * 0.6;
          const front = 1 - Math.abs(lon) / 0.95;
          lock(fromAngles(lat, lon), back, 0.1 + rnd() * 0.07, 0.022 + rnd() * 0.012, -0.006, 0.002 + 0.01 * rnd() + 0.006 * front, 0, pick());
        }
        // A couple of short loose strands fallen forward at the hairline, off to one side.
        for (let i = 0; i < 2 * count; i++) {
          const lon = -0.36 + rnd() * 0.4;
          lock(fromAngles(0.9 + rnd() * 0.06, lon), () => V(lon * 0.8, 0.2, 1), 0.035 + rnd() * 0.012, 0.0075 + rnd() * 0.003, 0.004, 0.004, 1.3, pick());
        }
      }
      // Crown and the back of the top, combed back and down (under a hat only the lower ones).
      for (let i = 0; i < 26 * count; i++) {
        const lon = Math.PI + (rnd() - 0.5) * 3.4;
        const lat = 0.15 + rnd() * 0.6;
        if (hatHides && lat < 0.6) continue;
        lock(fromAngles(lat, lon), (u) => V(u.x * 0.3, -0.4, -1), 0.08 + rnd() * 0.05, 0.022 + rnd() * 0.01, -0.006, (0.006 + rnd() * 0.012) * lift, 0.4, pick());
      }
      // Sides: back and down over the tops of the ears.
      for (const sd of [1, -1])
        for (let i = 0; i < 14 * count; i++) {
          const lon = sd * (Math.PI / 2 + (rnd() - 0.6) * 1.1);
          const lat = 0.9 + rnd() * 0.4;
          lock(fromAngles(lat, lon), sideFlow, 0.06 + rnd() * 0.04, 0.018 + rnd() * 0.008, -0.006, (0.004 + rnd() * 0.01) * lift, 0.6, pick());
        }
      // Back of the head down to the nape.
      for (let i = 0; i < 20 * count; i++) {
        const lon = Math.PI + (rnd() - 0.5) * 2.4;
        const lat = 1.0 + rnd() * 0.55;
        lock(fromAngles(lat, lon), nape, 0.06 + rnd() * 0.04, 0.02 + rnd() * 0.01, -0.006, (0.004 + rnd() * 0.01) * lift, 0.3, pick());
      }
      break;
    }
    case 'buzz':
      b.at(0, H.y + 0.002, H.z - 0.003).ellipsoid(B.head, H.rx + 0.004, H.ry + 0.004, H.rz + 0.004, mix(L.skin, col, 0.6), seg, 8, 0, 0.45, 0, 1, 0.9);
      backShell(0.4, 0.62);
      break;
    case 'mohawk':
      b.at(0, H.y + 0.002, H.z - 0.003).ellipsoid(B.head, H.rx + 0.003, H.ry + 0.003, H.rz + 0.003, mix(L.skin, col, 0.35), seg, 8, 0, 0.5, 0, 1, 0.9);
      if (!hatHides) b.at(0, H.y + 0.11, H.z - 0.03, -0.2, 0, 0).box(B.head, 0.04, 0.09, 0.24, col, 0.6, 0.9);
      break;
    case 'long':
      cap(0.45);
      backShell(0.4, 0.75);
      b.at(0, H.y - 0.12, H.z - 0.085, 0.12, 0, 0).box(B.head, 0.22, 0.24, 0.07, col, 1.08);
      for (const sd of [1, -1]) b.at(sd * (H.rx + 0.006), H.y - 0.06, H.z - 0.01).box(B.head, 0.03, 0.2, 0.12, col, 1, 0.8);
      if (hi) b.at(0, H.y + 0.085, faceZ(0, 0.085) + 0.004, -0.35, 0, 0.25).box(B.head, 0.15, 0.04, 0.03, col);
      break;
    case 'ponytail':
      cap(0.48);
      backShell(0.4, 0.66);
      b.at(0, H.y + 0.03, H.z - H.rz - 0.03).ellipsoid(B.head, 0.03, 0.03, 0.03, shade(col, 0.8), 6, 4);
      b.at(0, H.y - 0.08, H.z - H.rz - 0.055, 0.18, 0, 0).prism(B.head, 0.2, 0.035, 0.03, 0.022, 0.02, col, 6);
      break;
    case 'bun':
      cap(0.5);
      backShell(0.4, 0.66);
      if (!hatHides) b.at(0, H.y + 0.1, H.z - 0.07).ellipsoid(B.head, 0.055, 0.05, 0.055, col, hi ? 8 : 6, 5);
      break;
    case 'bob':
      cap(0.46);
      backShell(0.38, 0.8, 0.14, 0.86);
      if (hi) b.at(0, H.y + 0.08, faceZ(0, 0.08) + 0.006, -0.4, 0, 0).box(B.head, 0.2, 0.035, 0.03, col);
      break;
    case 'afro':
      if (!hatHides) b.at(0, H.y + 0.03, H.z - 0.012).ellipsoid(B.head, H.rx + 0.05, H.ry + 0.045, H.rz + 0.05, col, seg, 8, 0, 0.62, 0, 1, 0.9);
      else cap(0.45);
      backShell(0.5, 0.7);
      break;
    case 'curly':
      cap(0.44);
      backShell(0.4, 0.66);
      if (hi && !hatHides)
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          b.at(Math.sin(a) * 0.08, H.y + 0.095 + Math.cos(a * 2) * 0.01, H.z - 0.01 + Math.cos(a) * 0.075).ellipsoid(B.head, 0.04, 0.032, 0.04, shade(col, i % 2 ? 1 : 0.88), 6, 4, 0, 0.6);
        }
      break;
    case 'side':
      cap(0.43);
      backShell(0.4, 0.64);
      break;
    default:
      // short
      cap(0.42);
      backShell(0.4, 0.62);
  }
  // Sideburns.
  if (hi && L.hairStyle === 'buzz') for (const sd of [1, -1]) b.at(sd * (H.rx - 0.005), H.y + 0.006, H.z + 0.028, 0, sd * 0.2, 0).box(B.head, 0.008, 0.046, 0.026, col, 0.9);
}

function buildHat(b, L) {
  const hi = b.lod === 0;
  const H = HEAD;
  const top = H.y + H.ry;
  switch (L.hat) {
    case 'cap': {
      const c = L.hatColor || L.topColor;
      b.at(0, H.y + 0.012, H.z - 0.006).ellipsoid(B.head, H.rx + 0.02, H.ry + 0.02, H.rz + 0.02, c, hi ? 12 : 8, 8, 0, 0.42);
      b.at(0, H.y + 0.075, H.z + H.rz + 0.045, 0.12, 0, 0).box(B.head, 0.19, 0.014, 0.11, shade(c, 0.85), 1, 0.9);
      if (hi) {
        b.at(0, top + 0.022, H.z).box(B.head, 0.02, 0.012, 0.02, shade(c, 0.7));
        b.at(0, H.y + 0.1, faceZ(0, 0.1) + 0.018, -0.3, 0, 0).box(B.head, 0.06, 0.035, 0.008, L.accent || '#ffffff');
      }
      break;
    }
    case 'police': {
      b.at(0, top - 0.005, H.z).prism(B.head, 0.07, H.rx + 0.01, H.rz + 0.004, H.rx + 0.022, H.rz + 0.018, '#141b30', hi ? 12 : 8, true, '#1b2340');
      b.at(0, top - 0.03, H.z).prism(B.head, 0.022, H.rx + 0.012, H.rz + 0.007, H.rx + 0.013, H.rz + 0.008, '#0b0b0b', hi ? 12 : 8, false);
      b.at(0, top - 0.04, H.z + H.rz + 0.03, 0.22, 0, 0).box(B.head, 0.18, 0.012, 0.085, '#0a0a0a', 1, 0.9);
      if (hi) b.at(0, top, faceZ(0, 0.11) + 0.03).box(B.head, 0.035, 0.035, 0.008, '#e8c547');
      break;
    }
    case 'beanie': {
      const c = L.hatColor || '#22223b';
      b.at(0, H.y + 0.01, H.z - 0.004).ellipsoid(B.head, H.rx + 0.022, H.ry + 0.03, H.rz + 0.022, c, hi ? 12 : 8, 8, 0, 0.42);
      b.at(0, H.y + 0.065, H.z - 0.004).prism(B.head, 0.04, H.rx + 0.026, H.rz + 0.026, H.rx + 0.026, H.rz + 0.026, shade(c, 0.82), hi ? 12 : 8, false);
      break;
    }
    case 'sunhat': {
      const c = L.hatColor || '#e9d8a6';
      b.at(0, top - 0.01, H.z).prism(B.head, 0.07, H.rx + 0.006, H.rz + 0.006, H.rx - 0.014, H.rz - 0.014, c, hi ? 12 : 8);
      b.at(0, top - 0.045, H.z).prism(B.head, 0.012, H.rx + 0.106, H.rz + 0.106, H.rx + 0.086, H.rz + 0.086, c, hi ? 14 : 8);
      b.at(0, top - 0.025, H.z).prism(B.head, 0.022, H.rx + 0.008, H.rz + 0.008, H.rx + 0.007, H.rz + 0.007, L.accent || '#e63946', hi ? 12 : 8, false);
      break;
    }
    case 'fedora': {
      const c = '#5b4a3a';
      b.at(0, top + 0.012, H.z).prism(B.head, 0.09, H.rx + 0.008, H.rz + 0.006, H.rx - 0.019, H.rz - 0.019, c, hi ? 10 : 8);
      b.at(0, top - 0.03, H.z).prism(B.head, 0.012, H.rx + 0.066, H.rz + 0.066, H.rx + 0.056, H.rz + 0.056, shade(c, 0.9), hi ? 12 : 8);
      b.at(0, top - 0.015, H.z).prism(B.head, 0.02, H.rx + 0.01, H.rz + 0.008, H.rx + 0.009, H.rz + 0.007, '#1a1a1a', hi ? 10 : 8, false);
      break;
    }
    case 'hardhat': {
      const c = L.hatColor || '#ffd400';
      b.at(0, H.y + 0.02, H.z - 0.004).ellipsoid(B.head, H.rx + 0.032, H.ry + 0.03, H.rz + 0.032, c, hi ? 12 : 8, 8, 0, 0.45);
      b.at(0, H.y + 0.055, H.z + 0.01).prism(B.head, 0.014, H.rx + 0.046, H.rz + 0.056, H.rx + 0.046, H.rz + 0.056, shade(c, 0.9), hi ? 12 : 8);
      if (hi) b.at(0, top + 0.035, H.z).box(B.head, 0.03, 0.02, 0.2, shade(c, 0.85));
      break;
    }
    case 'balaclava': {
      // Knitted hood over the whole head, with a slot for the (painted) eyes.
      const c = L.hatColor || '#1a1b1f';
      const n = hi ? 20 : 10;
      const r = hi ? 14 : 8;
      const ry = H.ry + 0.026;
      const v = (y) => Math.acos(y / ry) / Math.PI;
      const w = 0.15; // half the slot, as a share of the way round
      const up = v(EYE_Y + 0.026);
      const lo = v(EYE_Y - 0.021);
      const hood = (v0, v1, u0, u1, k, m) => b.at(0, H.y, H.z).ellipsoid(B.head, H.rx + 0.023, ry, H.rz + 0.023, c, k, m, v0, v1, u0, u1, JAW);
      hood(0, 1, w - 0.03, 1.03 - w, n, r); // (overlapping the front, so that no crack shows)
      hood(0, up, -w, w, hi ? 8 : 4, hi ? 6 : 3);
      hood(lo, 1, -w, w, hi ? 8 : 4, hi ? 7 : 4);
      // Over the nose, and down into the collar.
      if (hi) b.at(0, H.y + EYE_Y - 0.044, H.z + H.rz + 0.004).ellipsoid(B.head, 0.026, 0.028, 0.032, c, 8, 6);
      b.at(0, H.y - H.ry - 0.01, H.z - 0.016).prism(B.head, 0.09, 0.072, 0.076, 0.07, 0.076, c, n, false);
      break;
    }
    case 'helmet': {
      // Full-face motorcycle helmet: shell, chin bar and a dark visor.
      const c = L.hatColor || '#f2f2f2';
      const n = hi ? 16 : 9;
      b.at(0, H.y + 0.012, H.z - 0.006).ellipsoid(B.head, H.rx + 0.038, H.ry + 0.036, H.rz + 0.036, c, n, hi ? 10 : 6, 0, 0.5);
      b.at(0, H.y - 0.05, H.z - 0.006).prism(B.head, 0.12, H.rx + 0.026, H.rz + 0.026, H.rx + 0.037, H.rz + 0.034, c, n, false, shade(c, 0.6));
      b.at(0, H.y - 0.072, H.z + 0.018).ellipsoid(B.head, H.rx + 0.03, 0.05, H.rz + 0.034, c, n, 6);
      b.at(0, H.y + 0.012, H.z - 0.006).ellipsoid(B.head, H.rx + 0.05, H.ry + 0.046, H.rz + 0.054, '#14171c', hi ? 12 : 6, hi ? 5 : 3, 0.35, 0.585, -0.2, 0.2);
      break;
    }
    case 'headband': {
      b.at(0, H.y + 0.07, H.z - 0.002).prism(B.head, 0.035, H.rx + 0.006, H.rz + 0.006, H.rx + 0.004, H.rz + 0.004, L.topColor, hi ? 12 : 8, false);
      break;
    }
    case 'bandana': {
      const c = L.hatColor || '#b3122e';
      b.at(0, H.y + 0.01, H.z - 0.004).ellipsoid(B.head, H.rx + 0.016, H.ry + 0.016, H.rz + 0.016, c, hi ? 12 : 8, 8, 0, 0.4);
      if (hi) b.at(0, H.y + 0.02, H.z - H.rz - 0.02, 0.5, 0, 0).box(B.head, 0.05, 0.07, 0.015, shade(c, 0.85));
      break;
    }
    default:
      break;
  }
}

function buildGlasses(b, L) {
  const H = HEAD;
  const ey = H.y + EYE_Y;
  const sun = L.glasses === 'sun';
  const frame = sun ? '#0a0a0a' : '#2e2018';
  const w = 0.044 * KX;
  const h = sun ? 0.03 : 0.028;
  for (const sd of [1, -1]) {
    const ex = sd * 0.042 * KX;
    const z = faceZ(ex, EYE_Y) + 0.011;
    if (sun) {
      b.at(ex, ey, z).box(B.head, w, h, 0.005, '#121418');
      b.at(ex, ey + h / 2, z + 0.001).box(B.head, w + 0.002, 0.005, 0.006, frame);
    } else {
      // Rims only, so the eyes show through.
      b.at(ex, ey + h / 2, z).box(B.head, w, 0.0045, 0.004, frame);
      b.at(ex, ey - h / 2, z).box(B.head, w, 0.003, 0.004, frame);
      for (const e of [1, -1]) b.at(ex + (e * w) / 2, ey, z).box(B.head, 0.0035, h, 0.004, frame);
    }
    b.at(sd * (H.rx - 0.002), ey + 0.004, H.z + 0.03).box(B.head, 0.006, 0.006, 0.11, frame);
  }
  b.at(0, ey + 0.006, faceZ(0, EYE_Y + 0.006) + 0.008).box(B.head, 0.084 * KX - w, 0.005, 0.005, frame);
}

// The main character's bare torso: a base silhouette lofted through rings (y, half-width, front
// and back depth, metres at build 1), sculpted with the muscles of a lean, heavily built man:
// full pectorals with an undercut lower edge, an eight-pack, obliques over the hips, serratus
// fingers under the armpits, lats, the trapezius sloping up into a thick neck, shoulder blades
// and the long muscles either side of the spine.
const HERO_RINGS = [
  [0.975, 0.152, 0.097, 0.095],
  [1.0, 0.148, 0.096, 0.093],
  [1.04, 0.143, 0.096, 0.09],
  [1.08, 0.143, 0.097, 0.089],
  [1.12, 0.148, 0.098, 0.09],
  [1.16, 0.157, 0.1, 0.094],
  [1.2, 0.17, 0.101, 0.098],
  [1.24, 0.184, 0.103, 0.103],
  [1.27, 0.195, 0.105, 0.107],
  [1.3, 0.204, 0.107, 0.11],
  [1.33, 0.211, 0.108, 0.112],
  [1.36, 0.215, 0.107, 0.112],
  [1.39, 0.216, 0.104, 0.111],
  [1.42, 0.214, 0.099, 0.108],
  [1.445, 0.207, 0.093, 0.103],
  [1.465, 0.194, 0.086, 0.097],
  [1.485, 0.172, 0.078, 0.09],
  [1.505, 0.138, 0.07, 0.08],
  [1.525, 0.1, 0.063, 0.069],
  [1.545, 0.055, 0.05, 0.052],
];
const g2 = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
const sstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Base ring at height y (Catmull-Rom through HERO_RINGS). */
function heroRing(y) {
  const R = HERO_RINGS;
  let k = 0;
  while (k < R.length - 2 && y > R[k + 1][0]) k++;
  const t = Math.max(0, Math.min(1, (y - R[k][0]) / (R[k + 1][0] - R[k][0])));
  const p0 = R[Math.max(0, k - 1)];
  const p1 = R[k];
  const p2 = R[k + 1];
  const p3 = R[Math.min(R.length - 1, k + 2)];
  const out = [y];
  for (let c = 1; c < 4; c++) {
    const a = p0[c];
    const b = p1[c];
    const d = p2[c];
    const e = p3[c];
    out.push(0.5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (-a + 3 * b - 3 * d + e) * t * t * t));
  }
  return out;
}
/** Lower edge of the pectorals: lowest under the nipple, rising to the armpit and the sternum. */
const pecEdge = (xb) => 1.284 + 3.4 * (xb - 0.09) ** 2;
/** Outward relief of the front (|x| = xb at build 1, height y), metres. */
function heroFront(xb, y) {
  // Pectorals: a thick fan from the sternum to the armpit, cut off sharply underneath.
  const e = pecEdge(xb);
  const pecY = sstep(e - 0.003, e + 0.024, y) * (1 - sstep(1.4, 1.475, y));
  const pecX = sstep(0.004, 0.028, xb) * (1 - sstep(0.165, 0.215, xb));
  const pec = (0.017 + 0.021 * g2(y, e + 0.04, 0.05)) * pecY * pecX;
  // Rectus abdominis: a raised band either side of the centre line in four rows of blocks.
  const absX = 1 - sstep(0.052, 0.084, xb);
  const absY = sstep(0.985, 1.03, y) * (1 - sstep(1.255, 1.29, y));
  let blocks = 0;
  for (const [c, h, a] of [[1.252, 0.018, 0.0055], [1.192, 0.02, 0.006], [1.128, 0.021, 0.006], [1.05, 0.034, 0.0045]]) blocks += a * g2(y, c, h);
  const abs = absX * absY * (0.004 + blocks * g2(xb, 0.034, 0.024)) - 0.0045 * g2(xb, 0, 0.0065) * absY;
  // External obliques bulging over the hips, cut off by the groin lines (the "V").
  const obl = 0.009 * g2(xb, 0.128, 0.026) * g2(y, 1.07, 0.05);
  const vd = (xb - 0.04) * 0.79 - (y - 0.975) * 0.61; // distance from the groin line
  const vline = y < 1.1 ? -0.0045 * g2(vd, 0, 0.006) * sstep(0.03, 0.07, xb) : 0;
  // Serratus: slanted fingers under the armpit.
  const sv = y - 0.5 * (xb - 0.165);
  let ser = 0;
  for (const c of [1.205, 1.24, 1.275]) ser += 0.0035 * g2(sv, c, 0.0085);
  ser *= g2(xb, 0.165, 0.022) * (y < pecEdge(xb) + 0.01 ? 1 : 0.3);
  // Collarbones and the hollow above them.
  const clav = 0.003 * g2(y, 1.468 - 0.1 * (xb - 0.09) ** 2 * 4, 0.012) * sstep(0.02, 0.05, xb) * (1 - sstep(0.15, 0.19, xb));
  return pec + abs + obl + vline + ser + clav;
}
/** Outward relief of the back. */
function heroBack(xb, y) {
  const spine = -0.0055 * g2(xb, 0, 0.009) * (1 - sstep(1.44, 1.5, y));
  const erect = 0.011 * g2(xb, 0.034, 0.02) * g2(y, 1.05, 0.11);
  const blade = 0.011 * g2(xb, 0.095, 0.038) * g2(y, 1.36, 0.05);
  const teres = 0.008 * g2(xb, 0.155, 0.03) * g2(y, 1.31, 0.04);
  const trap = 0.009 * g2(xb, 0.05, 0.045) * g2(y, 1.43, 0.06);
  const lat = 0.006 * g2(xb, 0.13, 0.04) * g2(y, 1.2, 0.07);
  return spine + erect + blade + teres + trap + lat;
}
/** Sideways relief at the flanks (front half: obliques; back half: lats). */
function heroSide(y, front) {
  return front ? 0.006 * g2(y, 1.07, 0.05) : 0.01 * g2(y, 1.27, 0.07);
}

function buildHeroTorso(b, L) {
  const hi = b.lod === 0;
  const s = L.build || 1;
  const zs = Math.sqrt(s);
  const N = hi ? 44 : 14;
  const y0 = HERO_RINGS[0][0];
  const y1 = HERO_RINGS[HERO_RINGS.length - 1][0];
  const NR = hi ? 38 : 12;
  const tint = new THREE.Color(L.skin);
  const have = new THREE.Color(HERO_SKIN);
  tint.setRGB(tint.r / have.r, tint.g / have.g, tint.b / have.b);
  const e = 2 / 2.6; // superellipse: a flat front and back with rounded sides
  const P = [];
  for (let j = 0; j <= NR; j++) {
    const [y, X, Zf, Zb] = heroRing(y0 + ((y1 - y0) * j) / NR);
    const ring = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const sa = Math.sin(a);
      const ca = Math.cos(a);
      let x = X * s * Math.sign(sa) * Math.abs(sa) ** e;
      let z = (ca >= 0 ? Zf : Zb) * zs * Math.sign(ca) * Math.abs(ca) ** e;
      const xb = Math.abs(x) / s;
      if (ca > 0) z += heroFront(xb, y) * zs * ca ** 0.45;
      else z -= heroBack(xb, y) * zs * (-ca) ** 0.45;
      x += Math.sign(sa) * heroSide(y, ca > 0) * s * Math.abs(sa) ** 2;
      ring.push([x, y, z]);
    }
    P.push(ring);
  }
  const R = P.length;
  const nrm = P.map((ring, j) =>
    ring.map((p, i) => {
      const pa = ring[(i + 1) % N];
      const pb = ring[(i - 1 + N) % N];
      const pu = P[Math.min(R - 1, j + 1)][i];
      const pd = P[Math.max(0, j - 1)][i];
      const ax = pa[0] - pb[0];
      const ay = pa[1] - pb[1];
      const az = pa[2] - pb[2];
      const yx = pu[0] - pd[0];
      const yy = pu[1] - pd[1];
      const yz = pu[2] - pd[2];
      const n = new THREE.Vector3(ay * yz - az * yy, az * yx - ax * yz, ax * yy - ay * yx).normalize();
      return [n.x, n.y, n.z];
    }),
  );
  const uv = [[0, 0], [0, 0], [0, 0], [0, 0]];
  for (let j = 0; j < R - 1; j++) {
    const bone = (P[j][0][1] + P[j + 1][0][1]) / 2 < 1.2 ? B.spine : B.chest;
    for (let i = 0; i < N; i++) {
      const i1 = (i + 1) % N;
      const back = Math.cos(((i + 0.5) / N) * Math.PI * 2) < 0;
      const q = [
        [j, i],
        [j, i1],
        [j + 1, i1],
        [j + 1, i],
      ];
      q.forEach(([jj, ii], k) => torsoUV(P[jj][ii][0] / s, P[jj][ii][1], back, uv[k]));
      for (const k of [0, 1, 2, 0, 2, 3]) b.raw(bone, P[q[k][0]][q[k][1]], nrm[q[k][0]][q[k][1]], uv[k], tint);
      // Under the chest/belly joint a slightly smaller copy moves with the chest, so bending
      // never opens a gap at the seam.
      if (bone === B.spine && P[j + 1][0][1] >= 1.2 - 1e-6)
        for (const k of [0, 1, 2, 0, 2, 3]) {
          const p = P[q[k][0]][q[k][1]];
          b.raw(B.chest, [p[0] * 0.985, p[1], p[2] * 0.985], nrm[q[k][0]][q[k][1]], uv[k], tint);
        }
    }
  }
}

// Hero arms, sculpted around the bone (angle 0 = front, pi/2 = the outside of the arm), metres
// before the build scaling: the deltoid capping the shoulder and running down to a point on the
// outside of the upper arm, biceps in front, triceps behind, the forearm swelling below the
// elbow (brachioradialis on the outer front, flexors inside) and narrowing to a flat wrist.
const HERO_ARM = { top: 1.48, elbow: 1.14, wrist: 0.872 };
function heroUpperArm(y, th) {
  const c = Math.cos(th);
  const sn = Math.sin(th); // + outside, - inside
  const t = (HERO_ARM.top - y) / (HERO_ARM.top - HERO_ARM.elbow); // 0 at the shoulder, 1 at the elbow
  // Round over the shoulder: the radius closes towards the very top like a ball.
  const CAP = 0.075;
  const cap = Math.sqrt(Math.max(0, 1 - ((CAP - Math.min(CAP, HERO_ARM.top - y)) / CAP) ** 2));
  let r = 0.055 - 0.008 * t;
  // Deltoid: thick at the top all round the outside, narrowing to its insertion halfway down.
  const dw = 0.9 + 0.9 * (1 - sstep(0.15, 0.55, t)); // angular half-width (radians) about the outside
  const dAng = Math.max(0, 1 - ((th - Math.PI / 2 + (th > Math.PI * 1.5 ? -Math.PI * 2 : 0)) / dw) ** 2);
  r += 0.039 * dAng * (1 - sstep(0.1, 0.56, t)) * sstep(-0.05, 0.12, t);
  // Biceps peak in front, triceps behind and to the outside.
  r += 0.031 * Math.max(0, c) ** 1.6 * g2(t, 0.6, 0.22);
  r += 0.025 * Math.max(0, -c * 0.85 + sn * 0.3) ** 1.3 * g2(t, 0.45, 0.24);
  // Brachialis showing on the outside between biceps and triceps, low down.
  r += 0.006 * Math.max(0, sn) ** 2 * g2(t, 0.68, 0.15);
  // Flatter on the inside against the chest.
  r -= 0.008 * Math.max(0, -sn) ** 2 * g2(t, 0.4, 0.3);
  // A little narrower at the elbow, where it meets the top of the forearm.
  r -= 0.003 * sstep(0.8, 1.0, t);
  return r * cap;
}
function heroForearm(y, th) {
  const c = Math.cos(th);
  const sn = Math.sin(th);
  const t = (HERO_ARM.elbow + 0.025 - y) / (HERO_ARM.elbow + 0.025 - HERO_ARM.wrist); // 0 elbow, 1 wrist
  // Base: round below the elbow, a flat oval at the wrist (wide front to back). The top starts
  // inside the end of the upper arm and swells out of it.
  const k = 0.72 + 0.28 * sstep(0, 0.2, t);
  const rx = (0.051 - 0.026 * sstep(0.3, 1, t)) * k;
  const rz = (0.052 - 0.019 * sstep(0.3, 1, t)) * k;
  let r = 1 / Math.sqrt((sn / rx) ** 2 + (c / rz) ** 2);
  // Brachioradialis and wrist extensors on the outer front, flexors inside.
  const grow = sstep(0.06, 0.22, t);
  r += 0.018 * Math.max(0, Math.cos(th - 0.75)) ** 1.5 * g2(t, 0.27, 0.16) * grow;
  r += 0.012 * Math.max(0, Math.cos(th + 0.95)) ** 1.5 * g2(t, 0.3, 0.19) * grow;
  // Ulna ridge behind.
  r += 0.003 * Math.max(0, -c) * g2(t, 0.4, 0.3);
  return r;
}
/** Builds one arm part from a radius function: rings from the top down, mirrored for the right arm. */
function heroLimb(b, bone, x, z, sd, yA, yB, rows, sides, radius, color, uvArm) {
  const P = [];
  const UV = [];
  for (let j = 0; j <= rows; j++) {
    const y = yA + ((yB - yA) * j) / rows;
    const ring = [];
    const ur = [];
    for (let i = 0; i <= sides; i++) {
      // Walk round the opposite way on the right arm so the mirrored surface still faces out.
      const th = ((sd > 0 ? i : sides - i) / sides) * Math.PI * 2;
      const r = radius(y, th);
      ring.push([x + sd * r * Math.sin(th), y, z + r * Math.cos(th)]);
      ur.push(uvArm ? uvArm(th / (Math.PI * 2), y, [0, 0]) : null);
    }
    P.push(ring);
    UV.push(ur);
  }
  b.surfaceUV(bone, P, color, UV);
}

// Hands. The arm hangs with the palm towards the body (-sd * x), fingers pointing down.
const _hd = new THREE.Vector3();
const _hq = new THREE.Quaternion();
const _he = new THREE.Euler();
const _down = new THREE.Vector3(0, -1, 0);
const HAND_L = { palm: B.handL, index: B.indexL, index2: B.index2L, fingers: B.fingersL, fingers2: B.fingers2L, thumb: B.thumbL, thumb2: B.thumb2L };
const HAND_R = { palm: B.handR, index: B.indexR, index2: B.index2R, fingers: B.fingersR, fingers2: B.fingers2R, thumb: B.thumbR, thumb2: B.thumb2R };
/** One finger bone from p along d: a tapered tube with a rounded joint at its start. */
function phalanx(b, bone, p, d, len, r0, r1, color, tip) {
  _hd.set(d[0], d[1], d[2]).normalize();
  _hq.setFromUnitVectors(_down, _hd);
  _he.setFromQuaternion(_hq);
  const e = [p[0] + _hd.x * len, p[1] + _hd.y * len, p[2] + _hd.z * len];
  b.at(p[0] + (_hd.x * len) / 2, p[1] + (_hd.y * len) / 2, p[2] + (_hd.z * len) / 2, _he.x, _he.y, _he.z).prism(bone, len, r1, r1 * 0.92, r0, r0 * 0.92, color, 6, false);
  b.at(p[0], p[1], p[2]).ellipsoid(bone, r0, r0, r0 * 0.95, color, 6, 3);
  if (tip) b.at(e[0], e[1], e[2], _he.x, _he.y, _he.z).ellipsoid(bone, r1, r1 * 1.05, r1 * 0.92, color, 6, 3, 0.5, 1);
  return e;
}
/** Curl c (toward the palm) and spread z as a direction. */
const fdir = (sd, c, z) => [-sd * Math.sin(c), -Math.cos(c), z];
function buildHand(b, hb, x0, z0, sd, skin, k) {
  const bone = hb.palm;
  const fc = skin;
  const zc = z0 + 0.004;
  // Palm: a flat block, narrower at the wrist, rounded across the knuckles; heel of the thumb.
  b.at(x0, 0.84, zc).prism(bone, 0.07 * k, 0.0165 * k, 0.041 * k, 0.016 * k, 0.032 * k, skin, 8, true);
  b.at(x0, 0.806, zc).ellipsoid(bone, 0.0165 * k, 0.011 * k, 0.041 * k, skin, 8, 4);
  b.at(x0 - sd * 0.005, 0.852, zc + 0.022 * k).ellipsoid(bone, 0.014 * k, 0.026 * k, 0.016 * k, skin, 6, 4);
  // Fingers: index (front) to little finger (back), two segments each, curling more toward
  // the little finger as a relaxed hand does.
  const F = [
    [0.028, 0.036, 0.03, 0.0094, 0.05, 0.24],
    [0.0095, 0.04, 0.032, 0.0099, 0.0, 0.3],
    [-0.009, 0.037, 0.03, 0.0093, -0.04, 0.36],
    [-0.026, 0.029, 0.024, 0.0081, -0.09, 0.44],
  ];
  F.forEach(([fz, l1, l2, r, spread, c], i) => {
    const near = i ? hb.fingers : hb.index;
    const far = i ? hb.fingers2 : hb.index2;
    const p = [x0 + sd * 0.001, 0.808 - (Math.abs(fz) > 0.02 ? 0.004 : 0) * k, zc + fz * k];
    const m = phalanx(b, near, p, fdir(sd, c, spread), l1 * k, r * k, r * 0.9 * k, fc, false);
    phalanx(b, far, m, fdir(sd, c + 0.62, spread * 1.3), l2 * k, r * 0.9 * k, r * 0.78 * k, fc, true);
  });
  // Thumb from the heel of the hand, forward and across the palm.
  const t0 = [x0 - sd * 0.01 * k, 0.842, z0 + 0.034 * k];
  const t1 = phalanx(b, hb.thumb, t0, [-sd * 0.35, -0.75, 0.55], 0.036 * k, 0.012 * k, 0.0105 * k, skin, false);
  phalanx(b, hb.thumb2, t1, [-sd * 0.55, -0.82, 0.2], 0.03 * k, 0.0105 * k, 0.009 * k, fc, true);
}

/** Torso, arms and clothing on top. */
function buildTorso(b, L) {
  const hi = b.lod === 0;
  const s = L.build || 1;
  const fem = L.fem;
  const heavy = 1; // weight is applied afterwards (shapeBody)
  const skin = L.skin;
  const top = L.top;
  const bare = top === 'bare' || top === 'bikini';
  const tc = bare ? skin : L.topColor;
  const sides = hi ? 10 : 7;
  const shoulderX = (fem ? 0.175 : 0.212) * s;
  const waistX = (fem ? 0.142 : 0.165) * s * heavy;
  const chestCol = L.jacket || (top === 'suit' ? L.topColor : top === 'hivis' ? L.topColor : tc);
  const bellyCol = L.jacket || (top === 'suit' ? L.topColor : tc);
  const hero = bare && L.muscle > 0;
  if (hero) buildHeroTorso(b, L);
  else {
    // Chest (to the shoulders) and belly.
    b.at(0, 1.305, 0).prism(B.chest, 0.27, waistX * 1.04, 0.108 * heavy, shoulderX, fem ? 0.122 : 0.116, chestCol, sides);
    b.at(0, 1.1, 0.002).prism(B.spine, 0.2, (fem ? 0.15 : 0.162) * s * heavy, 0.102 * heavy, waistX * 1.04, 0.108 * heavy, bellyCol, sides, false);
    // Shoulder slope towards the neck.
    b.at(0, 1.462, -0.004).prism(B.chest, 0.055, shoulderX * 0.98, fem ? 0.118 : 0.112, 0.09, 0.08, chestCol, sides);
  }

  // Arms.
  const longSleeve = L.sleeves === 'long' || !!L.jacket || top === 'suit';
  const noSleeve = top === 'tank' || bare;
  const sleeveCol = L.jacket || (top === 'suit' ? L.topColor : tc);
  for (const sd of [1, -1]) {
    const ua = sd > 0 ? B.upperArmL : B.upperArmR;
    const la = sd > 0 ? B.lowerArmL : B.lowerArmR;
    // Built on the default shoulder; fitSkeleton moves the joint out for broader frames.
    const x = 0.235 * sd;
    const armR = fem ? 0.052 : 0.061;
    const fa = armR * 0.86;
    if (hero) {
      // Sculpted, painted muscle (see heroUpperArm / heroForearm).
      const tint = new THREE.Color(skin);
      const have = new THREE.Color(HERO_SKIN);
      tint.setRGB(tint.r / have.r, tint.g / have.g, tint.b / have.b);
      const sides = hi ? 16 : 8;
      heroLimb(b, ua, x + sd * 0.004, 0, sd, HERO_ARM.top, HERO_ARM.elbow - 0.04, hi ? 20 : 7, sides, heroUpperArm, tint, armUV);
      heroLimb(b, la, x + sd * 0.006, 0.004, sd, HERO_ARM.elbow + 0.025, HERO_ARM.wrist, hi ? 15 : 6, sides, heroForearm, tint, armUV);
    } else {
    // Shoulder ball and upper arm.
    b.at(x, 1.405, 0).ellipsoid(ua, armR + 0.012, armR + 0.01, armR + 0.008, noSleeve ? skin : sleeveCol, hi ? 8 : 6, 5);
    if (noSleeve) {
      b.at(x, 1.27, 0).prism(ua, 0.28, armR, armR, armR * 0.85, armR * 0.85, skin, hi ? 8 : 6, false);
    } else if (longSleeve) {
      b.at(x, 1.27, 0).prism(ua, 0.28, armR + 0.006, armR + 0.006, armR * 0.88 + 0.006, armR * 0.88 + 0.006, sleeveCol, hi ? 8 : 6, false);
    } else {
      b.at(x, 1.33, 0).prism(ua, 0.16, armR + 0.012, armR + 0.012, armR + 0.008, armR + 0.008, sleeveCol, hi ? 8 : 6, false);
      b.at(x, 1.21, 0).prism(ua, 0.14, armR * 0.92, armR * 0.92, armR * 0.85, armR * 0.85, skin, hi ? 8 : 6, false);
    }
    // Elbow, forearm, cuff.
    const sleeveLow = longSleeve ? sleeveCol : skin;
    b.at(x + sd * 0.004, 1.14, 0).ellipsoid(la, fa + (longSleeve ? 0.005 : 0), fa, fa, sleeveLow, hi ? 8 : 6, 5);
    b.at(x + sd * 0.006, 1.0, 0.004).prism(la, 0.26, fa * 0.82, fa * 0.82, fa + (longSleeve ? 0.005 : 0), fa + (longSleeve ? 0.005 : 0), sleeveLow, hi ? 8 : 6, false);
    if (longSleeve && hi) b.at(x + sd * 0.006, 0.885, 0.004).prism(la, 0.03, fa * 0.86, fa * 0.86, fa * 0.86, fa * 0.86, top === 'suit' ? L.accent : shade(sleeveCol, 0.8), 8, false);
    }
    // Hand: up close a rounded palm with four jointed fingers and a thumb in a relaxed curl;
    // further away a palm block, a fingers block and a thumb.
    const hb = sd > 0 ? HAND_L : HAND_R;
    if (hi) buildHand(b, hb, x + sd * 0.006, 0.008, sd, hero ? shade(skin, 0.84) : skin, Math.sqrt(s) * (fem ? 0.9 : hero ? 1.1 : 1));
    else {
      b.at(x + sd * 0.006, 0.835, 0.008).box(hb.palm, 0.04, 0.075, 0.07, skin, 1.05);
      b.at(x + sd * 0.006, 0.785, 0.012).box(hb.fingers, 0.038, 0.045, 0.064, shade(skin, 0.97), 0.8, 0.85);
      b.at(x - sd * 0.008, 0.83, 0.045, 0.3, 0, 0).box(hb.thumb, 0.018, 0.045, 0.02, skin);
    }
    if (hi && L.acc?.includes('watch') && sd > 0) {
      b.at(x + sd * 0.006, 0.875, 0.004).prism(la, 0.022, fa * 0.92, fa * 0.92, fa * 0.92, fa * 0.92, '#1a1a1a', 8, false);
      b.at(x + sd * 0.006 + 0.02, 0.875, 0.01).box(la, 0.012, 0.022, 0.022, '#c9d3dc');
    }
    // Sleeve badges on police shirts.
    if (hi && L.police) b.at(x + sd * 0.052, 1.33, 0, 0, 0, 0).box(ua, 0.008, 0.06, 0.05, '#e8c547');
  }
  if (!hi) {
    // Coarse version: only the most visible details.
    if (L.jacket) b.at(0, 1.28, 0.105).box(B.chest, 0.11, 0.28, 0.012, tc);
    if (top === 'hivis') b.at(0, 1.25, 0).prism(B.chest, 0.3, waistX * 1.1, 0.118, shoulderX * 0.92, 0.122, L.accent, 7, false);
    return;
  }
  // ---- clothing details (LOD 0)
  const neckRing = (c) => b.at(0, 1.455, 0.0).prism(B.chest, 0.03, 0.07, 0.065, 0.066, 0.062, c, 10, false);
  const placket = (c, y0 = 1.44, y1 = 1.0, buttons = 4) => {
    b.at(0, (y0 + y1) / 2 + 0.06, 0.118).box(B.chest, 0.018, y0 - 1.2, 0.006, c);
    b.at(0, (1.2 + y1) / 2, 0.112).box(B.spine, 0.018, 1.2 - y1, 0.006, c);
    for (let i = 0; i < buttons; i++) {
      const y = y0 - 0.04 - (i * (y0 - y1 - 0.06)) / Math.max(1, buttons - 1);
      b.at(0, y, y > 1.2 ? 0.122 : 0.114).box(y > 1.2 ? B.chest : B.spine, 0.01, 0.01, 0.006, '#e8e2d0');
    }
  };
  const collar = (c, spread = 0.5) => {
    for (const sd of [1, -1]) b.at(sd * 0.045, 1.445, 0.07, -0.3, sd * 0.6, sd * spread).box(B.chest, 0.07, 0.035, 0.012, c);
  };
  switch (top) {
    case 'tee':
      neckRing(shade(tc, 0.82));
      if (L.print) {
        b.at(0, 1.33, 0.12).box(B.chest, 0.075, 0.075, 0.005, L.accent);
        b.at(0, 1.315, 0.123).box(B.chest, 0.075, 0.014, 0.004, '#ffd23f');
        b.at(0, 1.29, 0.123).box(B.chest, 0.075, 0.008, 0.004, '#ffd23f');
      } else if (L.topColor && rr(L, 2)) b.at(0.07, 1.36, 0.116).box(B.chest, 0.04, 0.04, 0.005, L.accent);
      break;
    case 'polo':
      collar(shade(tc, 0.9), 0.35);
      b.at(0, 1.4, 0.115).box(B.chest, 0.03, 0.08, 0.006, shade(tc, 0.85));
      for (let i = 0; i < 2; i++) b.at(0, 1.42 - i * 0.03, 0.12).box(B.chest, 0.009, 0.009, 0.005, '#f4f1e8');
      break;
    case 'shirt':
    case 'flannel':
      collar(top === 'shirt' ? shade(tc, 0.94) : L.accent, 0.45);
      placket(shade(tc, 0.9));
      b.at(0.075, 1.35, 0.114).box(B.chest, 0.06, 0.06, 0.005, shade(tc, 0.9));
      if (top === 'flannel') {
        for (let i = 0; i < 3; i++) b.at(0, 1.2 + i * 0.09, 0).prism(B.chest, 0.018, waistX * 1.06 + i * 0.016, 0.112, waistX * 1.06 + i * 0.016, 0.113, L.accent, 10, false);
      }
      break;
    case 'tank':
      for (const sd of [1, -1]) b.at(sd * 0.1 * s, 1.43, 0.02).box(B.chest, 0.07, 0.04, 0.2, skin);
      b.at(0, 1.405, 0.1, 0.15, 0, 0).box(B.chest, 0.1, 0.07, 0.03, skin, 0.4);
      break;
    case 'hoodie':
      b.at(0, 1.44, -0.105, 0.3, 0, 0).ellipsoid(B.chest, 0.12, 0.08, 0.06, shade(tc, 0.9), 8, 5);
      b.at(0, 1.07, 0.105).box(B.spine, 0.17, 0.1, 0.014, shade(tc, 0.9));
      for (const sd of [1, -1]) b.at(sd * 0.03, 1.36, 0.118).box(B.chest, 0.006, 0.1, 0.006, '#f4f1e8');
      b.at(0, 1.005, 0).prism(B.spine, 0.04, 0.162 * s * heavy, 0.104 * heavy, 0.162 * s * heavy, 0.104 * heavy, shade(tc, 0.85), 10, false);
      break;
    case 'suit':
      // Shirt V, tie, lapels, buttons and a pocket square.
      b.at(0, 1.38, 0.108, 0, 0, Math.PI).box(B.chest, 0.11, 0.15, 0.008, L.accent, 0.05);
      if (L.tie) {
        b.at(0, 1.425, 0.118).box(B.chest, 0.026, 0.022, 0.01, shade(L.tie, 0.8));
        b.at(0, 1.33, 0.118).box(B.chest, 0.034, 0.17, 0.006, L.tie, 0.6);
      }
      for (const sd of [1, -1]) b.at(sd * 0.05, 1.37, 0.112, 0, 0, -sd * 0.35).box(B.chest, 0.035, 0.18, 0.012, shade(L.topColor, 0.78));
      for (let i = 0; i < 2; i++) b.at(0, 1.2 - i * 0.07, 0.112).box(B.spine, 0.012, 0.012, 0.008, '#1a1a1a');
      b.at(0.09, 1.36, 0.112).box(B.chest, 0.03, 0.02, 0.008, L.tie || '#f4f1e8');
      break;
    case 'uniform': {
      collar(shade(tc, 0.85), 0.35);
      placket(shade(tc, 0.88), 1.44, 1.0, 5);
      // Badge, name tag, pocket flaps, radio.
      b.at(0.08, 1.37, 0.118).box(B.chest, 0.04, 0.045, 0.008, '#e8c547');
      b.at(-0.08, 1.35, 0.116).box(B.chest, 0.05, 0.012, 0.006, '#d8dde3');
      for (const sd of [1, -1]) b.at(sd * 0.08, 1.31, 0.116).box(B.chest, 0.06, 0.022, 0.008, shade(tc, 0.85));
      if (L.acc?.includes('radio')) {
        b.at(-0.115, 1.395, 0.1).box(B.chest, 0.03, 0.06, 0.025, '#111111');
        b.at(-0.122, 1.45, 0.1).box(B.chest, 0.006, 0.05, 0.006, '#111111');
      }
      break;
    }
    case 'hivis':
      neckRing(shade(tc, 0.85));
      b.at(0, 1.25, 0).prism(B.chest, 0.3, waistX * 1.1, 0.118, shoulderX * 0.92, 0.122, L.accent, 10, false);
      b.at(0, 1.11, 0).prism(B.spine, 0.16, 0.168 * s * heavy, 0.11 * heavy, waistX * 1.1, 0.118, L.accent, 10, false);
      for (const y of [1.17, 1.32]) b.at(0, y, 0).prism(y > 1.2 ? B.chest : B.spine, 0.025, (y > 1.2 ? waistX * 1.16 : 0.17 * s * heavy) + 0.004, 0.124, (y > 1.2 ? waistX * 1.2 : 0.17 * s * heavy) + 0.004, 0.125, '#e8eef2', 10, false);
      b.at(0, 1.3, 0.13).box(B.chest, 0.012, 0.32, 0.004, shade(L.accent, 0.7));
      break;
    case 'hawaiian': {
      collar(shade(tc, 0.92), 0.6);
      placket(shade(tc, 0.85), 1.38, 1.0, 3);
      const flowers = [
        [0.1, 1.36, 0.11],
        [-0.08, 1.3, 0.112],
        [0.05, 1.16, 0.106],
        [-0.11, 1.12, 0.1],
        [0.12, 1.24, 0.108],
        [-0.04, 1.4, 0.112],
      ];
      flowers.forEach(([x, y, z], i) => b.at(x * s, y, z, 0, 0, i).box(y > 1.2 ? B.chest : B.spine, 0.045, 0.045, 0.006, i % 2 ? L.accent : shade(L.accent, 0.75)));
      for (const [x, y] of [
        [0.08, 1.3],
        [-0.1, 1.22],
        [0.0, 1.38],
      ])
        b.at(x, y, -0.112).box(y > 1.2 ? B.chest : B.spine, 0.05, 0.05, 0.006, L.accent);
      break;
    }
    case 'scrubs':
      b.at(0, 1.4, 0.1, 0, 0, Math.PI).box(B.chest, 0.1, 0.09, 0.012, shade(tc, 0.75), 0.05);
      b.at(0.075, 1.32, 0.115).box(B.chest, 0.06, 0.07, 0.006, shade(tc, 0.9));
      b.at(-0.075, 1.335, 0.116).box(B.chest, 0.008, 0.05, 0.006, '#f4f4f4');
      break;
    case 'cardigan':
      neckRing(L.accent);
      b.at(0, 1.3, 0.108, 0, 0, Math.PI).box(B.chest, 0.09, 0.26, 0.008, L.accent, 0.2);
      for (let i = 0; i < 4; i++) b.at(0.025, 1.36 - i * 0.08, i < 2 ? 0.118 : 0.11).box(i < 2 ? B.chest : B.spine, 0.012, 0.012, 0.006, '#e9e2d0');
      for (const sd of [1, -1]) b.at(sd * 0.09, 1.1, 0.1).box(B.spine, 0.06, 0.06, 0.008, shade(tc, 0.9));
      break;
    case 'bikini':
      for (const sd of [1, -1]) {
        b.at(sd * 0.06 * s, 1.34, 0.118, 0.1, 0, 0).box(B.chest, 0.085, 0.07, 0.012, L.topColor, 0.55);
        b.at(sd * 0.065 * s, 1.42, 0.07, 0, 0, -sd * 0.3).box(B.chest, 0.008, 0.1, 0.008, L.topColor);
      }
      b.at(0, 1.3, 0).prism(B.chest, 0.022, waistX * 1.14, 0.114, waistX * 1.15, 0.116, L.topColor, 10, false);
      break;
    case 'bare':
      if (hero) break; // painted
      // A hint of chest and belly definition.
      for (const sd of [1, -1]) b.at(sd * 0.065 * s, 1.31, 0.108).box(B.chest, 0.09, 0.05, 0.01, shade(skin, 0.95));
      b.at(0, 1.08, 0.103).box(B.spine, 0.012, 0.012, 0.006, shade(skin, 0.7));
      break;
    default:
      break;
  }
  if (L.jacket) {
    // Open jacket: shirt visible down the middle, lapels/collar, zip line and pockets.
    b.at(0, 1.27, 0.106).box(B.chest, 0.11, 0.3, 0.01, tc);
    b.at(0, 1.1, 0.098).box(B.spine, 0.11, 0.2, 0.01, tc);
    if (top === 'tee' && L.print) {
      b.at(0, 1.33, 0.114).box(B.chest, 0.075, 0.075, 0.005, L.accent);
      b.at(0, 1.315, 0.117).box(B.chest, 0.075, 0.014, 0.004, '#ffd23f');
      b.at(0, 1.29, 0.117).box(B.chest, 0.075, 0.008, 0.004, '#ffd23f');
    }
    for (const sd of [1, -1]) {
      b.at(sd * 0.068, 1.3, 0.116, 0, 0, -sd * 0.08).box(B.chest, 0.02, 0.3, 0.012, shade(L.jacket, 0.78));
      if (L.jacketTrim) b.at(sd * 0.058, 1.3, 0.122, 0, 0, -sd * 0.08).box(B.chest, 0.004, 0.3, 0.004, L.jacketTrim);
      b.at(sd * 0.1, 1.1, 0.106).box(B.spine, 0.06, 0.012, 0.008, shade(L.jacket, 0.75));
    }
    b.at(0, 1.455, -0.02).prism(B.chest, 0.045, 0.095, 0.088, 0.085, 0.08, shade(L.jacket, 0.85), 10, false);
    b.at(0, 1.005, 0).prism(B.spine, 0.04, 0.164 * s * heavy, 0.106 * heavy, 0.164 * s * heavy, 0.106 * heavy, L.jacketTrim || shade(L.jacket, 0.8), 10, false);
  }
  // Accessories on the body.
  const acc = L.acc || [];
  if (acc.includes('chain')) b.at(0, 1.44, 0.0, 0.25, 0, 0).prism(B.chest, 0.012, 0.085, 0.085, 0.085, 0.085, '#f2c94c', 10, false);
  if (acc.includes('backpack')) {
    const c = shade(L.accent === '#ffffff' ? '#2b2d42' : L.accent, 0.8);
    b.at(0, 1.25, -0.17).box(B.chest, 0.26, 0.32, 0.12, c, 0.92);
    b.at(0, 1.19, -0.235).box(B.chest, 0.18, 0.12, 0.03, shade(c, 0.85));
    for (const sd of [1, -1]) b.at(sd * 0.1 * s, 1.31, 0.104).box(B.chest, 0.03, 0.22, 0.012, shade(c, 0.7));
  }
  if (acc.includes('camera')) {
    b.at(0, 1.25, 0.14).box(B.chest, 0.1, 0.06, 0.05, '#1c1c1c');
    b.at(0, 1.25, 0.175).prism(B.chest, 0.04, 0.022, 0.022, 0.022, 0.022, '#2b2b2b', 8, true);
    for (const sd of [1, -1]) b.at(sd * 0.06, 1.37, 0.112, 0, 0, sd * 0.35).box(B.chest, 0.008, 0.2, 0.008, '#1c1c1c');
  }
  if (acc.includes('bag')) {
    const c = L.fem ? mix(L.topColor, '#5a3a22', 0.6) : '#3b2a1e';
    b.at(-0.21 * s, 1.0, 0.02).box(B.hips, 0.06, 0.2, 0.24, c, 0.85);
    b.at(0, 1.24, 0.11, 0, 0, -0.75).box(B.chest, 0.012, 0.5, 0.008, shade(c, 0.8));
  }
  if (acc.includes('headphones')) {
    const H = HEAD;
    b.at(0, H.y + H.ry + 0.012, H.z).box(B.head, 0.25, 0.02, 0.035, '#111111');
    for (const sd of [1, -1]) b.at(sd * (H.rx + 0.012), H.y, H.z - 0.01).box(B.head, 0.03, 0.06, 0.055, sd > 0 ? L.accent : '#111111');
  }
}

/** Hips, legs and shoes. */
function buildLegs(b, L) {
  const hi = b.lod === 0;
  const s = L.build || 1;
  const fem = L.fem;
  const heavy = 1; // weight is applied afterwards (shapeBody)
  const skin = L.skin;
  const bc = L.bottomColor;
  const bot = L.bottom;
  const sides = hi ? 8 : 6;
  const hipX = (fem ? 0.165 : 0.158) * s * heavy;
  // Pelvis.
  b.at(0, 0.925, 0).prism(B.hips, 0.15, hipX * 0.92, 0.1, hipX, 0.104 * heavy, bc, sides + 2, true);
  const thighTop = (fem ? 0.094 : 0.092) * heavy;
  const shortLeg = bot === 'shorts' || bot === 'trunks' || bot === 'skirt';
  for (const sd of [1, -1]) {
    const ul = sd > 0 ? B.upperLegL : B.upperLegR;
    const ll = sd > 0 ? B.lowerLegL : B.lowerLegR;
    const x = 0.095 * sd; // default hip joint (see fitSkeleton)
    // Thigh: clothed down to the knee, or shorts with bare skin below.
    if (bot === 'trunks') {
      b.at(x, 0.835, 0).prism(ul, 0.13, thighTop * 0.95, thighTop * 0.95, thighTop + 0.01, thighTop + 0.01, bc, sides, false);
      b.at(x, 0.66, 0).prism(ul, 0.24, 0.063, 0.065, thighTop * 0.95, thighTop * 0.95, skin, sides, false);
    } else if (bot === 'shorts') {
      b.at(x, 0.79, 0).prism(ul, 0.24, thighTop + 0.004, thighTop + 0.004, thighTop + 0.012, thighTop + 0.012, bc, sides, false);
      b.at(x, 0.6, 0).prism(ul, 0.16, 0.063, 0.065, thighTop * 0.9, thighTop * 0.9, skin, sides, false);
      if (hi) b.at(x, 0.675, 0).prism(ul, 0.018, thighTop + 0.006, thighTop + 0.006, thighTop + 0.006, thighTop + 0.006, shade(bc, 0.82), sides, false);
    } else if (bot === 'skirt') {
      b.at(x, 0.72, 0).prism(ul, 0.42, 0.063, 0.065, thighTop * 0.95, thighTop * 0.95, skin, sides, false);
    } else {
      // Faded denim is lighter on the thighs.
      b.at(x, 0.715, 0).prism(ul, 0.43, 0.07, 0.072, thighTop + 0.006, thighTop + 0.006, bc, sides, false, L.hero ? shade(bc, 1.22) : null);
    }
    // Knee and shin.
    const shinCol = shortLeg ? skin : bc;
    const kn = shortLeg ? 0.064 : 0.071;
    b.at(x, 0.5, 0.004).ellipsoid(ll, kn, 0.05, kn + 0.002, shinCol, sides, 5);
    b.at(x, 0.3, -0.004).prism(ll, 0.4, shortLeg ? 0.046 : 0.054, shortLeg ? 0.048 : 0.056, kn - 0.002, kn + 0.002, shinCol, sides, false);
    if (hi && bot === 'jeans') b.at(x, 0.115, -0.004).prism(ll, 0.03, 0.059, 0.061, 0.059, 0.061, shade(bc, 0.82), sides, false);
    if (hi && bot === 'pants' && L.police) b.at(x + sd * 0.06, 0.45, 0).box(ll, 0.006, 0.6, 0.012, '#c9a227');
    buildShoe(b, L, sd > 0 ? B.footL : B.footR, x, sd);
  }
  if (bot === 'skirt') {
    b.at(0, 0.74, 0.004).prism(B.hips, 0.4, (fem ? 0.22 : 0.2) * s, 0.17, hipX * 1.02, 0.11, bc, hi ? 12 : 8, false);
    if (hi) b.at(0, 0.548, 0.004).prism(B.hips, 0.02, 0.222 * s, 0.172, 0.222 * s, 0.172, shade(bc, 0.82), 12, false);
  }
  if (!hi) return;
  // Belt and buckle, pockets.
  if (L.hero && bot === 'jeans') {
    // Waistband showing above a wide leather belt with a square steel buckle and belt loops.
    const zr = 0.108 * heavy;
    b.at(0, 1.012, 0).prism(B.hips, 0.024, hipX - 0.002, zr - 0.004, hipX - 0.004, zr - 0.006, shade(bc, 1.1), 16, false);
    b.at(0, 0.99, 0).prism(B.hips, 0.044, hipX + 0.006, zr + 0.002, hipX + 0.006, zr + 0.002, L.belt, 16, false);
    const bz = zr + 0.007;
    const metal = L.buckle;
    for (const yy of [0.971, 1.009]) b.at(0, yy, bz).box(B.hips, 0.058, 0.007, 0.007, metal);
    for (const sd of [1, -1]) b.at(sd * 0.026, 0.99, bz).box(B.hips, 0.007, 0.045, 0.007, metal);
    b.at(-0.004, 0.99, bz + 0.002).box(B.hips, 0.03, 0.004, 0.004, shade(metal, 0.8));
    b.at(0.05, 0.99, bz - 0.001).box(B.hips, 0.014, 0.05, 0.006, shade(L.belt, 0.8));
    for (const x of [0.075, -0.075, 0.14, -0.14]) {
      const z = (zr + 0.009) * Math.sqrt(Math.max(0, 1 - (x / (hipX + 0.012)) ** 2));
      for (const zz of [z, -z]) b.at(x, 0.992, zz, 0, Math.atan2(x, zz) * 0.6, 0).box(B.hips, 0.012, 0.052, 0.006, bc);
    }
    // Fly seam and front pocket openings.
    b.at(0.012, 0.92, 0.104 * heavy + 0.002).box(B.hips, 0.005, 0.1, 0.004, shade(bc, 0.7));
    for (const sd of [1, -1]) b.at(sd * 0.11, 0.93, 0.085, 0, sd * 0.6, sd * 0.5).box(B.hips, 0.006, 0.08, 0.004, shade(bc, 0.7));
    for (const sd of [1, -1]) b.at(sd * 0.08, 0.91, -0.104 * heavy).box(B.hips, 0.07, 0.07, 0.006, shade(bc, 0.85));
  } else if (bot === 'jeans' || bot === 'pants' || bot === 'chinos') {
    const belt = L.police ? '#0d0d0d' : bot === 'jeans' ? '#3b2416' : '#1a1a1a';
    b.at(0, 0.99, 0).prism(B.hips, 0.035, hipX + 0.004, 0.108 * heavy, hipX + 0.004, 0.108 * heavy, belt, 12, false);
    b.at(0, 0.99, 0.106 * heavy + 0.004).box(B.hips, 0.04, 0.03, 0.008, L.police ? '#c9d3dc' : '#c9a227');
    if (bot === 'jeans') for (const sd of [1, -1]) b.at(sd * 0.08, 0.91, -0.104 * heavy).box(B.hips, 0.07, 0.07, 0.006, shade(bc, 0.85));
  }
  if (L.police) {
    // Duty belt: holster, cuffs, baton.
    b.at(0, 0.99, 0).prism(B.hips, 0.05, hipX + 0.012, 0.118 * heavy, hipX + 0.012, 0.118 * heavy, '#111111', 12, false);
    b.at(-hipX - 0.02, 0.93, 0.02).box(B.hips, 0.05, 0.14, 0.07, '#141414');
    b.at(-hipX - 0.02, 0.98, 0.04).box(B.hips, 0.04, 0.05, 0.05, '#2a2a2a');
    b.at(hipX + 0.01, 0.97, -0.05).box(B.hips, 0.04, 0.05, 0.05, '#1c1c1c');
    b.at(hipX + 0.02, 0.86, 0.05, 0, 0, 0.12).prism(B.hips, 0.42, 0.014, 0.014, 0.014, 0.014, '#0f0f0f', 6, true);
  }
  if (bot === 'trunks' && !fem) b.at(0, 0.89, 0.0).prism(B.hips, 0.03, hipX + 0.006, 0.106, hipX + 0.006, 0.106, L.accent || '#ffffff', 12, false);
  if (bot === 'scrubs') b.at(0, 0.99, 0.104).box(B.hips, 0.008, 0.04, 0.006, '#f4f4f4');
}

function buildShoe(b, L, ll, x, sd) {
  const hi = b.lod === 0;
  const c = L.shoeColor || '#f4f4f4';
  const type = L.shoes;
  if (type === 'sandals') {
    b.at(x, 0.012, 0.045).box(ll, 0.1, 0.024, 0.26, c);
    b.at(x, 0.05, 0.03).box(ll, 0.085, 0.06, 0.2, L.skin, 0.85);
    if (hi) b.at(x, 0.06, 0.07).box(ll, 0.09, 0.012, 0.03, shade(c, 0.7));
    return;
  }
  if (type === 'boots') {
    b.at(x, 0.015, 0.045).box(ll, 0.112, 0.03, 0.27, '#1a1a1a');
    b.at(x, 0.09, 0.03).box(ll, 0.1, 0.13, 0.22, c, 0.85, 0.8);
    if (hi) b.at(x, 0.16, -0.004).prism(ll, 0.04, 0.056, 0.058, 0.056, 0.058, shade(c, 0.8), 8, false);
    return;
  }
  if (type === 'heels') {
    b.at(x, 0.035, 0.06).box(ll, 0.08, 0.04, 0.17, c, 0.8);
    b.at(x, 0.03, -0.055).box(ll, 0.03, 0.06, 0.03, c);
    return;
  }
  if (type === 'dress') {
    b.at(x, 0.012, 0.045).box(ll, 0.1, 0.024, 0.26, '#0a0a0a');
    b.at(x, 0.05, 0.04).box(ll, 0.094, 0.06, 0.24, c, 0.8, 0.85);
    return;
  }
  // Sneakers: white sole, coloured upper, toe cap, laces and a side stripe.
  b.at(x, 0.016, 0.045).box(ll, 0.11, 0.032, 0.27, '#f2f2f2');
  b.at(x, 0.06, 0.035).box(ll, 0.1, 0.07, 0.235, c, 0.82, 0.85);
  if (hi) {
    b.at(x, 0.05, 0.15).box(ll, 0.094, 0.04, 0.05, shade(c, 0.9));
    b.at(x, 0.093, 0.065).box(ll, 0.04, 0.01, 0.1, '#ffffff');
    const accent = L.shoeAccent || (c === '#f4f4f4' ? '#1d3557' : '#ffffff');
    for (const s2 of [1, -1]) b.at(x + s2 * 0.051, 0.055, 0.03, 0, 0, 0).box(ll, 0.004, 0.022, 0.11, accent);
  }
}

// Deterministic pseudo-random choice from the look (stable per look).
function rr(L, n) {
  let h = 0;
  const s = `${L.topColor}${L.skin}${L.hair}`;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % n === 0;
}

/**
 * Weight and frame: widens or slims the built body around each bone (belly, hips, arms, legs,
 * neck). Clothing details move with the surface they sit on.
 */
function shapeBody(b, L) {
  const fat = fatOf(L);
  const thin = thinOf(L);
  const s = L.build || 1;
  const mus = L.muscle || 0;
  if (fat === 0 && thin === 0 && mus === 0 && Math.abs(s - 1) < 0.02) return;
  const P = b.pos;
  const armK = 1 + fat * 0.26 - thin * 0.24 + (s - 1) * 0.55;
  const legK = 1 + fat * 0.17 - thin * 0.2 + (s - 1) * 0.35 + mus * 0.06;
  const neckK = 1 + fat * 0.3 - thin * 0.12 + (s - 1) * 0.4 + mus * 0.22;
  for (let i = 0; i < b.si.length; i++) {
    const bone = b.si[i];
    const k = i * 3;
    let x = P[k];
    let y = P[k + 1];
    let z = P[k + 2];
    if (bone === B.hips || bone === B.spine || bone === B.chest) {
      const belly = Math.exp(-(((y - 1.07) / 0.13) ** 2));
      // Hips and seat widen with the thighs (skirts and shorts sit over them).
      const seat = Math.exp(-(((y - 0.8) / 0.18) ** 2));
      x *= 1 + fat * (0.06 + 0.13 * belly + 0.34 * seat) - thin * (0.03 + 0.09 * belly + 0.06 * seat);
      if (z > 0) {
        z *= 1 + fat * (0.08 + 0.42 * belly + 0.12 * seat) - thin * (0.04 + 0.14 * belly);
        y -= fat * 0.016 * belly * Math.min(1, z / 0.15);
      } else z *= 1 + fat * (0.05 + 0.14 * belly + 0.12 * seat) - thin * 0.05;
    } else if (bone >= B.upperArmL && bone <= B.lowerArmR) {
      const ax = bone <= B.lowerArmL ? 0.24 : -0.24;
      x = ax + (x - ax) * armK;
      z *= armK;
    } else if (bone >= B.upperLegL && bone <= B.lowerLegR) {
      const ax = bone <= B.lowerLegL ? 0.095 : -0.095;
      // Full effect on the thighs, less on the shins, none on the shoes.
      const kk = 1 + (legK - 1) * Math.min(1, Math.max(0, (y - 0.1) / 0.3)) * (bone === B.upperLegL || bone === B.upperLegR ? 1 : 0.75);
      x = ax + (x - ax) * kk;
      z *= kk;
    } else if (bone === B.neck) {
      x *= neckK;
      z *= neckK;
    }
    P[k] = x;
    P[k + 1] = y;
    P[k + 2] = z;
  }
}

/**
 * Moves the shoulder and hip joints to fit the look's frame and weight. The skeleton is bound in
 * the default pose, so a moved joint carries its limb with it; the animator reads the same rest
 * vectors (updated in place).
 */
function fitSkeleton(mesh, look) {
  const bones = mesh.skeleton?.bones;
  const rest = mesh.userData.rest;
  if (!bones || !rest) return;
  const s = look.build || 1;
  const fat = fatOf(look);
  const thin = thinOf(look);
  // The hero's arms are sculpted to their own size: they need less of the outward shift.
  const arm = 0.235 * (s - 1) + fat * 0.016 - thin * 0.006 + (look.muscle || 0) * 0.012 - (look.hero ? 0.016 : 0);
  const leg = 0.095 * (s - 1) + fat * 0.014 - thin * 0.004;
  const fit = (i, dx) => {
    const j = JOINT[i];
    const pj = JOINT[PARENT[i]];
    rest[i].set(j[0] - pj[0] + Math.sign(j[0]) * dx, j[1] - pj[1], j[2] - pj[2]);
    bones[i].position.copy(rest[i]);
  };
  fit(B.upperArmL, arm);
  fit(B.upperArmR, arm);
  fit(B.upperLegL, leg);
  fit(B.upperLegR, leg);
}

// ------------------------------------------------------------------ skin weights
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Heights where each spine bone has full weight; between two, the weight is shared linearly. */
const SPINE_CHAIN = [
  [0.965, B.hips],
  [1.03, B.spine],
  [1.095, B.spine2],
  [1.16, B.spine3],
  [1.235, B.chest],
];
/**
 * Joints along the limbs and the neck (vertical in the bind pose): [parent, child, joint y, half
 * band, direction of the child bone (-1 below the joint, +1 above)].
 */
const LIMB_JOINTS = [
  [B.upperArmL, B.lowerArmL, 1.14, 0.05, -1],
  [B.upperArmR, B.lowerArmR, 1.14, 0.05, -1],
  [B.lowerArmL, B.handL, 0.878, 0.022, -1],
  [B.lowerArmR, B.handR, 0.878, 0.022, -1],
  [B.handL, B.fingersL, 0.808, 0.01, -1],
  [B.handR, B.fingersR, 0.808, 0.01, -1],
  [B.handL, B.indexL, 0.804, 0.01, -1],
  [B.handR, B.indexR, 0.804, 0.01, -1],
  [B.indexL, B.index2L, 0.769, 0.007, -1],
  [B.indexR, B.index2R, 0.769, 0.007, -1],
  [B.fingersL, B.fingers2L, 0.771, 0.007, -1],
  [B.fingersR, B.fingers2R, 0.771, 0.007, -1],
  [B.upperLegL, B.lowerLegL, 0.5, 0.05, -1],
  [B.upperLegR, B.lowerLegR, 0.5, 0.05, -1],
  [B.lowerLegL, B.footL, 0.1, 0.04, -1],
  [B.lowerLegR, B.footR, 0.1, 0.04, -1],
  [B.chest, B.neck, 1.47, 0.03, 1],
];
const CHILD_OF = new Map();
const PARENT_OF = new Map();
for (const j of LIMB_JOINTS) {
  (CHILD_OF.get(j[0]) || CHILD_OF.set(j[0], []).get(j[0])).push(j);
  PARENT_OF.set(j[1], j);
}
const SPINE_SET = new Set([B.hips, B.spine, B.chest]);

/**
 * Turns the builder's one-bone-per-vertex assignment into smooth skinning: every vertex near a
 * joint gets two bones with weights that fade across the joint. The spine is weighted by height
 * over its five bones, the shoulders share the chest with the collarbones, the top of the thigh
 * shares the pelvis, and the front of a shoe follows the toes.
 */
function skinWeights(pos, bone, si, sw) {
  const n = bone.length;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    let b0 = bone[i];
    let b1 = b0;
    let w1 = 0; // weight of b1 (b0 gets the rest)
    if (SPINE_SET.has(b0)) {
      const C = SPINE_CHAIN;
      if (y <= C[0][0]) b0 = b1 = C[0][1];
      else if (y >= C[C.length - 1][0]) b0 = b1 = C[C.length - 1][1];
      else
        for (let k = 0; k < C.length - 1; k++)
          if (y < C[k + 1][0]) {
            b0 = C[k][1];
            b1 = C[k + 1][1];
            w1 = (y - C[k][0]) / (C[k + 1][0] - C[k][0]);
            break;
          }
      // Tops of the shoulders ride on the collarbones.
      if (b0 === B.chest && b1 === B.chest) {
        const ax = Math.abs(x);
        const wc = 0.9 * clamp01((ax - 0.1) / 0.09) * clamp01((y - 1.3) / 0.1);
        if (wc > 0) {
          b1 = x > 0 ? B.clavL : B.clavR;
          w1 = wc;
        }
      }
    } else if (b0 === B.upperArmL || b0 === B.upperArmR) {
      // Deltoid cap: half on the collarbone at the very top.
      const wc = 0.5 * clamp01((y - 1.36) / 0.08);
      if (wc > 0) {
        b1 = b0 === B.upperArmL ? B.clavL : B.clavR;
        w1 = wc;
      }
    } else if (b0 === B.upperLegL || b0 === B.upperLegR) {
      // Top of the thigh shares the pelvis around the hip joint.
      const wh = clamp01(0.5 + (y - 0.93) / 0.12);
      if (wh > 0) {
        b1 = B.hips;
        w1 = wh;
      }
    } else if (b0 === B.footL || b0 === B.footR) {
      // Shoe: the front part bends with the toes.
      const wt = clamp01((z - 0.075) / 0.06);
      if (wt > 0) {
        b1 = b0 === B.footL ? B.toeL : B.toeR;
        w1 = wt;
      }
    }
    if (w1 === 0) {
      // Limb joints: the bone above and the bone below share the vertices across the joint.
      const down = CHILD_OF.get(b0);
      if (down)
        for (const [, c, jy, band, dir] of down) {
          if (dir * (y - jy) > -band) {
            const wc = clamp01(0.5 + (dir * (y - jy)) / (2 * band));
            if (wc >= 1) b0 = c;
            else {
              b1 = c;
              w1 = wc;
            }
            break;
          }
        }
      const up = w1 === 0 ? PARENT_OF.get(b0) : null;
      if (up) {
        const [p, , jy, band, dir] = up;
        if (dir * (y - jy) < band) {
          const wp = clamp01(0.5 - (dir * (y - jy)) / (2 * band));
          if (wp >= 1) b0 = p;
          else {
            b1 = p;
            w1 = wp;
          }
        }
      }
    }
    si[i * 4] = b0;
    si[i * 4 + 1] = b1;
    sw[i * 4] = 1 - w1;
    sw[i * 4 + 1] = w1;
  }
}

/**
 * What each vertex is made of, for the light on it: 255 skin, 128 hair, 0 cloth. Skin is told by its
 * colour (the look's skin tone, lighter or darker) and by the painted face.
 */
export function stuffOf(b, skin) {
  const out = new Uint8Array(b.mt.length);
  _c.set(skin);
  const l0 = Math.hypot(_c.r, _c.g, _c.b) || 1;
  const s = [_c.r / l0, _c.g / l0, _c.b / l0];
  for (let i = 0; i < out.length; i++) {
    if (b.mt[i] > 0) {
      out[i] = 128;
      continue;
    }
    if (b.uv[i * 2 + 1] > FACE_V0) {
      out[i] = 255;
      continue;
    }
    const r = b.col[i * 3];
    const g = b.col[i * 3 + 1];
    const u = b.col[i * 3 + 2];
    const l = Math.hypot(r, g, u);
    const same = l > 1e-4 ? (r * s[0] + g * s[1] + u * s[2]) / l : 0;
    if (same > 0.9985 && l > l0 * 0.55 && l < l0 * 1.4) out[i] = 255;
  }
  return out;
}

const GEO_CACHE = new Map();

/** The three levels of detail of somebody of the town (People.js). Cached: people come and go. */
const REAL_CACHE = new Map();
function realGeometry(look, lod) {
  const key = JSON.stringify(look);
  let g = REAL_CACHE.get(key);
  if (!g) {
    if (REAL_CACHE.size > 40) {
      const [first, old] = REAL_CACHE.entries().next().value;
      REAL_CACHE.delete(first);
      for (const o of old) o.dispose();
    }
    REAL_CACHE.set(key, (g = composePerson(look)));
  }
  return g[Math.min(lod, 2)];
}

/** Geometry for a look at a level of detail (0 = near, 1 = further off, 2 = far). Cached. */
export function buildCharacterGeometry(look, lod = 0) {
  const ready = CAST_GEO.get(look);
  if (ready && ready[Math.min(lod, ready.length - 1)]) return ready[Math.min(lod, ready.length - 1)];
  if (!look.hero && peopleReady()) return realGeometry(look, lod);
  lod = Math.min(lod, 1);
  const key = `${lod}|${JSON.stringify(look)}`;
  const hit = GEO_CACHE.get(key);
  if (hit) return hit;
  const b = new Builder(lod);
  setHead(look);
  buildLegs(b, look);
  buildTorso(b, look);
  buildHead(b, look);
  shapeBody(b, look);
  const n = b.si.length;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  skinWeights(b.pos, b.si, si, sw);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  if (look.hero) g.setAttribute('matte', new THREE.Float32BufferAttribute(b.mt, 1));
  else g.setAttribute('stuff', new THREE.BufferAttribute(stuffOf(b, look.skin), 1, true));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -0.2, -1), new THREE.Vector3(1, 2.2, 1));
  // Bounded cache: pedestrians come and go with new looks.
  if (GEO_CACHE.size > 160) {
    const first = GEO_CACHE.keys().next().value;
    GEO_CACHE.get(first).dispose();
    GEO_CACHE.delete(first);
  }
  GEO_CACHE.set(key, g);
  return g;
}

/**
 * Light on people: skin shines softly and lets a little red through where the light grazes it; cloth
 * has a weave (close up) and a soft fuzz along its edges; hair has a dull gleam.
 */
const STUFF_LIGHT = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
{
  float skin = smoothstep(0.7, 0.95, vStuff.w);
  float hair = smoothstep(0.2, 0.45, vStuff.w) * (1.0 - skin);
  float cloth = 1.0 - skin - hair;
  vec3 V = normalize(vViewPosition);
  vec3 L = directionalLights[0].direction;
  float nl = dot(normal, L);
  float edge = 1.0 - saturate(dot(normal, V));
  // How much of the direct light arrives here (shadows included).
  vec3 lit = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.02));
  float ndh = saturate(dot(normal, normalize(L + V)));
  reflectedLight.directDiffuse += lit * (pow(ndh, 26.0) * 0.2 * skin + pow(ndh, 9.0) * 0.05 * hair);
  reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.075, 0.014, 0.006) * skin * smoothstep(-0.4, 0.0, nl) * smoothstep(0.4, 0.0, nl);
  float grain = fwidth(vStuff.y) + fwidth(vStuff.x);
  float weave = sin(vStuff.y * 900.0 + vStuff.x * 420.0) * sin(vStuff.x * 900.0 - vStuff.z * 700.0) * smoothstep(0.0032, 0.001, grain);
  float k = 1.0 + cloth * (0.1 * weave + 0.45 * edge * edge * edge);
  reflectedLight.directDiffuse *= k;
  reflectedLight.indirectDiffuse *= k;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.05, 0.03, 0.02) * skin * edge;
}
#endif`;

let SHARED_MAT = null;
export function characterMaterial() {
  if (!SHARED_MAT) {
    SHARED_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, map: faceAtlas() });
    // A soft fill light of the character's own colours, so faces in shade (and dark skin) still read.
    SHARED_MAT.onBeforeCompile = (sh) => {
      // Faces (atlas cells above the white row) get a little more, so they read in shade too.
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float stuff;\nvarying vec4 vStuff;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvStuff = vec4(position, stuff);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vStuff;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${STUFF_LIGHT}`);
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * ${SHARED_MAT.map ? `(vMapUv.y > ${FACE_V0.toFixed(4)} ? 0.26 : 0.13)` : '0.13'};`,
      );
    };
  }
  return SHARED_MAT;
}

let HERO_MAT = null;
/** Uniforms of the main character's material: rim light (backlight from lamps and neon). */
export { HERO_RIM };
/**
 * The main character's own material: physically based, so skin and hair pick up highlights and
 * a sheen (wet in the rain), plus a rim light like a cinematic backlight.
 */
export function heroMaterial() {
  if (!HERO_MAT) {
    HERO_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, map: faceAtlas(), roughness: 0.58, metalness: 0, envMapIntensity: 0.55 });
    HERO_MAT.onBeforeCompile = (sh) => {
      sh.uniforms.uRimColor = HERO_RIM.color;
      sh.uniforms.uRim = HERO_RIM.strength;
      // Hair and beard (the matte attribute): rough, with only a little of the rim light.
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float matte;\nvarying float vMatte;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvMatte = matte;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor;\nuniform float uRim;\nvarying float vMatte;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mix(roughnessFactor, 0.9, vMatte);')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
\tfloat rimF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
\ttotalEmissiveRadiance += diffuseColor.rgb * 0.1 + uRimColor * rimF * uRim * (1.0 - 0.7 * vMatte);`,
        );
    };
    HERO_MAT.customProgramCacheKey = () => 'nc-hero';
  }
  return HERO_MAT;
}

/** Applies a look (geometry at the given LOD and body height) to an existing character mesh. */
// Geometry of the prepared cast (people who are met again and again): never thrown away.
const CAST_GEO = new WeakMap();

/** Builds a look's geometry ahead of time, in both levels of detail. */
export function prepareLook(look) {
  if (CAST_GEO.has(look)) return;
  if (!look.hero && peopleReady()) return void CAST_GEO.set(look, composePerson(look));
  const g = [];
  for (const lod of [0, 1]) {
    g.push(buildCharacterGeometry(look, lod));
    GEO_CACHE.delete(`${lod}|${JSON.stringify(look)}`);
  }
  CAST_GEO.set(look, g);
}

/** On the "low" setting people get simpler sooner. */
let low = false;
export const setPeopleLow = (on) => (low = on);

/** Level of detail for a distance (metres); `now` is kept near a border. */
export function lodAt(d, now = 2) {
  const a = low ? PEOPLE.lowNear : PEOPLE.near;
  const b = low ? PEOPLE.lowMid : PEOPLE.mid;
  if (d < (now === 0 ? a * 1.12 : a)) return 0;
  return d < (now <= 1 ? b * 1.12 : b) ? 1 : 2;
}

export function applyLook(mesh, look, lod = 0) {
  mesh.geometry = buildCharacterGeometry(look, lod);
  mesh.scale.setScalar(look.height || 1);
  mesh.userData.lod = lod;
  const { real } = mesh.geometry.userData;
  if (!real) fitSkeleton(mesh, look);
  else if (mesh.userData.real !== real) setSkeleton(mesh, real);
}

/**
 * Creates a SkinnedMesh with its own skeleton (bones in rest pose). The hero uses his
 * high-detail model once its asset has loaded (HeroModel.js).
 */
export function createCharacterMesh(look, lod = 0) {
  if (look.hero && heroAssetReady()) return createHeroMesh(look, lod);
  const geo = buildCharacterGeometry(look, lod);
  const bones = BONES.map((name) => {
    const b = new THREE.Bone();
    b.name = name;
    return b;
  });
  bones.forEach((b, i) => {
    const p = PARENT[i];
    const j = JOINT[i];
    if (p >= 0) {
      const pj = JOINT[p];
      b.position.set(j[0] - pj[0], j[1] - pj[1], j[2] - pj[2]);
      bones[p].add(b);
    } else {
      b.position.set(j[0], j[1], j[2]);
    }
  });
  const mesh = new THREE.SkinnedMesh(geo, look.hero ? heroMaterial() : geo.userData.real ? peopleMaterial() : characterMaterial());
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = true;
  mesh.scale.setScalar(look.height || 1);
  mesh.userData.rest = bones.map((b) => b.position.clone());
  mesh.userData.lod = lod;
  if (geo.userData.real) setSkeleton(mesh, geo.userData.real);
  else fitSkeleton(mesh, look);
  return mesh;
}
