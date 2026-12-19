// Renders the hero GLB from several views: node tools/hero/view.mjs <outPrefix> [view,...] [query]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, 'out');
await build({ entryPoints: [path.join(here, 'viewer/main.js')], bundle: true, outfile: path.join(out, 'viewer.js'), format: 'esm', logLevel: 'error' });
fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><body style="margin:0"><script type="module" src="viewer.js"></script>');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = http.createServer((req, res) => {
  const p = path.join(out, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const port = srv.address().port;
const prefix = process.argv[2] || path.join(out, 'shot');
const views = (process.argv[3] || 'front,side,back,t34').split(',');
const extra = process.argv[4] || '';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const vw = +(new URLSearchParams(extra).get('w') || 900), vh = +(new URLSearchParams(extra).get('h') || 1200);
const page = await browser.newPage({ viewport: { width: vw, height: vh } });
page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text()); });
for (const v of views) {
  await page.goto(`http://localhost:${port}/index.html?view=${v}&${extra}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
  const err = await page.evaluate(() => window.__err);
  if (err) console.log('error', err);
  await page.screenshot({ path: `${prefix}-${v}.png` });
  console.log('shot', `${prefix}-${v}.png`);
}
await browser.close();
srv.close();
