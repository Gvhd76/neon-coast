// node tools/hero/preview.mjs <prefix> <views comma> [query] -> renders via the preview bundle.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import * as esbuild from 'esbuild';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = dirname(new URL(import.meta.url).pathname);
const root = join(here, '../..');
const out = process.env.OUT || '/tmp/claude-0/s/223471821753/scratchpad/hero8';
mkdirSync(out, { recursive: true });
await esbuild.build({ entryPoints: [join(here, 'preview/preview.js')], bundle: true, format: 'esm', outfile: join(out, 'preview.bundle.js'), logLevel: 'error' });
writeFileSync(join(out, 'index.html'), '<!doctype html><html><body><script type="module" src="preview.bundle.js"></script></body></html>');
const server = createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  const f = p.startsWith('/assets/') ? join(root, 'public', p) : join(out, p === '/' ? 'index.html' : p);
  if (!existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript' }[extname(f)] || 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, r));
const [prefix = 'p', views = 'front', query = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const w = +(process.env.W || 640), h = +(process.env.H || 800);
for (const v of views.split(',')) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.log('[console]', m.text().slice(0, 300)));
  await page.goto(`http://127.0.0.1:${server.address().port}/?view=${v}&w=${w}&h=${h}&${query}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
  await page.screenshot({ path: join(out, `${prefix}-${v}.png`) });
  if (v === views.split(',')[0]) console.log(JSON.stringify(await page.evaluate(() => ({ ...window.__info, seat: window.__seat }))));
  await page.close();
}
await browser.close();
server.close();
