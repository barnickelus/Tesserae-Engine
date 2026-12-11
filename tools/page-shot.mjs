// page-shot: screenshots of a page that paints on demand (brushwork.html), at one or more
// moments and views, or a film's frames.
//
//   node page-shot.mjs "<example-path?query>" <out.png | out-dir> [--size 1280x800]
//        [--shows paint,picture,impasto]      one PNG per view (out-name-<view>.png)
//        [--frames 0:96:24]                    frames a..b at fps (t = n / fps), into out-dir/f%04d.png
//        [--t 2.5]                             the moment for single shots
//
// The page must set window.brushReady and window.brushAt(t, show) (the same contract any page can keep).
// Serves the repo, runs Chromium with software WebGL, serves three.js from tools/node_modules (offline).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const TMOD = path.resolve(path.dirname(createRequire(import.meta.url).resolve('three')), '..');
const EXE = process.env.CHROMIUM_PATH || ['/opt/pw-browsers/chromium', ...(fs.existsSync('/opt/pw-browsers') ? fs.readdirSync('/opt/pw-browsers')
  .filter((d) => d.startsWith('chromium-')).flatMap((d) => [`/opt/pw-browsers/${d}/chrome-linux64/chrome`, `/opt/pw-browsers/${d}/chrome-linux/chrome`]) : [])].find(fs.existsSync);

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const [W, H] = opt('--size', '1280x800').split('x').map(Number);
const shows = opt('--shows', 'paint').split(',');
const frames = opt('--frames', null);
const T = +opt('--t', '0');
const [page0, out] = args;
if (!page0 || !out) { console.error('usage: node page-shot.mjs "<page?query>" <out> [--size WxH] [--shows a,b] [--frames a:b:fps] [--t s]'); process.exit(2); }

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.glb': 'model/gltf-binary', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }); res.end(data);
  });
});
await new Promise((r) => server.listen(0, r));
const browser = await chromium.launch({ executablePath: EXE, headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
await pg.route('**unpkg.com/**', (route) => {
  const rel = new URL(route.request().url()).pathname.replace(/^\/three@[^/]+\//, '');
  try { route.fulfill({ body: fs.readFileSync(path.join(TMOD, rel)), headers: { 'Content-Type': 'text/javascript' } }); } catch { route.abort(); }
});
pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('  [page]', m.type(), m.text().slice(0, 300)); });
pg.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 400)));
const sep = page0.includes('?') ? '&' : '?';
const t0 = Date.now();
await pg.goto(`http://localhost:${server.address().port}/${page0}${sep}still`, { waitUntil: 'load', timeout: 60000 });
await pg.waitForFunction(() => window.brushReady, null, { timeout: 300000 });
const info = await pg.evaluate(() => ({ stats: window.brush?.stats, buildMs: window.brush?.buildMs }));
console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`, JSON.stringify(info));
const shoot = async (file) => { const c = await pg.$('canvas'); await c.screenshot({ path: file, timeout: 300000 }); };
if (frames) {
  const [a, b, fps] = frames.split(':').map(Number);
  fs.mkdirSync(out, { recursive: true });
  for (let n = a; n <= b; n++) {
    const s = Date.now();
    await pg.evaluate(([t, sh]) => window.brushAt(t, sh), [n / fps, shows[0]]);
    await shoot(path.join(out, `f${String(n).padStart(4, '0')}.png`));
    process.stdout.write(`\rframe ${n}/${b} ${((Date.now() - s) / 1000).toFixed(1)} s   `);
  }
  console.log();
} else {
  for (const sh of shows) {
    const s = Date.now();
    await pg.evaluate(([t, v]) => window.brushAt(t, v), [T, sh]);
    const file = shows.length > 1 ? out.replace(/\.png$/, `-${sh}.png`) : out;
    await shoot(file);
    console.log(`wrote ${file} (${((Date.now() - s) / 1000).toFixed(1)} s)`);
  }
}
await browser.close(); server.close();
