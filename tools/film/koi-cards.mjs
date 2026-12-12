// koi-cards.mjs: the film's lettering (title, the four seasons, the last line) as transparent 1920 × 1080 PNGs.
//   node tools/film/koi-cards.mjs <out dir>
import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '../package.json'));
const { chromium } = require('playwright');
const OUT = process.argv[2] || '.'; fs.mkdirSync(OUT, { recursive: true });
const EXE = ['/opt/pw-browsers/chromium', ...(fs.existsSync('/opt/pw-browsers') ? fs.readdirSync('/opt/pw-browsers') : []).filter((d) => d.startsWith('chromium-')).flatMap((d) => [`/opt/pw-browsers/${d}/chrome-linux64/chrome`, `/opt/pw-browsers/${d}/chrome-linux/chrome`])].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
const css = `html,body{margin:0;width:1920px;height:1080px;background:transparent;overflow:hidden}
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#f3e9d6;text-shadow:0 2px 18px rgba(10,20,16,.55),0 0 2px rgba(10,20,16,.5)}
.t{font:italic 400 236px 'Caladea','Bitstream Charter',serif;letter-spacing:.02em;line-height:1}
.s{font:300 34px 'Inter',sans-serif;letter-spacing:.62em;text-transform:uppercase;margin-top:34px;padding-left:.62em;opacity:.92}
.r{width:120px;height:1px;background:#f3e9d6;opacity:.6;margin-top:44px}
.season{position:absolute;left:112px;bottom:104px;color:#f6eedd;text-shadow:0 2px 14px rgba(0,0,0,.6),0 0 2px rgba(0,0,0,.55)}
.season .n{font:italic 400 84px 'Caladea','Bitstream Charter',serif;line-height:1}
.season .k{font:300 21px 'Inter',sans-serif;letter-spacing:.5em;text-transform:uppercase;margin-top:14px;opacity:.85}
.e1{font:italic 400 58px 'Caladea','Bitstream Charter',serif}
.e2{font:300 22px 'Inter',sans-serif;letter-spacing:.42em;text-transform:uppercase;margin-top:30px;padding-left:.42em;opacity:.8}`;
const cards = {
  title: `<div class="c"><div class="t">Koi</div><div class="r"></div><div class="s">a year at the pond</div></div>`,
  spring: `<div class="season"><div class="n">Spring</div><div class="k">first light</div></div>`,
  summer: `<div class="season"><div class="n">Summer</div><div class="k">noon</div></div>`,
  autumn: `<div class="season"><div class="n">Autumn</div><div class="k">late afternoon, then rain</div></div>`,
  winter: `<div class="season"><div class="n">Winter</div><div class="k">night</div></div>`,
  end: `<div class="c"><div class="e1">every frame painted, one brush mark at a time</div><div class="r"></div><div class="e2">no film, no photographs &nbsp;·&nbsp; a program that paints</div></div>`,
};
const b = await chromium.launch({ ...(EXE ? { executablePath: EXE } : {}), args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
for (const [k, html] of Object.entries(cards)) {
  await p.setContent(`<style>${css}</style>${html}`); await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(OUT, `${k}.png`), omitBackground: true });
}
await b.close();
