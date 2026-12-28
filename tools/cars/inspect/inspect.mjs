// Pictures of one car from the game's own geometry, away from the game:
//   node tools/cars/inspect/inspect.mjs out.jpg model '#color' lod [views…]
// Views: fq rq side other front rear top, or azimuth,elevation,distance,fov[,y,z,x] (azimuth 0 = front, 90 = left).
// Env: W, H (of one picture), COLS, PLAIN=1 (the body the game builds when it has no model).
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const { chromium } = createRequire('/usr/')('playwright');
const here = new URL('.', import.meta.url).pathname;
const cars = new URL('../../../public/assets/cars/', import.meta.url).pathname;
const VIEWS = { fq: '35,9,7.6,27,.66', rq: '145,9,7.6,27,.66', side: '90,3,14,16.5,.68', other: '-90,3,14,16.5,.68', front: '0,5,9,12.5,.7', rear: '180,5,9,12.5,.7', top: '90,89.5,12,24,.6' };

export async function room(W, H) {
  const b = await build({ entryPoints: [`${here}page.js`], bundle: true, write: false, format: 'iife', logLevel: 'error' });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => console.log('error', e.message));
  await page.setContent('<body></body>');
  const inline = Object.fromEntries(readdirSync(cars).map((f) => [f.slice(0, -4), readFileSync(cars + f).toString('base64')]));
  await page.addScriptTag({ content: `window.__NC_CARS=${JSON.stringify(process.env.PLAIN ? {} : inline)}` });
  await page.addScriptTag({ content: b.outputFiles[0].text });
  await page.evaluate(([w, h]) => init(w, h), [W, H]);
  return { page, close: () => browser.close() };
}

export const save = (file, url) => writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [out, model, color, lod, ...views] = process.argv.slice(2);
  const { page, close } = await room(+(process.env.W || 800), +(process.env.H || 460));
  console.log(model, JSON.stringify(await page.evaluate((a) => show(...a), [model, color, +lod])));
  const files = [];
  for (const v of views.length ? views : Object.keys(VIEWS)) {
    files.push(`${out}.${files.length}.jpg`);
    save(files.at(-1), await page.evaluate((a) => shot(...a), (VIEWS[v] || v).split(',').map(Number)));
  }
  await close();
  execFileSync('montage', [...files, '-tile', `${process.env.COLS || 2}x`, '-geometry', '+3+3', out]);
  for (const f of files) rmSync(f);
}
