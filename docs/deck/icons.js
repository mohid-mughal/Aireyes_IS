// Renders Lucide icons (ISC licence) to coloured PNG files for the deck.
// Usage: NODE_PATH=<dir with lucide-static> node docs/deck/icons.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const SRC = path.join(path.dirname(require.resolve('lucide-static/package.json')), 'icons');
const OUT = path.join(__dirname, 'icons');
fs.mkdirSync(OUT, { recursive: true });

const NAMES = ['shield-check', 'lock', 'key-round', 'user', 'stethoscope', 'user-cog', 'eye-off', 'database', 'fingerprint', 'activity', 'file-lock', 'scroll-text', 'bot', 'server', 'globe', 'bug', 'radar', 'siren', 'circle-check', 'triangle-alert', 'users', 'wind', 'heart-pulse', 'timer', 'mail', 'layers', 'cloud', 'list-checks', 'target', 'flag', 'house', 'shield-alert', 'hash', 'file-check-2', 'smartphone', 'ban'];
const COLORS = { cyan: '#22D3EE', violet: '#A78BFA', mint: '#34D399', amber: '#FBBF24', rose: '#FB7185', white: '#F1F5F9', navy: '#0B1020' };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 256, height: 256 } });
  for (const n of NAMES) {
    const raw = fs.readFileSync(path.join(SRC, `${n}.svg`), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    for (const [cn, c] of Object.entries(COLORS)) {
      const svg = raw.replace(/width="\d+"/, 'width="256"').replace(/height="\d+"/, 'height="256"').replace(/stroke="currentColor"/, `stroke="${c}"`).replace(/stroke-width="[\d.]+"/, 'stroke-width="1.75"');
      await p.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
      await p.locator('svg').screenshot({ path: path.join(OUT, `${n}-${cn}.png`), omitBackground: true });
    }
  }
  // transparent hotspot used for clickable areas
  await p.setContent('<html><body style="margin:0;background:transparent"><div id="d" style="width:8px;height:8px"></div></body></html>');
  await p.locator('#d').screenshot({ path: path.join(OUT, 'hotspot.png'), omitBackground: true });
  await b.close();
  console.log('icons:', NAMES.length * Object.keys(COLORS).length);
})();
