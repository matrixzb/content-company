import pw from '/Users/wingzb/.dsh/profiles/desktop/node_modules/playwright/index.js';
const { chromium } = pw;
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 1200, height: 1600 } });
await page.goto('file:///Users/wingzb/deepseek-harness/content-company/cards/roleflow-editorial/index.html');
await page.waitForTimeout(2500);
const info = await page.evaluate(() => {
  const poster = document.querySelector('#xhs-05');
  const content = poster.querySelector('.content');
  const cs = getComputedStyle(content);
  const kids = [...content.children].map(k => ({ sel: (k.className||k.tagName).slice(0,24), h: Math.round(k.getBoundingClientRect().height) }));
  const grid = poster.querySelector('.matrix-fill');
  const g = getComputedStyle(grid);
  return { innerH: Math.round(poster.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)),
    contentH: Math.round(content.getBoundingClientRect().height), kids,
    rows: g.gridTemplateRows, cols: g.gridTemplateColumns, gap: g.gap,
    cells: [...grid.children].map(c => Math.round(c.getBoundingClientRect().height)) };
});
console.log(JSON.stringify(info, null, 1));
await b.close();
