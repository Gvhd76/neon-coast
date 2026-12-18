// Development server: rebuilds on change and serves dist/ on http://localhost:8080
import * as esbuild from 'esbuild';
import { join } from 'node:path';
import { buildDist, common } from './build.mjs';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');
const port = Number(process.env.PORT || 8080);

await buildDist({ minify: false });
const ctx = await esbuild.context({
  ...common,
  outfile: join(dist, 'game.js'),
  sourcemap: 'inline',
  loader: { '.woff2': 'file' },
  assetNames: 'fonts/[name]',
});
await ctx.watch();
const { host } = await ctx.serve({ servedir: dist, port, host: '0.0.0.0' });
console.log(`Neon Coast dev server: http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
