// ظاهر شخصیت‌های ثابت داستان. اسم‌ها در src/config/names.js است.
// How the people of the story look: who = kind of clothes (CharacterModel.js), seed = which one of
// that kind, the rest is laid over it (modelled when their mission starts). Their names are in config/names.js.

export const CAST = {
  rahim: { who: 'worker', seed: 5, fem: false, age: 2, hair: '#8d8b86', hairStyle: 'short', facial: 'mustache', topColor: '#2f4a6b' },
  minoo: { who: 'casual', seed: 12, fem: true, age: 1, hair: '#2a1c14', hairStyle: 'bun', topColor: '#b33a3a' },
  morteza: { who: 'casual', seed: 21, fem: false, age: 2, hair: '#6f6a63', hairStyle: 'side', facial: 'beard', topColor: '#6b5b3e' },
  sohrab: { who: 'business', seed: 51, fem: false, age: 0, skin: '#e0a982', hat: null, glasses: null, hair: '#141210', hairStyle: 'side', facial: 'stubble' },
  nasrin: { who: 'business', seed: 52, fem: true, age: 1, skin: '#efc3a1', hair: '#2a1c14', hairStyle: 'bun', topColor: '#2f6f73' },
  siamak: { who: 'street', seed: 53, fem: false, age: 0, skin: '#e0a982', hat: null, hair: '#141210', hairStyle: 'side', facial: 'stubble', topColor: '#24303f' },
  rad: { who: 'business', seed: 54, fem: false, age: 2, skin: '#c98d64', hat: null, hair: '#5a5650', hairStyle: 'short', facial: 'mustache' },
  kaveh: { who: 'skater', seed: 55, fem: false, age: 0, skin: '#e0a982', hat: null, hair: '#2a1d15', hairStyle: 'curly', facial: null, topColor: '#d9782d' },
  akbar: { who: 'worker', seed: 56, fem: false, age: 2, skin: '#c98d64', hair: '#8d8b86', hairStyle: 'short', facial: 'beard', topColor: '#4c5a66' },
  // آدم‌های شاپور و خودش
  cyrus: { who: 'business', seed: 57, fem: false, age: 1, skin: '#e0a982', hat: 'fedora', hatColor: '#3a3128', hair: '#2a1d15', hairStyle: 'short', facial: 'mustache' },
  kami: { who: 'street', seed: 58, fem: false, age: 1, height: 1.06, skin: '#c98d64', hat: null, glasses: null, hair: '#141210', hairStyle: 'buzz', facial: 'beard', topColor: '#7d2222' },
  shapour: { who: 'business', seed: 59, fem: false, age: 2, height: 1.03, skin: '#c98d64', hat: null, glasses: 'round', hair: '#8d8b86', hairStyle: 'side', facial: 'goatee' },
  // بازپرس
  kiani: { who: 'business', seed: 60, fem: true, age: 1, skin: '#e0a982', hat: 'bandana', hatColor: '#20242e', hair: '#141210', hairStyle: 'bun', topColor: '#2a2f3d' },
  // مسافرها و مشتری‌ها
  karimi: { who: 'casual', seed: 31, fem: true, age: 1, height: 0.9, skin: '#efc3a1', hat: 'bandana', hatColor: '#3d5a80', hair: '#2a1d15', hairStyle: 'bun', top: 'cardigan', topColor: '#7a8fa6', sleeves: 'long', jacket: null },
  nima: { who: 'skater', seed: 32, fem: false, age: 0, skin: '#e0a982', hat: null, hair: '#141210', hairStyle: 'curly', facial: null },
  sabouri: { who: 'elderly', seed: 33, fem: false, age: 2, height: 0.95, skin: '#e0a982', hat: 'beanie', hatColor: '#3a3a3a', hair: '#d8d8d2', hairStyle: 'short', facial: 'beard', topColor: '#5c5a50' },
  hotelier: { who: 'business', seed: 34, fem: false, age: 1, skin: '#efc3a1', hair: '#141210', hairStyle: 'side', facial: 'mustache' },
  sharifi: { who: 'casual', seed: 35, fem: true, age: 1, skin: '#efc3a1', hat: 'bandana', hatColor: '#7d3c5a', hair: '#3f2a1c', hairStyle: 'bun', top: 'cardigan', topColor: '#b98aa0', sleeves: 'long', jacket: null },
  davoud: { who: 'street', seed: 36, fem: false, age: 0, skin: '#c98d64', hat: null, glasses: null, hair: '#141210', hairStyle: 'short', facial: 'stubble', acc: [] },
  mahin: { who: 'elderly', seed: 37, fem: true, age: 2, skin: '#efc3a1', hat: 'bandana', hatColor: '#2f2f3a', hair: '#8f8f8f', hairStyle: 'bun', topColor: '#6a4c6e' },
  haddad: { who: 'worker', seed: 38, fem: false, age: 1, skin: '#c98d64', hair: '#2a1d15', hairStyle: 'short', facial: 'beard' },
  jalal: { who: 'casual', seed: 39, fem: false, age: 0, skin: '#e0a982', hat: null, hair: '#141210', hairStyle: 'short', facial: 'stubble', topColor: '#4b6b52' },
  ghorban: { who: 'elderly', seed: 40, fem: false, age: 2, skin: '#c98d64', hat: null, hair: '#b4b4b0', hairStyle: 'short', facial: 'mustache', topColor: '#8a6a48' },
  yousef: { who: 'casual', seed: 41, fem: false, age: 2, skin: '#e0a982', hat: null, hair: '#6f6a63', hairStyle: 'side', facial: 'beard', topColor: '#3f5872' },
};
