#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════
   TESSERAE MCP SERVER

   Gives Claude (or any MCP client) a closed loop on a live Tesserae scene:
   look at it, measure it, change it through Forge's typed patches, look again.

     Claude ──stdio/MCP──▶ this process ──WebSocket──▶ a page with ?mcp
                                         └─ HTTP: serves the repo to that page

   The page is either
     · a headless Chromium this server launches (scene_open) — works anywhere,
       including a cloud sandbox; software WebGL, so images are right but
       frame timings are not; or
     · a real tab you open yourself at http://localhost:<port>/examples/
       tessera-forge.html?mcp — real GPU, real timings, and you watch the
       patches land in its log as they're applied.

   Bound to 127.0.0.1. The WebSocket only accepts pages served from localhost
   (plus anything in TESSERAE_MCP_ORIGINS), so another website open in the
   same browser can't attach itself as a "scene".

   Env: TESSERAE_MCP_PORT (default 7457; 0 = any free port)
        TESSERAE_MCP_ORIGINS (extra allowed page origins, comma-separated)
        CHROMIUM_PATH (browser for scene_open; else Playwright's own)
   ══════════════════════════════════════════════════════════════════════════ */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { WebSocketServer } from 'ws';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.env.TESSERAE_ROOT || path.join(here, '..'));
const require = createRequire(import.meta.url);
const say = (...a) => process.stderr.write('[tesserae-mcp] ' + a.join(' ') + '\n');   // stdout is the MCP channel

/* ── 1. HTTP: serve the repo, so pages load same-origin from localhost ───── */

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.hdr': 'application/octet-stream',
  '.wasm': 'application/wasm', '.bin': 'application/octet-stream', '.ktx2': 'image/ktx2', '.woff2': 'font/woff2' };

const httpServer = http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (rel === '/') rel = '/index.html';
  const file = path.resolve(ROOT, '.' + rel);
  if (!file.startsWith(ROOT + path.sep) || rel.split('/').some(s => s.startsWith('.') && s.length > 1)) { res.writeHead(404); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});

/* ── 2. WebSocket: the bridge pages dial into ─────────────────────────────── */

const extraOrigins = (process.env.TESSERAE_MCP_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
function originAllowed(origin) {
  if (!origin) return false;
  if (extraOrigins.includes(origin)) return true;
  try { const u = new URL(origin); return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname); }
  catch { return false; }
}

const pages = new Map();       // id -> { id, ws, hello, since, headless, pending: Map }
let nextPage = 1;
const helloWaiters = new Set(); // (page) => boolean  — resolve once a matching page says hello

const wss = new WebSocketServer({ server: httpServer, path: '/bridge',
  verifyClient: ({ origin }) => { const ok = originAllowed(origin); if (!ok) say('refused bridge from origin', origin); return ok; } });

wss.on('connection', (ws) => {
  const page = { id: 'p' + nextPage++, ws, hello: null, since: Date.now(), headless: null, pending: new Map() };
  ws.on('message', (buf) => {
    let msg; try { msg = JSON.parse(String(buf)); } catch { return; }
    if (msg.type === 'hello') {
      page.hello = msg; pages.set(page.id, page);
      say(`page ${page.id} connected: ${msg.name} (${msg.software ? 'software GL' : msg.gpu})`);
      for (const w of [...helloWaiters]) if (w(page)) helloWaiters.delete(w);
    } else if (msg.type === 'result') {
      const p = page.pending.get(msg.id);
      if (!p) return;
      page.pending.delete(msg.id); clearTimeout(p.timer);
      msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error));
    }
  });
  ws.on('close', () => {
    pages.delete(page.id);
    for (const p of page.pending.values()) { clearTimeout(p.timer); p.reject(new Error('the page disconnected (closed or reloaded) before answering')); }
    if (page.hello) say(`page ${page.id} disconnected`);
  });
});

function call(page, method, params = {}, timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const timer = setTimeout(() => { page.pending.delete(id); reject(new Error(`${method} timed out after ${timeoutMs / 1000}s`)); }, timeoutMs);
    page.pending.set(id, { resolve, reject, timer });
    page.ws.send(JSON.stringify({ type: 'call', id, method, params }));
  });
}

