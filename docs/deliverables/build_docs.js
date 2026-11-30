// Builds Deliverables 1-6 as Word (.docx) and PDF.
//   node docs/deliverables/build_docs.js
// Output: docs/deliverables/out/Word/*.docx and out/PDF/*.pdf (PDF via LibreOffice).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { build } = require('./lib');
const C = require('./content');

const OUT = path.join(__dirname, 'out');
const WORD = path.join(OUT, 'Word');
const PDF = path.join(OUT, 'PDF');
[WORD, PDF].forEach((d) => fs.mkdirSync(d, { recursive: true }));

const files = [
  ['D1_System_Description_Assets_CIA', C.D1],
  ['D2_Threats_Vulnerabilities_Risk_Assessment', C.D2],
  ['D3_Security_Model_and_Limitations', C.D3],
  ['D4_Proposed_Security_Solution', C.D4],
  ['D5_Technical_Demonstration', C.D5],
  ['D6_Final_Report', C.D6],
];

(async () => {
  const only = process.argv[2];
  for (const [name, d] of files) {
    if (only && !name.startsWith(only)) continue;
    const docx = path.join(WORD, `AirEyes_${name}.docx`);
    // eslint-disable-next-line no-await-in-loop
    await build(d.meta, d.blocks, docx);
    execFileSync('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', PDF, docx], { stdio: 'ignore' });
    const pages = execFileSync('pdfinfo', [path.join(PDF, `AirEyes_${name}.pdf`)]).toString().match(/Pages:\s+(\d+)/)[1];
    console.log(`${name}: ${pages} pages`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
