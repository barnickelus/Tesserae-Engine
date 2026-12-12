// keeper-cards.mjs: the lettering of "The Keeper's Log" (title, the log entries, the last line) as transparent
// 1920 × 1080 PNGs.
//   [FONTS=<dir of IM Fell woff2 files>] node tools/film/keeper-cards.mjs <out dir>
// The face is IM Fell DW Pica (SIL Open Font Licence; the @fontsource/im-fell-dw-pica and -sc packages hold the
// files). Without FONTS the cards fall back to the machine's serif.
import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '../package.json'));
const { chromium } = require('playwright');
const OUT = process.argv[2] || '.'; fs.mkdirSync(OUT, { recursive: true });
const EXE = ['/opt/pw-browsers/chromium', ...(fs.existsSync('/opt/pw-browsers') ? fs.readdirSync('/opt/pw-browsers') : []).filter((d) => d.startsWith('chromium-')).flatMap((d) => [`/opt/pw-browsers/${d}/chrome-linux64/chrome`, `/opt/pw-browsers/${d}/chrome-linux/chrome`])].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
const FONTS = process.env.FONTS;
const face = (family, file, style) => {
  const f = FONTS && path.join(FONTS, file); if (!f || !fs.existsSync(f)) return '';
  return `@font-face{font-family:'${family}';font-style:${style};font-weight:400;src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')}) format('woff2')}`;
};
const css = `${face('Fell', 'im-fell-dw-pica-latin-400-normal.woff2', 'normal')}${face('Fell', 'im-fell-dw-pica-latin-400-italic.woff2', 'italic')}${face('Fell SC', 'im-fell-dw-pica-sc-latin-400-normal.woff2', 'normal')}
html,body{margin:0;width:1920px;height:1080px;background:transparent;overflow:hidden}
body{font-family:'Fell','Caladea','Bitstream Charter',serif;color:#f5ecd6}
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-shadow:0 3px 26px rgba(8,14,22,.7),0 0 3px rgba(8,14,22,.6)}
.t{font:italic 400 168px 'Fell','Caladea',serif;line-height:1;letter-spacing:.005em}
.r{width:150px;height:1px;background:#f5ecd6;opacity:.65;margin-top:46px}
.s{font:400 40px 'Fell SC','Fell','Caladea',serif;letter-spacing:.34em;margin-top:38px;padding-left:.34em;opacity:.94}
.log{position:absolute;left:118px;bottom:98px;max-width:1240px;text-shadow:0 2px 18px rgba(6,10,16,.78),0 0 3px rgba(6,10,16,.7)}
.log .h{font:400 37px 'Fell SC','Fell','Caladea',serif;letter-spacing:.3em;opacity:.9;display:flex;align-items:center;gap:26px}
.log .h i{display:block;width:92px;height:1px;background:#f5ecd6;opacity:.6}
.log .l{font:italic 400 66px 'Fell','Caladea',serif;line-height:1.16;margin-top:18px}
/* by day the log is written in ink; by night in the lamp's own colour */
.ink{color:#2a1b14;text-shadow:0 0 22px rgba(255,244,226,.55),0 0 4px rgba(255,244,226,.4)}
.ink .r,.ink .h i{background:#2a1b14}
/* a breath of shade (or of light, under ink) behind the words, so they hold over foam and glitter */
.v{position:absolute;inset:0;background:radial-gradient(ellipse 62% 52% at 16% 92%,rgba(5,8,14,.66),rgba(5,8,14,.3) 45%,transparent 72%)}
.v.ink{background:radial-gradient(ellipse 62% 50% at 16% 92%,rgba(255,243,224,.5),rgba(255,243,224,.2) 45%,transparent 72%)}
.v.low{background:radial-gradient(ellipse 70% 34% at 50% 90%,rgba(5,8,14,.6),rgba(5,8,14,.28) 50%,transparent 76%)}
.c.low{justify-content:flex-end;padding-bottom:96px;box-sizing:border-box}
.e1{font:italic 400 62px 'Fell','Caladea',serif}
.e2{font:400 29px 'Fell SC','Fell','Caladea',serif;letter-spacing:.3em;margin-top:34px;padding-left:.3em;opacity:.85}`;
const log = (h, l, ink) => `<div class="v${ink ? ' ink' : ''}"></div><div class="log${ink ? ' ink' : ''}"><div class="h">${h}<i></i></div><div class="l">${l}</div></div>`;
const cards = {
  title: `<div class="c ink"><div class="t">The Keeper’s Log</div><div class="r"></div><div class="s">one night at the rock light</div></div>`,
  e1: log('4 p.m.', 'Wind light, south-west.<br>The <span style="font-style:normal">Tern</span> put to sea.', 1),
  e2: log('6.40 p.m.', 'Lamp lit.'),
  e3: log('9 p.m.', 'Glass falling fast.<br>The <span style="font-style:normal">Tern</span> not yet back.'),
  e4: log('11.30 p.m.', 'Gale. Seas breaking over the rock.'),
  e5: log('12.12 a.m.', 'Lightning struck the lantern.<br>Lamp out.'),
  e6: log('12.20 a.m.', 'Carried the oil lantern up to the gallery.<br>Held it at the rail.'),
  e7: log('2.45 a.m.', 'A light to seaward.<br>It answered.'),
  e8: log('5.50 a.m.', '<span style="font-style:normal">Tern</span> in the cove. All hands safe.', 1),
  e9: log('6 a.m.', 'Trimmed the lamp. Fair weather.', 1),
  end: `<div class="v low"></div><div class="c low"><div class="e1">every frame painted, one brush mark at a time</div><div class="r"></div><div class="e2">no film, no photographs · a program that paints</div></div>`,
};
const b = await chromium.launch({ ...(EXE ? { executablePath: EXE } : {}), args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
for (const [k, html] of Object.entries(cards)) {
  await p.setContent(`<style>${css}</style>${html}`); await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(OUT, `${k}.png`), omitBackground: true });
}
await b.close();
