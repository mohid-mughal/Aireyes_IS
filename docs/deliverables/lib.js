// Small document DSL on top of docx-js: content is written as plain arrays of
// blocks, then rendered to .docx (A4, Calibri 11, 1-inch margins).
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, Header, Footer,
  AlignmentType, WidthType, ShadingType, BorderStyle, LevelFormat, PageNumber, HeadingLevel, PageBreak,
  TableLayoutType, VerticalAlign,
} = require('docx');

const IMG = path.join(__dirname, 'img');
const EVI = path.join(__dirname, '..', 'evidence', 'v2');
const TEAL = '0E7C6B';
const INK = '14213D';
const CONTENT_DXA = 9026; // A4 (11906) minus two 1-inch margins
const CONTENT_IN = CONTENT_DXA / 1440;

// ---- block constructors -------------------------------------------------
const h1 = (t, o = {}) => ({ k: 'h1', t, ...o });
const h2 = (t) => ({ k: 'h2', t });
const h3 = (t) => ({ k: 'h3', t });
const p = (t, o = {}) => ({ k: 'p', t, ...o });
const small = (t) => ({ k: 'p', t, size: 18, color: '4A5568', keepNext: true });
const ul = (...items) => ({ k: 'ul', items });
const ol = (...items) => ({ k: 'ol', items });
const table = (head, rows, widths, o = {}) => ({ k: 'table', head, rows, widths, ...o });
const img = (file, widthIn, caption) => ({ k: 'img', file, widthIn, caption });
const img2 = (a, b, caption) => ({ k: 'img2', a, b, caption });
const code = (t, caption) => ({ k: 'code', t, caption });
const pb = () => ({ k: 'pb' });
const note = (t) => ({ k: 'note', t });

// **bold**, `code`, *italic*
function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let last = 0; let m;
  const s = String(text);
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(new TextRun({ text: s.slice(last, m.index), ...base }));
    const tok = m[0];
    if (tok.startsWith('**')) out.push(new TextRun({ text: tok.slice(2, -2), bold: true, ...base }));
    else if (tok.startsWith('`')) out.push(new TextRun({ text: tok.slice(1, -1), font: 'Consolas', size: Math.max(16, (base.size || 22) - 3), ...base, ...(base.font ? {} : {}) }));
    else out.push(new TextRun({ text: tok.slice(1, -1), italics: true, ...base }));
    last = m.index + tok.length;
  }
  if (last < s.length) out.push(new TextRun({ text: s.slice(last), ...base }));
  return out;
}

const border = { style: BorderStyle.SINGLE, size: 4, color: 'C9D3DD' };
const borders = { top: border, bottom: border, left: border, right: border };

function renderTable(b) {
  const total = CONTENT_DXA;
  const sum = b.widths.reduce((a, x) => a + x, 0);
  const w = b.widths.map((x) => Math.floor((x / sum) * total));
  w[w.length - 1] += total - w.reduce((a, x) => a + x, 0);
  const fs2 = b.size || 18;
  const keep = b.rows.length <= 8; // keep short tables on one page
  const cell = (txt, i, head, shade, last) => new TableCell({
    width: { size: w[i], type: WidthType.DXA },
    borders,
    verticalAlign: VerticalAlign.TOP,
    shading: head ? { type: ShadingType.CLEAR, color: 'auto', fill: 'E3F2EF' } : shade ? { type: ShadingType.CLEAR, color: 'auto', fill: 'F7F9FB' } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: String(txt).split('\n').map((line) => new Paragraph({ keepNext: keep && !last, spacing: { before: 0, after: 0, line: 252 }, children: runs(line, { size: fs2, bold: head || undefined, color: head ? INK : undefined }) })),
  });
  const rows = [];
  if (b.head) rows.push(new TableRow({ tableHeader: true, cantSplit: true, children: b.head.map((t, i) => cell(t, i, true)) }));
  b.rows.forEach((r, ri) => rows.push(new TableRow({ cantSplit: true, children: r.map((t, i) => cell(t, i, false, ri % 2 === 1, ri === b.rows.length - 1)) })));
  return new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: w, layout: TableLayoutType.FIXED, rows });
}

function caption(t) {
  return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 160 }, children: runs(t, { size: 18, italics: true, color: '4A5568' }) });
}

