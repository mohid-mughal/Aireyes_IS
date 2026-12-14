// Usage: node flows.js <outdir> <baseUrl>
const { chromium } = require('playwright');
const fs = require('fs');
const out = process.argv[2]; const base = process.argv[3] || 'http://localhost:4173';
fs.mkdirSync(out, { recursive: true });
const axeSrc = fs.readFileSync('/tmp/axe/node_modules/axe-core/axe.min.js', 'utf8');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const log = {}; let n = 0;
  const shot = async (name, full = false) => { await p.waitForTimeout(400); await p.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png`, fullPage: full }); };
  const axe = async (name) => { await p.addScriptTag({ content: axeSrc }); const r = await p.evaluate(async () => { const r = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }); return r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, sample: v.nodes.slice(0, 3).map(x => x.target.join(' ')) })); }); log[`axe-${name}`] = r; };
  const lastTurn = () => p.locator('article').last();

  await p.goto(`${base}/try`); await p.waitForTimeout(1500);
  await shot('home'); await axe('home');
  // T1: one tap on a preset from Home
  let t = Date.now();
  await p.getByRole('button', { name: 'Now', exact: true }).first().click();
  await p.getByText('Safety checked').first().waitFor({ timeout: 15000 });
  log.t1PresetInteractions = 1; log.t1PresetSeconds = (Date.now() - t) / 1000;
  await p.waitForTimeout(1500);
  await shot('assistant-preset-now'); await shot('assistant-preset-now-full', true);
  await axe('assistant');
  // T1 typed
  await p.fill('#ask-box', 'Is it okay to walk to the bus stop at 8?'); await p.keyboard.press('Enter');
  await p.waitForTimeout(2600);
  await lastTurn().scrollIntoViewIfNeeded(); await lastTurn().screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-typed-question-answer.png` });
  // T2: correct the place in two taps
  await lastTurn().getByRole('button', { name: /^Place:/ }).click();
  await shot('place-editor-open');
  await lastTurn().getByRole('option').filter({ hasText: 'F-7, Islamabad' }).getByRole('button').click();
  log.t2CorrectionInteractions = 2;
  await p.waitForTimeout(2600);
  await lastTurn().screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-after-place-correction.png` });
  // table view
  await lastTurn().getByRole('tab', { name: 'Exact values' }).click();
  await lastTurn().getByRole('table').scrollIntoViewIfNeeded(); await shot('table-view');
  // undo
  await lastTurn().getByRole('button', { name: /Not what I meant/ }).click(); await p.waitForTimeout(500);
  await lastTurn().getByRole('button', { name: /^Place:/ }).scrollIntoViewIfNeeded(); await shot('after-not-what-i-meant');
  // time chip
  await lastTurn().getByRole('button', { name: /^Time:/ }).click(); await shot('time-editor-open');
  await lastTurn().getByRole('button', { name: 'Tomorrow evening' }).click(); await p.waitForTimeout(2600);
  await lastTurn().screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-after-time-change.png` });
  // consent
  await lastTurn().getByRole('button', { name: /^Personal data:/ }).click();
  await lastTurn().getByRole('button', { name: 'Let the Assistant use my data' }).click(); await shot('consent-dialog');
  await p.getByRole('button', { name: 'Cancel' }).click();
  // T3 journal
  await lastTurn().getByRole('button', { name: 'Save to journal' }).click(); await shot('journal-dialog');
  await p.getByRole('button', { name: 'Save note' }).click(); await p.waitForTimeout(600); await shot('journal-saved');
  log.t3JournalInteractions = 2;
  await p.getByRole('button', { name: 'Done' }).click();
  // failures
  await p.fill('#ask-box', 'will it rain tomorrow?'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
  await lastTurn().screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-unsupported.png` });
  await p.fill('#ask-box', 'how many puffs should I take before running?'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
  await lastTurn().screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-medical-refusal.png` });
  await p.fill('#ask-box', 'I cant breathe and my lips are blue'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
  await lastTurn().screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-emergency.png` });
  await p.fill('#ask-box', 'air quality in Murree tomorrow'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
  await lastTurn().screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-clarify-place.png` });
  await p.click('#ask-box'); await p.keyboard.press('Enter'); await p.waitForTimeout(300); await shot('empty-question-error');
  // history
  await p.getByRole('button', { name: /Show your questions/ }).click(); await p.getByText('Your questions').last().scrollIntoViewIfNeeded(); await shot('history');
  // T3 plan
  await p.locator('article').nth(1).getByRole('button', { name: 'Plan an activity' }).click(); await p.waitForTimeout(800);
  log.t3PlanInteractions = 1; await shot('planner-carried');
  await p.getByRole('radio', { name: 'Walk' }).click(); await p.getByRole('button', { name: 'Find the best times' }).click(); await p.waitForTimeout(1200);
  await shot('planner-windows', true);
  // nav
  await p.getByRole('link', { name: 'More' }).last().click(); await p.waitForTimeout(600); await shot('more', true); await axe('more');
  await p.getByRole('link', { name: 'Journal' }).last().click(); await p.waitForTimeout(800); await shot('journal');
  log.errors = errs;
  fs.writeFileSync(`${out}/run.json`, JSON.stringify(log, null, 2));
  console.log(JSON.stringify({ errors: errs, axe: Object.fromEntries(Object.entries(log).filter(([k]) => k.startsWith('axe')).map(([k, v]) => [k, v.map(x => `${x.id}(${x.impact},${x.nodes})`)])) }, null, 1));
  await b.close();
})();
