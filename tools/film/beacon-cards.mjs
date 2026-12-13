// beacon-cards.mjs: the lettering of "Why the Internet Is Still a Signal Fire" (the title, the dates and places,
// Polybius's grid, the last card) as transparent 1920 × 1080 PNGs, and cards.txt: when each is shown.
//   [FONTS=<dir of IM Fell woff2 files>] node tools/film/beacon-cards.mjs <out dir>
// The face is IM Fell DW Pica (SIL Open Font Licence; the @fontsource/im-fell-dw-pica and -sc packages hold the
// files); the Greek of the grid is DejaVu Serif. Without FONTS the cards fall back to the machine's serif.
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
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-shadow:0 3px 26px rgba(8,14,22,.8),0 0 4px rgba(8,14,22,.7)}
.c.top{justify-content:flex-start;padding-top:74px;box-sizing:border-box}
.t{font:italic 400 122px 'Fell','Caladea',serif;line-height:1.12;text-align:center}
.r{width:150px;height:1px;background:currentColor;opacity:.65;margin-top:40px}
.v{position:absolute;inset:0;background:radial-gradient(ellipse 60% 46% at 14% 94%,rgba(4,6,12,.84),rgba(4,6,12,.5) 48%,transparent 74%)}
.v.rt{background:radial-gradient(ellipse 60% 46% at 86% 94%,rgba(4,6,12,.84),rgba(4,6,12,.5) 48%,transparent 74%)}
.log{position:absolute;left:118px;bottom:96px;max-width:1300px;text-shadow:0 2px 18px rgba(6,10,16,.85),0 0 3px rgba(6,10,16,.8)}
.log.rt{left:auto;right:118px;text-align:right}
.log .h{font:400 66px 'Fell SC','Fell','Caladea',serif;letter-spacing:.2em;display:flex;align-items:center;gap:26px}
.log.rt .h{flex-direction:row-reverse;margin-right:-.2em}
.log .h i{display:block;width:92px;height:1px;background:#f5ecd6;opacity:.6}
.log .l{font:italic 400 48px 'Fell','Caladea',serif;line-height:1.2;margin-top:12px;opacity:.96}
.log .l b{font-style:normal;font-weight:400}
.say{position:absolute;left:118px;bottom:104px;font:italic 400 84px 'Fell','Caladea',serif;text-shadow:0 2px 18px rgba(6,10,16,.85),0 0 3px rgba(6,10,16,.8)}
.say small{display:block;font:400 34px 'Fell SC','Fell','Caladea',serif;letter-spacing:.3em;opacity:.85;margin-top:14px}
/* Polybius's square, in the dark above the wall */
.g{position:absolute;left:50%;top:22px;transform:translateX(-50%);display:grid;grid-template-columns:60px repeat(5,100px);grid-auto-rows:80px;align-items:center;justify-items:center;
  background:radial-gradient(ellipse 70% 70% at 50% 52%,rgba(4,6,14,.78),rgba(4,6,14,.5) 60%,transparent 100%);padding:16px 44px 26px 26px;text-shadow:0 0 12px rgba(4,6,14,.9)}
.g span{font:400 60px 'DejaVu Serif',serif;line-height:1;width:76px;height:76px;display:grid;place-items:center;box-sizing:border-box}
.g em{font:400 38px 'Fell SC','Fell',serif;font-style:normal;opacity:.6}
.g.lit span{opacity:.3}.g.lit em.on{opacity:1;color:#ffc56e}
.g.lit span.row,.g.lit span.col{opacity:.62}
.g.lit span.hit{opacity:1;color:#ffd58e;text-shadow:0 0 22px rgba(255,170,60,.9),0 0 5px rgba(255,190,90,.9);border:2px solid rgba(255,197,110,.85);border-radius:50%}
.ink{color:#2a1b14;text-shadow:0 0 22px rgba(255,250,240,.8),0 0 5px rgba(255,250,240,.7)}
.e0{font:italic 400 84px 'Fell','Caladea',serif;line-height:1.14;text-align:center}
.e1{font:italic 400 46px 'Fell','Caladea',serif;margin-top:36px}
.e2{font:400 32px 'Fell SC','Fell','Caladea',serif;letter-spacing:.28em;margin-top:26px;padding-left:.28em;opacity:.85}`;
const tag = (h, l, rt) => `<div class="v${rt ? ' rt' : ''}"></div><div class="log${rt ? ' rt' : ''}"><div class="h">${h}<i></i></div><div class="l">${l}</div></div>`;
const say = (l, small) => `<div class="v"></div><div class="say">${l}${small ? `<small>${small}</small>` : ''}</div>`;
const GREEK = [...'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ'];
const grid = (row, col) => `<div class="g${row ? ' lit' : ''}"><em></em>${[1, 2, 3, 4, 5].map((c) => `<em class="${c === col ? 'on' : ''}">${c}</em>`).join('')}${[1, 2, 3, 4, 5].map((r) =>
  `<em class="${r === row ? 'on' : ''}">${r}</em>` + [1, 2, 3, 4, 5].map((c) => `<span class="${r === row && c === col ? 'hit' : r === row ? 'row' : c === col ? 'col' : ''}">${GREEK[(r - 1) * 5 + c - 1] || ''}</span>`).join('')).join('')}</div>`;
// name: [fade-in start, fade-in length, fade-out start, fade-out length, the card]
const cards = {
  title: [26.8, 1.2, 31.2, 1.2, `<div class="c top"><div class="t">Why the Internet<br>Is Still a Signal Fire</div></div>`],
  argos: [34.6, 0.7, 40.4, 0.8, tag('458 bc', 'Aeschylus, <b>Agamemnon</b>: the watchman at Argos')],
  fire: [82.3, 0.6, 84.5, 0.7, say('Fire, or no fire.')],
  polyb: [87.0, 0.7, 91.6, 0.8, tag('c. 150 bc', 'Polybius, <b>Histories</b>, book 10')],
  grid: [93.6, 0.8, 101.5, 0.5, grid()],
  grid2: [101.5, 0.5, 109.0, 0.9, grid(2, 4)],
  france: [127.2, 0.7, 132.6, 0.8, tag('1794', 'the Chappe telegraph, France')],
  lille: [141.2, 0.7, 149.0, 0.8, tag('Lille to Paris', 'about 140 miles, in under an hour')],
  far: [152.4, 0.6, 154.9, 0.7, say('télégraphe', 'the far writer')],
  helio: [157.6, 0.7, 162.6, 0.8, tag('heliograph', 'a mirror, a tripod and the sun', 1)],
  miles: [165.4, 0.7, 174.0, 0.8, tag('183 miles', 'Mount Ellen, Utah, to Mount Uncompahgre, Colorado · 1894', 1)],
  bell: [194.4, 0.7, 201.0, 0.8, tag('1880', 'Alexander Graham Bell’s photophone, Washington', 1)],
  kao: [236.2, 0.7, 243.0, 0.8, tag('1966', 'Charles Kao: light in a strand of glass')],
  y1988: [263.4, 0.7, 266.6, 0.7, tag('1988', 'TAT-8, the first fibre across the Atlantic', 1)],
  cables: [268.2, 0.7, 276.0, 0.8, tag('today', 'nearly 600 cables on the sea floor · over 97% of what crosses an ocean', 1)],
  bits: [282.4, 0.6, 288.0, 0.8, tag(`<span style="font-family:'DejaVu Serif',serif;letter-spacing:.12em">1 · 0</span>`, 'light on · light off', 1)],
  litho: [294.8, 0.7, 301.2, 0.8, tag('photolithography', 'printing with ultraviolet light')],
  onoff: [308.9, 0.6, 311.4, 0.8, say('On, or off.')],
  end: [350.6, 1.2, 355.0, 1.2, `<div class="c ink"><div class="e0">Why the Internet<br>Is Still a Signal Fire</div><div class="r"></div><div class="e1">every frame painted one mark at a time, by a program</div><div class="e2">narrated by a synthetic voice</div></div>`],
};
const b = await chromium.launch({ ...(EXE ? { executablePath: EXE } : {}), args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
for (const [k, c] of Object.entries(cards)) {
  await p.setContent(`<style>${css}</style>${c[4]}`); await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(OUT, `${k}.png`), omitBackground: true });
}
await b.close();
fs.writeFileSync(path.join(OUT, 'cards.txt'), Object.entries(cards).map(([k, c]) => `${k} ${c.slice(0, 4).join(' ')}`).join('\n') + '\n');
