// mark-cards.mjs: the lettering of "Is and Is Not" (title, the lines, the six channel labels, the last card) as
// transparent 1920 × 1080 PNGs.
//   [FONTS=<dir of IM Fell woff2 files>] node tools/film/mark-cards.mjs <out dir>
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
.line{position:absolute;left:118px;bottom:104px;max-width:1500px;font:italic 400 64px 'Fell','Caladea',serif;line-height:1.2;text-shadow:0 2px 18px rgba(6,10,16,.8),0 0 3px rgba(6,10,16,.7)}
.line.ink{text-shadow:0 0 22px rgba(255,248,236,.8),0 0 5px rgba(255,248,236,.7)}
.line b{font-style:normal;font-weight:400}
.log .l.g{font-size:50px;opacity:.95}
.log .h.k{font-size:70px;letter-spacing:.24em}
.line.rt{left:auto;right:118px;text-align:right}
.v.rt{background:radial-gradient(ellipse 66% 50% at 84% 92%,rgba(255,248,236,.78),rgba(255,248,236,.4) 48%,transparent 74%)}
.v.k{background:radial-gradient(ellipse 60% 46% at 14% 94%,rgba(4,6,12,.82),rgba(4,6,12,.5) 48%,transparent 74%)}
.v.ink{background:radial-gradient(ellipse 66% 50% at 16% 92%,rgba(255,248,236,.72),rgba(255,248,236,.36) 48%,transparent 74%)}
.v.low.ink{background:none}
.e2{font:400 29px 'Fell SC','Fell','Caladea',serif;letter-spacing:.3em;margin-top:34px;padding-left:.3em;opacity:.85}`;
// by night the lines sit bottom left; on the drawing they are in ink, bottom right, over the bright water
const line = (l, ink) => `<div class="v${ink ? ' rt' : ''}"></div><div class="line${ink ? ' ink rt' : ''}">${l}</div>`;
const chan = (h, l) => `<div class="v k"></div><div class="log"><div class="h k">${h}<i></i></div><div class="l g">${l}</div></div>`;
const cards = {
  title: `<div class="c ink"><div class="t">Is and Is Not</div><div class="r"></div><div class="s">on marks and light</div></div>`,
  a1: line('To draw the sun on white paper,<br>mark everything that is not the sun.', 1),
  a2: line('The light is the part you leave alone.', 1),
  b1: line('By night it turns over.<br>The dark is already there, and the light is the mark.'),
  b2: line('A fire on a hill, answered by a fire on the next.'),
  c1: line('Before words could travel, light did.'),
  c2: line('It could say one thing:<br>fire, or no fire.'),
  d1: line('Give the light a rhythm, and it has a name.'),
  d2: line('The dark between the flashes is half of the name.'),
  e1: line('The machines are drawn with light as well.'),
  e2: line('Light through a stencil.<br>The circuit is its shadow.'),
  f1: line('And inside, the oldest message:<br>on, or off.'),
  f2: line('Nothing smaller can be said.<br>Everything is said with it.'),
  g1: line('On a dark ground, a painter does what the beacon did.'),
  g2: line('The shadows stay thin.<br>The light goes on last, and thickest.'),
  h0: line('But a brush mark says more than on or off.'),
  k1: chan('size', 'how big the mark'),
  k2: chan('thickness', 'how much paint'),
  k3: chan('tone', 'how light, how dark'),
  k4: chan('colour', 'which hue, and how strong'),
  k5: chan('contrast', 'how hard it pushes against its neighbours'),
  k6: chan('focus', 'found where the eye rests, lost elsewhere'),
  h7: line('All of them at once, in every mark.'),
  i1: line('And still the mark is never<br>the thing it stands for.', 1),
  i2: line('It is, and is not.', 1),
  i3: line('The program that painted this is made of marks.<br>It has the word <b>sun</b>. It has never had the sun.', 1),
  end: `<div class="c low ink"><div class="e1">every frame painted one mark at a time, by a program</div><div class="r"></div><div class="e2">from a conversation between a painter and a machine</div></div>`,
};
const b = await chromium.launch({ ...(EXE ? { executablePath: EXE } : {}), args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
for (const [k, html] of Object.entries(cards)) {
  await p.setContent(`<style>${css}</style>${html}`); await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(OUT, `${k}.png`), omitBackground: true });
}
await b.close();
