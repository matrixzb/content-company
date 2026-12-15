// 密度体检：量每张 3:4 卡的 content 实际占高与最大空白带
// 用法：node measure-density.mjs [index.html]
import pw from '/Users/wingzb/.dsh/profiles/desktop/node_modules/playwright/index.js';
const { chromium } = pw;
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const file = resolve(process.argv[2] || 'index.html');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 1600 } });
await page.goto(pathToFileURL(file).href, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);

const rows = await page.evaluate(() => {
  const out = [];
  for (const poster of document.querySelectorAll('.poster')) {
    const ph = poster.getBoundingClientRect().height;
    const content = poster.querySelector('.content');
    if (!content) { out.push({ id: poster.id, ph, note: 'no .content' }); continue; }
    const cr = content.getBoundingClientRect();
    const padTop = parseFloat(getComputedStyle(content).paddingTop);
    const padBottom = parseFloat(getComputedStyle(content).paddingBottom);
    const kids = [...content.children].map((el) => {
      const r = el.getBoundingClientRect();
      return { tag: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''), top: +(r.top - cr.top).toFixed(1), bottom: +(r.bottom - cr.top).toFixed(1), h: +r.height.toFixed(1) };
    });
    const firstTop = kids.length ? kids[0].top : 0;
    const lastBottom = kids.length ? kids[kids.length - 1].bottom : 0;
    const inner = lastBottom - firstTop;
    // 最大空白带：相邻块之间的间距，以及末块到内容框下沿
    let maxGap = 0, where = '';
    for (let i = 1; i < kids.length; i++) { const g = kids[i].top - kids[i - 1].bottom; if (g > maxGap) { maxGap = g; where = kids[i - 1].tag + ' → ' + kids[i].tag; } }
    const tailGap = cr.height - padBottom - lastBottom;
    if (tailGap > maxGap) { maxGap = tailGap; where = '末块 → 内容下沿'; }
    // 四横带覆盖检查（25% 一格，看有没有整格是空的）
    const bands = [0, 0, 0, 0].map((_, i) => {
      const a = (ph * i) / 4, b = (ph * (i + 1)) / 4;
      return kids.some((k) => k.top < b && k.bottom > a && k.h > 4);
    });
    out.push({
      id: poster.id, ph: +ph.toFixed(0),
      fillPct: +((inner / ph) * 100).toFixed(1),
      maxGapPx: +maxGap.toFixed(0), maxGapAt: where,
      bands: bands.map((b) => (b ? '█' : '·')).join(''),
      blocks: kids.map((k) => `${k.tag}:${k.h}px`).join(' '),
    });
  }
  return out;
});

for (const r of rows) {
  console.log(`${r.id.padEnd(10)} fill=${String(r.fillPct).padStart(5)}%  bands=${r.bands}  maxGap=${String(r.maxGapPx).padStart(4)}px (${r.maxGapAt || ''})`);
  if (r.blocks) console.log(`           ${r.blocks}`);
}
await browser.close();
