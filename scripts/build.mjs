// Production build.
//   dist/                     installable PWA (index.html, game.js, game.css, fonts, sw.js, manifest, icons)
//   dist-standalone/neon-coast.html   everything inlined in one file (works offline from disk)
import * as esbuild from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');
const single = join(root, 'dist-standalone');
const watch = process.argv.includes('--watch');

export const common = {
  entryPoints: [join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2022', 'safari15', 'chrome100'],
  legalComments: 'none',
  define: { GAME_VERSION: JSON.stringify(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version) },
  banner: { js: '/*! Luti | three.js (c) 2010-2026 three.js authors, MIT License | see THIRD_PARTY_LICENSES.txt */' },
  logLevel: 'info',
};

/** The builder of the finely modelled car bodies, which runs beside the game (src/vehicles/FineWorker.js). */
const worker = { ...common, entryPoints: [join(root, 'src/vehicles/FineWorker.js')], sourcemap: false };

/** Third-party notices (three.js MIT, font OFL) shipped next to the game. */
function thirdPartyNotices() {
  const dir = join(root, 'licenses');
  const parts = readdirSync(dir)
    .filter((f) => f.endsWith('.txt'))
    .sort()
    .map((f) => `==== ${f.replace(/\.txt$/, '')} ====\n\n${readFileSync(join(dir, f), 'utf8').trim()}\n`);
  return `Luti includes the following third-party software, fonts and assets.\nAll other game code, models, textures, sounds and music are original and generated at runtime.\nThe Persian voices (assets/voices.mp3) were made by tools/voice with text-to-speech voices whose recordings are in the public domain (CC0).\nThe sound effects in assets/sounds.mp3 were cut by tools/sounds from "SFXMint CC0 Sound Effects" (https://huggingface.co/datasets/flreey/sfxmint-cc0-sound-effects), public domain (CC0 1.0), made with Stability AI's Stable Audio 3.\nThe hero model (assets/hero.glb) was built by tools/hero from the CC0 MakeHuman base mesh, targets, rig, eye texture and two of its CC0 photographic skin textures.\nThe people of the town (assets/people.bin) were built by tools/people from MakeHuman's bodies, skins, clothes and hair, released by the MakeHuman project under CC0 1.0.\nThe car bodies (assets/cars) were modelled by tools/cars after measurements taken from freely licensed photographs on Wikimedia Commons (listed in VEHICLE_PROGRESS.md); no photograph is part of the game.\n\n${parts.join('\n')}`;
}

function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p));
    else out.push(p);
  }
  return out;
}

/** Service worker with a precache list and a content hash so updates roll out. */
function writeServiceWorker() {
  const files = listFiles(dist)
    .map((p) => relative(dist, p).split('\\').join('/'))
    .filter((f) => f !== 'sw.js' && !f.endsWith('.map'));
  const hash = createHash('sha1');
  for (const f of files) hash.update(readFileSync(join(dist, f)));
  const version = hash.digest('hex').slice(0, 10);
  const tpl = readFileSync(join(root, 'public/sw.template.js'), 'utf8');
  writeFileSync(join(dist, 'sw.js'), tpl.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(['./', ...files])));
  return files.length;
}

export async function buildDist({ minify = true } = {}) {
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });
  for (const f of readdirSync(join(root, 'public'))) {
    if (f === 'sw.template.js') continue;
    cpSync(join(root, 'public', f), join(dist, f), { recursive: true });
  }
  writeFileSync(join(dist, 'THIRD_PARTY_LICENSES.txt'), thirdPartyNotices());
  await esbuild.build({
    ...common,
    outfile: join(dist, 'game.js'),
    minify,
    sourcemap: minify ? false : 'inline',
    loader: { '.woff2': 'file' },
    assetNames: 'fonts/[name]',
  });
  await esbuild.build({ ...worker, outfile: join(dist, 'fine.js'), minify });
  const n = writeServiceWorker();
  console.log(`dist: ${n} files`);
}