function render(blocks) {
  const out = [];
  for (const b of blocks) {
    switch (b.k) {
      case 'h1': out.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: !!b.newPage, children: runs(b.t) })); break;
      case 'h2': out.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(b.t) })); break;
      case 'h3': out.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: runs(b.t) })); break;
      case 'p': out.push(new Paragraph({ keepNext: !!b.keepNext, spacing: { after: 100, line: 264 }, alignment: b.center ? AlignmentType.CENTER : undefined, children: runs(b.t, { size: b.size, color: b.color }) })); break;
      case 'note': out.push(new Paragraph({ spacing: { before: 60, after: 120, line: 264 }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'EEF6F4' }, border: { left: { style: BorderStyle.SINGLE, size: 18, color: TEAL, space: 6 } }, indent: { left: 120, right: 120 }, children: runs(b.t, { size: 20 }) })); break;
      case 'ul': b.items.forEach((t) => out.push(new Paragraph({ numbering: { reference: 'bullets', level: 0 }, spacing: { after: 50, line: 259 }, children: runs(t) }))); break;
      case 'ol': {
        const ref = `num${out.length}`;
        numberingRefs.push(ref);
        b.items.forEach((t) => out.push(new Paragraph({ numbering: { reference: ref, level: 0 }, spacing: { after: 50, line: 259 }, children: runs(t) })));
        break;
      }
      case 'table': out.push(renderTable(b)); if (b.caption) out.push(caption(b.caption)); else out.push(new Paragraph({ spacing: { after: 80 }, children: [] })); break;
      case 'img': {
        const file = fs.existsSync(path.join(IMG, b.file)) ? path.join(IMG, b.file) : path.join(EVI, b.file);
        const data = fs.readFileSync(file);
        const wpx = data.readUInt32BE(16); const hpx = data.readUInt32BE(20);
        const wIn = Math.min(b.widthIn || CONTENT_IN, CONTENT_IN);
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 80, after: 0 }, children: [new ImageRun({ type: 'png', data, transformation: { width: Math.round(wIn * 96), height: Math.round((wIn * 96 * hpx) / wpx) }, altText: { title: b.caption || b.file, description: b.caption || b.file, name: b.file } })] }));
        if (b.caption) out.push(caption(b.caption));
        break;
      }
      case 'img2': {
        const half = Math.floor(CONTENT_DXA / 2);
        const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
        const nb = { top: none, bottom: none, left: none, right: none };
        const cellFor = (f) => {
          const data = fs.readFileSync(fs.existsSync(path.join(IMG, f)) ? path.join(IMG, f) : path.join(EVI, f));
          const wpx = data.readUInt32BE(16); const hpx = data.readUInt32BE(20);
          const wIn = CONTENT_IN / 2 - 0.15;
          return new TableCell({ width: { size: half, type: WidthType.DXA }, borders: nb, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: 'png', data, transformation: { width: Math.round(wIn * 96), height: Math.round((wIn * 96 * hpx) / wpx) }, altText: { title: f, description: f, name: f } })] })] });
        };
        out.push(new Table({ width: { size: half * 2, type: WidthType.DXA }, columnWidths: [half, half], borders: { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } }, rows: [new TableRow({ cantSplit: true, children: [cellFor(b.a), cellFor(b.b)] })] }));
        if (b.caption) out.push(caption(b.caption));
        break;
      }
      case 'code': {
        const lines = b.t.replace(/\n$/, '').split('\n');
        lines.forEach((l, i) => out.push(new Paragraph({
          spacing: { before: i === 0 ? 60 : 0, after: i === lines.length - 1 ? 40 : 0, line: 230 },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F3F5F8' },
          keepNext: i < lines.length - 1,
          indent: { left: 100, right: 100 },
          children: [new TextRun({ text: l || ' ', font: 'Consolas', size: 16, color: '1F2937' })],
        })));
        if (b.caption) out.push(caption(b.caption)); else out.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
        break;
      }
      case 'pb': out.push(new Paragraph({ children: [new PageBreak()] })); break;
      default: throw new Error(`unknown block ${b.k}`);
    }
  }
  return out;
}

let numberingRefs = [];

function cover(meta) {
  const line = (t, o = {}) => new Paragraph({ spacing: { after: o.after ?? 60 }, children: runs(t, { size: o.size || 22, color: o.color, bold: o.bold }) });
  return [
    new Paragraph({ spacing: { after: 40 }, children: [new TextRun({ text: meta.kicker, size: 20, bold: true, color: TEAL, characterSpacing: 20 })] }),
    new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: meta.title, size: 40, bold: true, color: INK })] }),
    new Paragraph({ spacing: { after: 160 }, border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: TEAL, space: 6 } }, children: runs(meta.subtitle, { size: 22, color: '4A5568' }) }),
    line(`**Project:** AirEyes Information Security Project (AirEyes v2, hardened rebuild of Airyze)`, { size: 20 }),
    line(`**Course:** Information Security, BESE-29B, NUST Military College of Signals · **Supervisor:** Dr. Nazia Bibi`, { size: 20 }),
    line(`**Group:** Sabahat ul Hasan, M. Mohid Mughal, Danyal Munib, Ahmed Javed, Ahmad Zaheer`, { size: 20 }),
    line(`**Lead author(s):** ${meta.leads} · **Reviewed by:** all members · **Date:** ${meta.date || '30 November 2026'}`, { size: 20 }),
    line(`**Live system:** https://aireyes-is-web.vercel.app · **Code:** github.com/mohid-mughal/Aireyes_IS`, { size: 20, after: 200 }),
  ];
}

async function build(meta, blocks, outFile) {
  numberingRefs = [];
  const body = render(blocks);
  const doc = new Document({
    creator: 'AirEyes IS group (BESE-29B)',
    title: `${meta.kicker}: ${meta.title}`,
    description: meta.subtitle,
    styles: {
      default: { document: { run: { font: 'Calibri', size: 22 } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: 'Calibri', size: 30, bold: true, color: INK }, paragraph: { spacing: { before: 280, after: 120 }, keepNext: true, keepLines: true, outlineLevel: 0 } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: 'Calibri', size: 25, bold: true, color: TEAL }, paragraph: { spacing: { before: 220, after: 90 }, keepNext: true, keepLines: true, outlineLevel: 1 } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: 'Calibri', size: 22, bold: true, color: INK }, paragraph: { spacing: { before: 160, after: 60 }, keepNext: true, keepLines: true, outlineLevel: 2 } },
      ],
    },
    numbering: {
      config: [
        { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } }] },
        ...numberingRefs.map((reference) => ({ reference, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 280 } } } }] })),
      ],
    },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1300, left: 1440, right: 1440, header: 600, footer: 560 } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `AirEyes Information Security Project · ${meta.kicker}`, size: 16, color: '718096' })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: ['Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES], size: 16, color: '718096' })] })] }) },
      children: [...cover(meta), ...body],
    }],
  });
  fs.writeFileSync(outFile, await Packer.toBuffer(doc));
}

module.exports = { img2, h1, h2, h3, p, small, ul, ol, table, img, code, pb, note, build };
