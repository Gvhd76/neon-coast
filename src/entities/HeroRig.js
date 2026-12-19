// The game's character skeleton (shared by the procedural characters and the hero model).
// Kept in its own module so the hero model and its clothes can use it without import cycles.

export const BONES = [
  'root',
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'upperArmL',
  'lowerArmL',
  'upperArmR',
  'lowerArmR',
  'upperLegL',
  'lowerLegL',
  'upperLegR',
  'lowerLegR',
  'spine2',
  'spine3',
  'clavL',
  'clavR',
  'handL',
  'handR',
  'fingersL',
  'fingersR',
  'thumbL',
  'thumbR',
  'footL',
  'footR',
  'toeL',
  'toeR',
];
export const PARENT = [-1, 0, 1, 15, 3, 4, 16, 6, 17, 8, 1, 10, 1, 12, 2, 14, 3, 3, 7, 9, 18, 19, 18, 19, 11, 13, 24, 25];
export const NB = BONES.length;
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