/* Which page a tool talks to: the one named, else the newest that has the
   command. A friendly error beats "undefined" when nothing is connected. */
function pick(pageId, needs) {
  if (pageId) {
    const p = pages.get(pageId);
    if (!p) throw new Error(`no page "${pageId}" connected (connected: ${[...pages.keys()].join(', ') || 'none'})`);
    if (needs && !p.hello.commands.includes(needs)) throw new Error(`page ${pageId} (${p.hello.name}) has no "${needs}" command`);
    return p;
  }
  const cands = [...pages.values()].filter(p => !needs || p.hello.commands.includes(needs)).sort((a, b) => b.since - a.since);
  if (!cands.length) throw new Error(pages.size
    ? `no connected page supports "${needs}" (connected: ${[...pages.values()].map(p => `${p.id}=${p.hello.name}`).join(', ')})`
    : `no scene is connected. Call scene_open to launch one headless, or open ${liveUrl('examples/tessera-forge.html')} in a browser.`);
  return cands[0];
}

let PORT = 0;
const liveUrl = (rel) => `http://localhost:${PORT}/${rel}?mcp=${PORT}`;

/* ── 3. Headless browser, launched on demand ──────────────────────────────── */

let browserP = null;
async function browser() {
  if (browserP) return browserP;
  browserP = (async () => {
    let chromium;
    try { ({ chromium } = await import('playwright')); }
    catch { throw new Error('scene_open needs Playwright: run `npm install` in mcp/ (it is an optional dependency), or open the page in your own browser instead'); }
    const args = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-networking'];
    const exe = process.env.CHROMIUM_PATH || findChromium();
    if (exe) return chromium.launch({ headless: true, executablePath: exe, args });
    /* No known binary: Playwright's own download if there is one, else the
       Chrome already installed on this machine. */
    try { return await chromium.launch({ headless: true, args }); }
    catch (e) {
      try { return await chromium.launch({ headless: true, channel: 'chrome', args }); }
      catch { throw new Error(`no browser to launch: run \`npx playwright install chromium\` in mcp/, install Chrome, or set CHROMIUM_PATH (${String(e.message).split('\n')[0]})`); }
    }
  })();
  browserP.catch(() => { browserP = null; });
  return browserP;
}
/* A preinstalled Playwright Chromium (cloud sandboxes put one in /opt/pw-browsers). */
function findChromium() {
  const base = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const cands = [path.join(base, 'chromium')];
  try {
    for (const d of fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort().reverse())
      cands.push(path.join(base, d, 'chrome-linux64/chrome'), path.join(base, d, 'chrome-linux/chrome'));
  } catch {}
  return cands.find(f => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || null;
}
let THREE_DIR = null;
try { THREE_DIR = path.resolve(path.dirname(require.resolve('three')), '..'); } catch {}

const headless = new Map();   // pageId -> { context }

async function openHeadless(rel, width, height) {
  const b = await browser();
  const context = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const tab = await context.newPage();
  /* three.js is imported from unpkg; serve it from the local npm copy so a
     sandbox with no CDN access still works. Anything else is let through. */
  await tab.route('**unpkg.com/three@*/**', (route) => {
    if (!THREE_DIR) return route.continue();
    const p = new URL(route.request().url()).pathname.replace(/^\/three@[^/]+\//, '');
    const f = path.join(THREE_DIR, p);
    if (!f.startsWith(THREE_DIR) || !fs.existsSync(f)) return route.continue();
    route.fulfill({ body: fs.readFileSync(f), headers: { 'Content-Type': 'text/javascript' } });
  });
  const tag = crypto.randomUUID().slice(0, 8);
  const joined = new Promise((resolve, reject) => {
    const to = setTimeout(() => { helloWaiters.delete(w); reject(new Error(`the page loaded but never connected to the bridge within 60s — does ${rel} call connectBridge()?`)); }, 60000);
    const w = (page) => { if (page.hello.tag !== tag) return false; clearTimeout(to); resolve(page); return true; };
    helloWaiters.add(w);
  });
  const errors = [];
  tab.on('pageerror', e => errors.push(String(e)));
  await tab.goto(`http://localhost:${PORT}/${rel}?mcp=${PORT}&mcpid=${tag}`, { waitUntil: 'load', timeout: 60000 });
  let page;
  try { page = await joined; }
  catch (e) { await context.close(); throw new Error(e.message + (errors.length ? `\npage errors:\n  ${errors.join('\n  ')}` : '')); }
  page.headless = { context };
  headless.set(page.id, page);
  page.ws.on('close', () => headless.delete(page.id));
  return page;
}

/* ── 4. MCP tools ─────────────────────────────────────────────────────────── */

const mcp = new McpServer({ name: 'tesserae', version: '0.1.0' }, {
  instructions: `Drives a live Tesserae (Three.js) scene in a browser page. Typical loop: scene_open (or use a tab the user already has open — see scene_pages) → forge_get_schema → forge_apply_patch → scene_screenshot to look at the result → adjust or forge_undo. Change the scene through forge_apply_patch (typed, validated, undoable); reach for forge_spawn only when no registry key can express what is wanted. Frame timings from a headless page use software WebGL and are meaningless — only a real browser tab gives real performance numbers (scene_stats says which it is).`,
});

const pageArg = z.string().optional().describe('Page id from scene_pages. Omit to use the most recently connected page that supports this tool.');
const text = (v) => ({ type: 'text', text: typeof v === 'string' ? v : JSON.stringify(v, null, 1) });
const ok = (...content) => ({ content });
const fail = (e) => ({ isError: true, content: [text(String(e && e.message || e))] });
const tool = (name, config, fn) => mcp.registerTool(name, config, async (args) => { try { return await fn(args || {}); } catch (e) { return fail(e); } });

function pageSummary(p) {
  return { page: p.id, name: p.hello.name, url: p.hello.url, mode: p.headless ? 'headless (launched by this server)' : 'live tab',
           gpu: p.hello.gpu, softwareRendering: !!p.hello.software, commands: p.hello.commands };
}

async function shot(p, { maxWidth = 1000, format = 'jpeg' } = {}) {
  const s = await call(p, 'scene.screenshot', { maxWidth, format });
  return [{ type: 'image', data: s.data, mimeType: s.mimeType }, text(`${p.id} · ${s.width}×${s.height} (canvas ${s.source.width}×${s.source.height})${p.hello.software ? ' · software GL' : ''}`)];
}

tool('scene_open', {
  title: 'Open a scene headless',
  description: 'Launch a page from this repo in a headless Chromium (software WebGL) and connect to it. Use this when no live tab is connected. Returns the page id.',
  inputSchema: {
    path: z.string().default('examples/tessera-forge.html').describe('Repo-relative path of a page that calls connectBridge(). Only tessera-forge.html does today.'),
    width: z.number().int().min(200).max(3840).default(1100),
    height: z.number().int().min(200).max(2160).default(800),
  },
  annotations: { openWorldHint: false },
}, async ({ path: rel = 'examples/tessera-forge.html', width = 1100, height = 800 }) => {
  const clean = rel.replace(/^\/+/, '');
  if (!fs.existsSync(path.join(ROOT, clean))) throw new Error(`no such file in the repo: ${clean}`);
  const p = await openHeadless(clean, width, height);
  return ok(text({ opened: pageSummary(p), note: 'Software WebGL: screenshots are accurate, timings are not.' }));
});

tool('scene_pages', {
  title: 'List connected scenes',
  description: 'List pages connected to the bridge (headless ones this server opened, and live tabs the user opened), and the URL a user can open to connect a real-GPU tab.',
  inputSchema: {},
  annotations: { readOnlyHint: true },
}, async () => ok(text({
  pages: [...pages.values()].map(pageSummary),
  connectALiveTab: liveUrl('examples/tessera-forge.html'),
  port: PORT,
})));

tool('scene_close', {
  title: 'Close a headless scene',
  description: 'Close a headless page this server opened. (A live tab belongs to the user and is left alone.)',
  inputSchema: { page: pageArg },
}, async ({ page }) => {
  const p = pick(page);
  if (!p.headless) throw new Error(`${p.id} is the user's own tab — it can't be closed from here`);
  await p.headless.context.close();
  return ok(text(`closed ${p.id}`));
});

tool('scene_screenshot', {
  title: 'Screenshot the scene',
  description: 'Capture what the canvas currently shows (post-processing included) and return it as an image. Use after every visible change to check the result.',
  inputSchema: {
    page: pageArg,
    maxWidth: z.number().int().min(64).max(2048).default(1000).describe('Downscale to at most this width; smaller is cheaper.'),
    format: z.enum(['jpeg', 'png']).default('jpeg'),
  },
  annotations: { readOnlyHint: true },
}, async ({ page, maxWidth, format }) => ok(...await shot(pick(page, 'scene.screenshot'), { maxWidth, format })));

tool('scene_stats', {
  title: 'Measure the scene',
  description: 'Sample frames for a while and report fps, frame-time percentiles, draw calls and triangles per frame, GPU memory objects, shader programs, and an object census. Check softwareRendering: if true (headless), timings are meaningless — compare draw calls/triangles instead.',
  inputSchema: { page: pageArg, sampleMs: z.number().int().min(200).max(10000).default(1000) },
  annotations: { readOnlyHint: true },
}, async ({ page, sampleMs }) => {
  const p = pick(page, 'scene.stats');
  const s = await call(p, 'scene.stats', { sampleMs }, sampleMs + 30000);
  return ok(text({ page: p.id, softwareRendering: s.software, ...s }));
});

tool('scene_graph', {
  title: 'Read the scene graph',
  description: 'Summarise the Three.js object tree: types, names, transforms, geometry vertex counts, instance counts, material colours/roughness/metalness, lights.',
  inputSchema: {
    page: pageArg,
    depth: z.number().int().min(0).max(12).default(4),
    maxNodes: z.number().int().min(1).max(2000).default(300),
    root: z.string().optional().describe('Start from the object with this name (e.g. "spawn:rings") instead of the scene root.'),
  },
  annotations: { readOnlyHint: true },
}, async ({ page, depth, maxNodes, root }) => ok(text(await call(pick(page, 'scene.graph'), 'scene.graph', { depth, maxNodes, root }))));

tool('scene_view', {
  title: 'Move the camera',
  description: 'Orbit the camera around its target: azimuth (compass degrees), elevation (degrees above the target), distance. Omit all to just read the current view. Use it to inspect a change from another side. Note: Forge auto-orbits unless camera.autospin is 0.',
  inputSchema: {
    page: pageArg,
    azimuth: z.number().optional(), elevation: z.number().optional(), distance: z.number().positive().optional(),
    target: z.array(z.number()).length(3).optional().describe('[x, y, z] point to orbit around'),
  },
}, async ({ page, ...v }) => ok(text(await call(pick(page, 'scene.view'), 'scene.view', v))));

tool('page_logs', {
  title: 'Read the page console',
  description: 'Recent console output and uncaught errors from the page (what DevTools would show).',
  inputSchema: { page: pageArg, level: z.enum(['error', 'warn', 'log', 'info']).optional(), clear: z.boolean().default(false) },
  annotations: { readOnlyHint: true },
}, async ({ page, level, clear }) => ok(text(await call(pick(page, 'page.logs'), 'page.logs', { level, clear }))));

/* — Forge: the typed registry — */

tool('forge_get_schema', {
  title: 'Forge: list the registry',
  description: 'Every key forge_apply_patch can set, with its type, range or allowed values, default, and meaning. Read this before patching. Keys marked [rebuild] re-tessellate the subject (slower).',
  inputSchema: { page: pageArg, group: z.string().optional().describe('Only keys starting with this prefix, e.g. "light" or "post".') },
  annotations: { readOnlyHint: true },
}, async ({ page, group }) => {
  const { keys, rebuildKeys } = await call(pick(page, 'forge.schema'), 'forge.schema');
  const lines = Object.entries(keys).filter(([k]) => !group || k.startsWith(group)).map(([k, s]) => {
    const range = s.type === 'number' ? ` ${s.min}..${s.max} step ${s.step}` : s.type === 'enum' ? ` ${s.values.join('|')}` : s.type === 'color' ? ' #rrggbb' : '';
    return `${k} : ${s.type}${range} (default ${JSON.stringify(s.def)})${rebuildKeys.includes(k) ? ' [rebuild]' : ''} — ${s.desc}`;
  });
  return ok(text(lines.join('\n') || `no keys start with "${group}"`));
});

tool('forge_get_state', {
  title: 'Forge: read current values',
  description: 'Current registry values (by default only those that differ from their defaults), spawned object ids, the patch history, and where the subject lands on screen.',
  inputSchema: { page: pageArg, all: z.boolean().default(false).describe('Return every key, not just changed ones.') },
  annotations: { readOnlyHint: true },
}, async ({ page, all }) => ok(text(await call(pick(page, 'forge.state'), 'forge.state', { all }))));

const opSchema = z.object({
  op: z.enum(['set', 'nudge', 'reset', 'remove']).default('set'),
  key: z.string().optional().describe('Registry key, for set/nudge'),
  value: z.union([z.number(), z.string(), z.boolean()]).optional().describe('New value for set; signed delta for nudge'),
  id: z.string().optional().describe('Spawned object id, for remove'),
});

tool('forge_apply_patch', {
  title: 'Forge: apply a patch',
  description: 'Change the scene with typed ops against the registry. Each op is validated (numbers clamped to range, colours normalised); invalid ops are skipped and reported while the rest apply. Every patch is one undo step and appears in the page\'s own log. Ops: {op:"set",key,value} · {op:"nudge",key,value:delta} · {op:"reset"} (everything to defaults, removes spawns) · {op:"remove",id} (a spawned object). A mood ("stormy") usually means 6–20 ops across lights, env and post; a narrow request means one or two. Set screenshot:true to get an image of the result back in the same call.',
  inputSchema: {
    page: pageArg,
    label: z.string().describe('Short name for this change, shown in the page log and history'),
    note: z.string().optional().describe('One line on why, shown under the label'),
    ops: z.array(opSchema).min(1),
    screenshot: z.boolean().default(false),
  },
}, async ({ page, label, note, ops, screenshot }) => {
  const p = pick(page, 'forge.patch');
  const r = await call(p, 'forge.patch', { ops, label, note });
  const out = [text(r)];
  if (screenshot) out.push(...await shot(p));
  return ok(...out);
});

tool('forge_undo', {
  title: 'Forge: undo',
  description: 'Undo the last N patches (or spawns), exactly restoring prior values and removing spawned objects.',
  inputSchema: { page: pageArg, steps: z.number().int().min(1).max(100).default(1) },
}, async ({ page, steps }) => ok(text(await call(pick(page, 'forge.undo'), 'forge.undo', { steps }))));

tool('forge_spawn', {
  title: 'Forge: spawn generated geometry',
  description: 'Run JavaScript in the page to add geometry no registry key can express (rings, particles, a custom-shader object…). Only use when forge_apply_patch cannot do it. The code is a function body called as (THREE, group, api): add everything to `group` (it is removed as a unit on undo/remove), and optionally `return (t, dt) => { … }` for a per-frame update. api = { PLINTH_TOP (y of the pedestal top), subject (the tessera Group), scene, clamp, params (live registry values, read-only by convention) }. No imports, network, DOM, window or storage — those names are undefined in scope. One undo step.',
  inputSchema: {
    page: pageArg,
    id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).describe('Name for the spawned group (object name becomes "spawn:<id>")'),
    code: z.string().min(1).max(20000),
    label: z.string().optional(),
    screenshot: z.boolean().default(false),
  },
}, async ({ page, id, code, label, screenshot }) => {
  const p = pick(page, 'forge.patch');
  const r = await call(p, 'forge.patch', { ops: [{ op: 'spawn', id, code }], label: label || `spawn ${id}`, allowSpawn: true });
  const out = [text(r)];
  if (screenshot && r.spawned.length) out.push(...await shot(p));
  return ok(...out);
});

// Blender, the lean way: blend/tess.py builds a .tess scene in headless Blender and answers in numbers (see blend/README.md).
tool('blend', {
  title: 'Blender scene (tess)',
  description: 'Work on a .tess scene for headless Blender (Cycles), or three.js. cmd: info (kits, lines, materials; args: [kit] or ["mats"]) · check · set (args: edits like "cam.lens=50", "stick.watts+=2") · frame (where each object lands and how sharp; no render) · render (args: e.g. ["--draft"], ["--pass","room"], ["--with","cam.lens=35"]; ["--engine","three"] draws it with three.js in seconds, add "--baked" for Cycles\' light baked into light maps; ["--engine","mosaic"] rebuilds it from tesserae in Cycles\' baked light) · export (a GLB + lights/camera for three.js, args ["--bake"] for light maps; view with examples/tess-view.html?scene=<path without extension>) · film (a scene with `key` lines, frame by frame: PNGs, an mp4 and per object the range of each number over the shot, with warnings by frame; args e.g. ["--draft","--every","4"], ["--frames","1-48"], ["--engine","three"]). frame takes ["--frames","1-96","--every","8"] to sweep the framing over a shot without rendering; render takes ["--frame","N"]. render returns exposure, and per object its share of the frame, box, brightness and blur, not an image; set image:true to get the picture as well (film: a sheet of five frames).',
  inputSchema: {
    cmd: z.enum(['info', 'check', 'set', 'frame', 'render', 'film', 'export']),
    scene: z.string().optional().describe('Path of the .tess file (repo-relative or absolute). Not needed for info.'),
    args: z.array(z.string()).default([]),
    image: z.boolean().default(false).describe('render only: also return the picture (about 1.5k tokens)'),
  },
  annotations: { openWorldHint: false },
}, async ({ cmd, scene, args = [], image = false }) => {
  const { execFile } = await import('node:child_process');
  const argv = [path.join(ROOT, 'blend', 'tess.py'), cmd, ...(scene ? [path.resolve(ROOT, scene)] : []), ...args];
  const res = await new Promise((resolve) => execFile(process.env.TESS_PYTHON || 'python3', argv, { cwd: ROOT, timeout: 3600e3, maxBuffer: 1 << 24 },
    (err, stdout, stderr) => resolve({ err, stdout, stderr })));
  if (res.err) throw new Error((res.stderr || res.stdout || String(res.err)).trim());
  const out = [text(res.stdout.trim())];
  if (image && (cmd === 'render' || cmd === 'film')) {
    const m = cmd === 'film' ? res.stdout.match(/; sheet (\S+\.png)/) : res.stdout.match(/^ok (\S+\.png)/m);
    if (m) out.push({ type: 'image', data: fs.readFileSync(path.resolve(ROOT, m[1])).toString('base64'), mimeType: 'image/png' });
  }
  return ok(...out);
});

/* ── 5. Start ─────────────────────────────────────────────────────────────── */

async function listen(port, tries) {
  for (let i = 0; i < tries; i++) {
    const want = port === 0 ? 0 : port + i;
    try {
      await new Promise((resolve, reject) => {
        const onErr = (e) => { httpServer.off('listening', onOk); reject(e); };
        const onOk = () => { httpServer.off('error', onErr); resolve(); };
        httpServer.once('error', onErr); httpServer.once('listening', onOk);
        httpServer.listen(want, '127.0.0.1');
      });
      return httpServer.address().port;
    } catch (e) { if (e.code !== 'EADDRINUSE' || port === 0) throw e; }
  }
  throw new Error(`ports ${port}–${port + tries - 1} are all in use`);
}

const envPort = process.env.TESSERAE_MCP_PORT;
PORT = await listen(envPort === undefined || envPort === '' ? 7457 : Number(envPort), 10);
say(`serving ${ROOT} on http://localhost:${PORT} — open ${liveUrl('examples/tessera-forge.html')} to connect a live tab`);

await mcp.connect(new StdioServerTransport());

async function shutdown() {
  try { if (browserP) await (await browserP).close(); } catch {}
  process.exit(0);
}
process.stdin.on('close', shutdown);
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
