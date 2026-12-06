// Draw an exported tess scene with three.js in headless Chromium, write the frame and measure it the way
// blend/tess.py measures a Cycles render (exposure percentiles, clipping, and per object its coverage, box
// and mean brightness from an index pass). blend/tess.py `render --engine three` calls this.
//
//   node tools/tess-three.mjs <base> <out.png> [--pass P] [--light live] [--env off] [--dof off] [--frame N]
//   node tools/tess-three.mjs <base> <outdir> --frames 1,5,9,...    one page load, every frame drawn and measured
//   --page examples/tess-mosaic.html   draw with another page that keeps the same hooks (the mosaic)
//     <base>  the export without extension: <base>.glb, <base>.three.json (blend/tess.py export)
//
// Prints one line `@@TESS {json}` (or `@@TESS {"err": ...}`); with --frames, {frames: [...], s}. Fully offline: three.js comes from tools/node_modules.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.TESSERAE_ROOT || path.resolve(here, '..');
const TMOD = path.resolve(path.dirname(createRequire(import.meta.url).resolve('three')), '..');
const PW = '/opt/pw-browsers';
const EXE = process.env.CHROMIUM_PATH || [`${PW}/chromium`, ...(fs.existsSync(PW) ? fs.readdirSync(PW) : [])
  .filter(d => d.startsWith('chromium-')).flatMap(d => [`${PW}/${d}/chrome-linux64/chrome`, `${PW}/${d}/chrome-linux/chrome`])].find(fs.existsSync);

const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf(k); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const passName = flag('--pass'), light = flag('--light'), env = flag('--env'), dof = flag('--dof');
const page = flag('--page') || 'examples/tess-view.html';
const atFrame = flag('--frame'), frameList = (flag('--frames') || '').split(',').filter(Boolean).map(Number);
const [baseArg, outArg] = args;
const say = (o) => console.log('@@TESS ' + JSON.stringify(o));
if (!baseArg || !outArg) { say({ err: 'usage: tess-three.mjs <base> <out.png> [--pass P] [--light live]' }); process.exit(1); }
const base = path.resolve(baseArg), out = path.resolve(outArg);
if (!fs.existsSync(base + '.three.json')) { say({ err: `no export at ${base}.three.json (run tess export first)` }); process.exit(1); }
const meta = JSON.parse(fs.readFileSync(base + '.three.json', 'utf8'));
const [W, H] = meta.res;

// The repo at /, the export's folder at /@scene/ (it may live anywhere).
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.glb': 'model/gltf-binary',
               '.png': 'image/png', '.json': 'application/json', '.exr': 'image/x-exr', '.bin': 'application/octet-stream' };
const sceneDir = path.dirname(base);
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = url.startsWith('/@scene/') ? path.join(sceneDir, url.slice(8)) : path.join(ROOT, url);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(0, r));
const port = server.address().port;

const t0 = Date.now();
const browser = await chromium.launch({
  executablePath: EXE, headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-networking'],
});
let result;
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const pg = await ctx.newPage();
  await pg.route('**unpkg.com/**', (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/three@[^/]+\//, '');
    try { route.fulfill({ body: fs.readFileSync(path.join(TMOD, rel)), headers: { 'Content-Type': 'text/javascript' } }); }
    catch { route.abort(); }
  });
  const errs = [];
  pg.on('pageerror', e => errs.push(String(e).slice(0, 300)));
  pg.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  const q = new URLSearchParams({ scene: '/@scene/' + path.basename(base), still: '' });
  if (passName) q.set('pass', passName);
  if (light) q.set('light', light);
  if (env) q.set('env', env);
  if (dof) q.set('dof', dof);
  if (atFrame != null) q.set('frame', atFrame);
  await pg.goto(`http://localhost:${port}/${page}?${q}`, { waitUntil: 'load', timeout: 60000 });
  await pg.waitForFunction(() => window.tessReady || window.tessError, null, { timeout: 180000 });
  const err = await pg.evaluate(() => window.tessError);
  if (err) throw new Error(err.split('\n')[0]);
  if (frameList.length) {
    if (!(await pg.evaluate(() => window.tessAnim))) throw new Error('the export has no motion (no key lines)');
    fs.mkdirSync(out, { recursive: true });
    const frames = [];
    for (const f of frameList) {
      await pg.evaluate((n) => window.tessFrame(n), f);
      const img = path.join(out, `f${String(f).padStart(4, '0')}.png`);
      await pg.screenshot({ path: img, timeout: 120000 });
      frames.push({ f, img, ...(await pg.evaluate(() => window.tessMeasure())) });
    }
    result = { frames, dir: out, s: Math.round((Date.now() - t0) / 100) / 10 };
  } else {
    await pg.screenshot({ path: out, timeout: 120000 });
    const m = await pg.evaluate(() => window.tessMeasure());
    result = { img: out, s: Math.round((Date.now() - t0) / 100) / 10, ...m };
  }
  if (errs.length) result.warn = errs.slice(0, 3);
} catch (e) {
  result = { err: 'three.js render failed: ' + String(e.message || e).split('\n')[0] };
}
await browser.close(); server.close();
say(result);
