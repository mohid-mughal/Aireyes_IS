const { chromium } = require('playwright');
const out = process.argv[2]; const base = process.argv[3];
require('fs').mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch();
  for (const [vp, tag] of [[{ width: 390, height: 844 }, 'mobile'], [{ width: 1280, height: 860 }, 'desktop']]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: tag === 'mobile', hasTouch: tag === 'mobile' });
    const p = await ctx.newPage();
    await p.goto(`${base}/try`); await p.waitForTimeout(1500);
    await p.screenshot({ path: `${out}/${tag}-home.png` });
    if (tag === 'mobile') { const m = p.getByRole('button', { name: 'Open menu' }); if (await m.count()) { await m.click(); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/${tag}-navigation.png` }); await p.keyboard.press('Escape'); await p.goto(`${base}/assistant`); } else { await p.getByRole('link', { name: 'More' }).last().click(); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${tag}-navigation.png` }); await p.goto(`${base}/assistant`); } }
    else await p.goto(`${base}/assistant`);
    await p.waitForTimeout(1200);
    await p.screenshot({ path: `${out}/${tag}-assistant-empty.png` });
    const box = p.locator('textarea').first();
    await box.fill('Is it okay to walk to the bus stop at 8?'); await box.press('Enter');
    await p.waitForTimeout(3500);
    await p.screenshot({ path: `${out}/${tag}-assistant-answer.png` });
    await box.fill('will it rain tomorrow?'); await box.press('Enter'); await p.waitForTimeout(3500);
    await p.screenshot({ path: `${out}/${tag}-assistant-unsupported.png` });
    await ctx.close();
  }
  await b.close();
})();
