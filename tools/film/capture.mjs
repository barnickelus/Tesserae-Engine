// capture.mjs: render a page's frames to files, one after another, for a film.
//   node tools/film/capture.mjs <out dir> [first frame] [last frame]
//   env: PAGE (under examples/, default brushwork-koi.html), QUERY (default still&w=1920&h=1080),
//        FPS (default 12), CALL (the page's frame function, default koiAt), PREROLL (frames, default 3)
// The page must set window.koiReady (or brushReady) and offer CALL(t seconds), drawing that frame to its
// canvas. Frames already in the out dir are skipped, so a run that stops can be started again; a run that
// starts part-way first draws PREROLL frames just before it, so what eases from frame to frame has settled.
// Several of these at once, each on its own span of frames, is how a long film is rendered in parallel.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(ROOT, 'tools/package.json'));
const { chromium } = require('playwright');
const TMOD = path.resolve(path.dirname(require.resolve('three')), '..');
const [OUT, A = '0', B = '0'] = process.argv.slice(2);
const PAGE = process.env.PAGE || 'brushwork-koi.html', QUERY = process.env.QUERY || 'still&w=1920&h=1080', FPS = +(process.env.FPS || 12), CALL = process.env.CALL || 'koiAt', PREROLL = +(process.env.PREROLL || 3);
const [W, H] = [+(QUERY.match(/\bw=(\d+)/)?.[1] || 1920), +(QUERY.match(/\bh=(\d+)/)?.[1] || 1080)];
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), file = u.startsWith('/three/') ? path.join(TMOD, u.slice(7)) : path.join(ROOT, u);
  fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }); res.end(data); });
}).listen(0);
const EXE = ['/opt/pw-browsers/chromium', ...(fs.existsSync('/opt/pw-browsers') ? fs.readdirSync('/opt/pw-browsers') : []).filter((d) => d.startsWith('chromium-')).flatMap((d) => [`/opt/pw-browsers/${d}/chrome-linux64/chrome`, `/opt/pw-browsers/${d}/chrome-linux/chrome`])].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
const name = (i) => path.join(OUT, `f${String(i).padStart(5, '0')}.jpg`);

async function run() {
  const browser = await chromium.launch({ ...(EXE ? { executablePath: EXE } : {}), args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    await page.route('**unpkg.com/**', (route) => { const rel = new URL(route.request().url()).pathname.replace(/^\/three@[^/]+\//, ''); try { route.fulfill({ body: fs.readFileSync(path.join(TMOD, rel)), headers: { 'Content-Type': 'text/javascript' } }); } catch { route.abort(); } });
    page.on('pageerror', (e) => console.log('pageerror', e.message));
    await page.goto(`http://localhost:${server.address().port}/examples/${PAGE}?${QUERY}`);
    await page.waitForFunction(() => window.koiReady || window.brushReady, null, { timeout: 300000 });
    const canvas = await page.$('canvas');
    let warm = false;
    for (let i = +A; i <= +B; i++) {
      if (fs.existsSync(name(i))) { warm = false; continue; }
      if (!warm) for (let k = PREROLL; k >= 1; k--) await page.evaluate(`${CALL}(${Math.max(0, (i - k) / FPS)})`);
      warm = true;
      const t0 = Date.now();
      await page.evaluate(`${CALL}(${i / FPS})`);
      const tmp = name(i) + '.part';
      await canvas.screenshot({ path: tmp, type: 'jpeg', quality: 96, timeout: 240000 });
      fs.renameSync(tmp, name(i));
      if (i % 10 === 0) console.log(`frame ${i} (${(i / FPS).toFixed(2)} s) ${Date.now() - t0} ms`);
    }
  } finally { await browser.close().catch(() => {}); }
}
for (let tries = 0; tries < 6; tries++) {
  try { await run(); break; } catch (e) { console.log('restarting after:', String(e.message || e).split('\n')[0]); }
}
server.close();