function heroInline() {
  const p = join(root, 'public/assets/hero.glb');
  return existsSync(p) ? `<script>window.__NC_HERO='${readFileSync(p).toString('base64')}';</script>\n` : '';
}

function peopleInline() {
  const p = join(root, 'public/assets/people.bin');
  return existsSync(p) ? `<script>window.__NC_PEOPLE='${readFileSync(p).toString('base64')}';</script>\n` : '';
}

function lightInline() {
  const p = join(root, 'public/assets/light.bin');
  return existsSync(p) ? `<script>window.__NC_LIGHT='${readFileSync(p).toString('base64')}';</script>\n` : '';
}

function carsInline() {
  const d = join(root, 'public/assets/cars');
  const files = readdirSync(d).filter((f) => f.endsWith('.glb'));
  return `<script>window.__NC_CARS={${files.map((f) => `'${f.slice(0, -4)}':'${readFileSync(join(d, f)).toString('base64')}'`).join(',')}};</script>\n`;
}

function voicesInline() {
  const p = join(root, 'public/assets/voices');
  return existsSync(`${p}.mp3`) ? `<script>window.__NC_VOICES={index:${readFileSync(`${p}.json`, 'utf8')},data:'${readFileSync(`${p}.mp3`).toString('base64')}'};</script>\n` : '';
}

function soundsInline() {
  const p = join(root, 'public/assets/sounds');
  return existsSync(`${p}.mp3`) ? `<script>window.__NC_SOUNDS={index:${readFileSync(`${p}.json`, 'utf8')},data:'${readFileSync(`${p}.mp3`).toString('base64')}'};</script>\n` : '';
}

export async function buildStandalone() {
  rmSync(single, { recursive: true, force: true });
  mkdirSync(single, { recursive: true });
  const res = await esbuild.build({
    ...common,
    write: false,
    outdir: single,
    minify: true,
    loader: { '.woff2': 'dataurl' },
  });
  const fine = (await esbuild.build({ ...worker, write: false, minify: true })).outputFiles[0].text;
  const js = res.outputFiles.find((f) => f.path.endsWith('.js')).text;
  const css = res.outputFiles.find((f) => f.path.endsWith('.css')).text;
  let html = readFileSync(join(root, 'public/index.html'), 'utf8');
  // Icons are inlined as data URIs; the manifest and service worker need a web server.
  const icon = existsSync(join(root, 'public/icons/icon-192.png')) ? `data:image/png;base64,${readFileSync(join(root, 'public/icons/icon-192.png')).toString('base64')}` : '';
  html = html
    .replace(/<link rel="manifest"[^>]*>\n?/, '')
    .replace(/<link rel="icon"[^>]*>/, icon ? `<link rel="icon" href="${icon}" type="image/png">` : '')
    .replace(/<link rel="apple-touch-icon"[^>]*>\n?/, icon ? `<link rel="apple-touch-icon" href="${icon}">\n` : '')
    .replace('<link rel="stylesheet" href="game.css">', () => `<style>${css}</style>`)
    // The hero model, the voices and the sounds travel inline too (base64, read by HeroModel.loadHeroAsset and Voices.load).
    .replace('<script src="game.js"></script>', () => `${heroInline()}${peopleInline()}${lightInline()}${carsInline()}${voicesInline()}${soundsInline()}<script type="text/plain" id="nc-fine">${fine.replace(/<\/script/gi, '<\\/script')}</script>\n<script>${js.replace(/<\/script/gi, '<\\/script')}</script>`)
    .replace('</body>', () => `<script type="text/plain" id="third-party-licenses">\n${thirdPartyNotices().replace(/<\/script/gi, '<\\/script')}</script>\n</body>`);
  writeFileSync(join(single, 'neon-coast.html'), html);
  console.log(`standalone: ${(html.length / 1024 / 1024).toFixed(2)} MB`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (watch) {
    console.log('use npm run dev for watch mode');
  } else {
    await buildDist();
    if (!process.argv.includes('--no-standalone')) await buildStandalone();
  }
}
