// Lists every line spoken in the game, with who may say it: [{ text, who: person | null, topic }].
// Used by make.py (to record them) and by the tests (to check that none is missing).
import { LINES } from '../../src/config/dialogue.js';
import { REMARKS } from '../../src/missions/data/remarks.js';
import { STORY_MISSIONS } from '../../src/missions/data/index.js';
import { allLevels } from '../../src/missions/data/levels.js';
import { PEOPLE } from '../../src/config/names.js';

export function spokenLines() {
  const out = [];
  for (const [topic, list] of Object.entries(LINES)) for (const text of list) out.push({ text, who: null, topic });
  for (const [topic, list] of Object.entries(REMARKS)) for (const text of list) out.push({ text, who: null, topic: `remark:${topic}` });
  const seen = new Set();
  const persian = (s) => typeof s === 'string' && /[آ-ی]/.test(s);
  const walk = (o) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    if (Array.isArray(o)) {
      for (let i = 0; i < o.length - 1; i++) if (typeof o[i] === 'string' && Object.hasOwn(PEOPLE, o[i]) && persian(o[i + 1])) out.push({ text: o[i + 1], who: o[i], topic: 'story' });
    } else if (persian(o.say) && Object.hasOwn(PEOPLE, o.who)) out.push({ text: o.say, who: o.who, topic: 'story' });
    for (const k in o) walk(o[k]);
  };
  walk(STORY_MISSIONS);
  walk(allLevels());
  return out;
}

if (process.argv[1]?.endsWith('lines.mjs')) console.log(JSON.stringify(spokenLines()));
