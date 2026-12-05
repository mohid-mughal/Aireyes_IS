// Small document builder on top of docx-js. Content is written as plain arrays
// of blocks and rendered to .docx: A4, Calibri 11, 1 inch margins, two colours
// (dark blue headings, black text) and plain black table lines.
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, Header, Footer,
  AlignmentType, WidthType, ShadingType, BorderStyle, LevelFormat, PageNumber, HeadingLevel, PageBreak,
  TableLayoutType, VerticalAlign,
} = require('docx');

const IMG = path.join(__dirname, 'img');
const EVI = path.join(__dirname, '..', 'evidence', 'v2');
const HEAD = '1F3864'; // headings (dark blue)
const INK = '000000'; // body text
const GREY = '595959'; // header and footer only
const CONTENT_DXA = 9026; // A4 width (11906) minus two 1 inch margins
const CONTENT_IN = CONTENT_DXA / 1440;

// ---- full forms of technical terms -------------------------------------
// The first time a term appears in body text, its full form is added in
// brackets, for example "RLS (Row Level Security)".
const GLOSSARY = {
  'AES-256-GCM': 'Advanced Encryption Standard with a 256 bit key in Galois Counter Mode',
  'SHA-256': 'Secure Hash Algorithm, 256 bit',
  AI: 'Artificial Intelligence',
  API: 'Application Programming Interface',
  AQI: 'Air Quality Index',
  ASVS: 'Application Security Verification Standard',
  CI: 'Continuous Integration',
  CIA: 'Confidentiality, Integrity and Availability',
  CORS: 'Cross Origin Resource Sharing',
  CSP: 'Content Security Policy',
  CSRF: 'Cross Site Request Forgery',
  DDoS: 'Distributed Denial of Service',
  HMAC: 'Hash based Message Authentication Code',
  HSM: 'Hardware Security Module',
  HSTS: 'HTTP Strict Transport Security',
  HTTP: 'HyperText Transfer Protocol',
  HTTPS: 'HyperText Transfer Protocol Secure',
  IDOR: 'Insecure Direct Object Reference',
  IDPS: 'Intrusion Detection and Prevention System',
  IDS: 'Intrusion Detection System',
  IP: 'Internet Protocol',
  JWT: 'JSON Web Token',
  KMS: 'Key Management Service',
  LLM: 'Large Language Model',
  MFA: 'Multi Factor Authentication',
  NIST: 'National Institute of Standards and Technology',
  OTP: 'One Time Password',
  OWASP: 'Open Worldwide Application Security Project',
  PDF: 'Portable Document Format',
  PMDC: 'Pakistan Medical and Dental Council',
  PWA: 'Progressive Web App',
  RBAC: 'Role Based Access Control',
  RLS: 'Row Level Security',
  SDD: 'Software Design Description',
  SMTP: 'Simple Mail Transfer Protocol',
  SQL: 'Structured Query Language',
  SRS: 'Software Requirements Specification',
  SSTI: 'Server Side Template Injection',
  STRIDE: 'Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege',
  TLS: 'Transport Layer Security',
  TOTP: 'Time based One Time Password',
  UML: 'Unified Modeling Language',
  WAF: 'Web Application Firewall',
  XSS: 'Cross Site Scripting',
};
const GKEYS = Object.keys(GLOSSARY).sort((a, b) => b.length - a.length);
const GRE = new RegExp(`(?<![A-Za-z0-9_/.])(${GKEYS.map((k) => k.replace(/[-.]/g, '\\$&')).join('|')})(?![A-Za-z0-9_])`, 'g');
let seen = new Set();
function expand(s) {
  return s.replace(GRE, (m, k, off, all) => {
    if (seen.has(k)) return m;
    seen.add(k);
    if (all[off - 1] === '(' || all.slice(off + m.length, off + m.length + 2) === ' (') return m;
    return `${m} (${GLOSSARY[k]})`;
  });
}

// ---- block constructors -------------------------------------------------
const h1 = (t, o = {}) => ({ k: 'h1', t, ...o });
const h2 = (t) => ({ k: 'h2', t });
const h3 = (t) => ({ k: 'h3', t });
const p = (t, o = {}) => ({ k: 'p', t, ...o });
const small = (t) => ({ k: 'p', t, italic: true, keepNext: true, noExpand: true });
const ul = (...items) => ({ k: 'ul', items });
const ol = (...items) => ({ k: 'ol', items });
const table = (head, rows, widths, o = {}) => ({ k: 'table', head, rows, widths, ...o });
const img = (file, widthIn, caption) => ({ k: 'img', file, widthIn, caption });
const img2 = (a, b, caption) => ({ k: 'img2', a, b, caption });
const code = (t, caption) => ({ k: 'code', t, caption });
const pb = () => ({ k: 'pb' });
const note = (t) => ({ k: 'note', t });

// **bold**, `code`, *italic*. Full forms are added to plain and bold text.
function runs(text, base = {}, doExpand = false) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let last = 0; let m;
  const s = String(text);
  const ex = (t) => (doExpand ? expand(t) : t);
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(new TextRun({ text: ex(s.slice(last, m.index)), ...base }));
    const tok = m[0];
    if (tok.startsWith('**')) out.push(new TextRun({ text: ex(tok.slice(2, -2)), ...base, bold: true }));
    else if (tok.startsWith('`')) out.push(new TextRun({ text: tok.slice(1, -1), ...base, font: 'Consolas', size: Math.max(16, (base.size || 22) - 2) }));
    else out.push(new TextRun({ text: ex(tok.slice(1, -1)), ...base, italics: true }));
    last = m.index + tok.length;
  }
  if (last < s.length) out.push(new TextRun({ text: ex(s.slice(last)), ...base }));
  return out;
}

const line = { style: BorderStyle.SINGLE, size: 4, color: INK };
const borders = { top: line, bottom: line, left: line, right: line };
let figNo = 0; let tabNo = 0;

function renderTable(b) {
  const total = CONTENT_DXA;
  const sum = b.widths.reduce((a, x) => a + x, 0);
  const w = b.widths.map((x) => Math.floor((x / sum) * total));
  w[w.length - 1] += total - w.reduce((a, x) => a + x, 0);
  const fs2 = b.size || 20;
  const keep = !b.split && b.rows.length <= 8; // keep short tables on one page
  const cell = (txt, i, head, last, ri) => new TableCell({
    width: { size: w[i], type: WidthType.DXA },
    borders,
    verticalAlign: b.center ? VerticalAlign.CENTER : VerticalAlign.TOP,
    shading: head ? { type: ShadingType.CLEAR, color: 'auto', fill: 'E7E6E6' } : (b.shade && !head && b.shade(ri, i)) ? { type: ShadingType.CLEAR, color: 'auto', fill: b.shade(ri, i) } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: String(txt).split('\n').map((ln) => new Paragraph({ alignment: b.center ? AlignmentType.CENTER : AlignmentType.LEFT, keepNext: keep && !last, spacing: { before: 0, after: 0, line: 252 }, children: runs(ln, { size: fs2, bold: head || undefined, color: INK }, !head && !b.noExpand) })),
  });
  const rows = [];
  if (b.head) rows.push(new TableRow({ tableHeader: true, cantSplit: true, children: b.head.map((t, i) => cell(t, i, true)) }));
  b.rows.forEach((r, ri) => rows.push(new TableRow({ cantSplit: true, children: r.map((t, i) => cell(t, i, false, ri === b.rows.length - 1, ri)) })));
  return new Table({ width: { size: total, type: WidthType.DXA }, columnWidths: w, layout: TableLayoutType.FIXED, rows });
}

function caption(kind, t) {
  const n = kind === 'Figure' ? ++figNo : ++tabNo;
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    keepNext: kind === 'Table',
    spacing: kind === 'Table' ? { before: 160, after: 80 } : { before: 80, after: 200 },
    children: [new TextRun({ text: `${kind} ${n}. `, bold: true, size: 20, color: INK }), ...runs(t, { size: 20, color: INK })],
  });
}

function render(blocks) {
  const out = [];
  for (const b of blocks) {
    switch (b.k) {
      case 'h1': out.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: !!b.newPage, children: runs(b.t) })); break;
      case 'h2': out.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(b.t) })); break;
      case 'h3': out.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: runs(b.t) })); break;
      case 'p': out.push(new Paragraph({ keepNext: !!b.keepNext, spacing: { after: 140, line: 276 }, alignment: b.center ? AlignmentType.CENTER : AlignmentType.JUSTIFIED, children: runs(b.t, { size: b.size, italics: b.italic || undefined, color: INK }, !b.noExpand) })); break;
      case 'note': out.push(new Paragraph({ spacing: { before: 100, after: 180, line: 276 }, border: { top: { ...line, space: 6 }, bottom: { ...line, space: 6 }, left: { ...line, space: 8 }, right: { ...line, space: 8 } }, indent: { left: 200, right: 200 }, children: runs(b.t, { color: INK }, true) })); break;
      case 'ul': b.items.forEach((t, i) => out.push(new Paragraph({ numbering: { reference: 'bullets', level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { after: i === b.items.length - 1 ? 140 : 70, line: 276 }, children: runs(t, { color: INK }, true) }))); break;
      case 'ol': {
        const ref = `num${numberingRefs.length}`;
        numberingRefs.push(ref);
        b.items.forEach((t, i) => out.push(new Paragraph({ numbering: { reference: ref, level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { after: i === b.items.length - 1 ? 140 : 70, line: 276 }, children: runs(t, { color: INK }, true) })));
        break;
      }
      case 'table':
        if (b.caption) out.push(caption('Table', b.caption));
        out.push(renderTable(b));
        out.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
        break;
      case 'img': {
        const file = fs.existsSync(path.join(IMG, b.file)) ? path.join(IMG, b.file) : path.join(EVI, b.file);
        const data = fs.readFileSync(file);
        const wpx = data.readUInt32BE(16); const hpx = data.readUInt32BE(20);
        const wIn = Math.min(b.widthIn || CONTENT_IN, CONTENT_IN);
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 160, after: 0 }, children: [new ImageRun({ type: 'png', data, transformation: { width: Math.round(wIn * 96), height: Math.round((wIn * 96 * hpx) / wpx) }, altText: { title: b.caption || b.file, description: b.caption || b.file, name: b.file } })] }));
        if (b.caption) out.push(caption('Figure', b.caption));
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
        out.push(new Table({ width: { size: half * 2, type: WidthType.DXA }, columnWidths: [half, half], borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none }, rows: [new TableRow({ cantSplit: true, children: [cellFor(b.a), cellFor(b.b)] })] }));
        if (b.caption) out.push(caption('Figure', b.caption));
        break;
      }
      case 'code': {
        const lines = b.t.replace(/\n$/, '').split('\n');
        lines.forEach((l, i) => out.push(new Paragraph({
          spacing: { before: i === 0 ? 80 : 0, after: i === lines.length - 1 ? 80 : 0, line: 240 },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F2F2F2' },
          keepNext: i < lines.length - 1 || !!b.caption,
          indent: { left: 120, right: 120 },
          children: [new TextRun({ text: l || ' ', font: 'Consolas', size: 17, color: INK })],
        })));
        if (b.caption) out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 200 }, children: runs(b.caption, { size: 20, italics: true, color: INK }) }));
        else out.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
        break;
      }
      case 'pb': out.push(new Paragraph({ children: [new PageBreak()] })); break;
      default: throw new Error(`unknown block ${b.k}`);
    }
  }
  return out;
}

let numberingRefs = [];

const MEMBERS = ['M. Mohid Mughal', 'Sabahat ul Hasan', 'Ahmed Javed', 'Daniyal Munib', 'Ahmed Zaheer'];

// Title page: centred, plain, in the style of a university submission.
function cover(meta) {
  const c = (t, o = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: o.before || 0, after: o.after ?? 80 }, children: [new TextRun({ text: t, size: o.size || 24, bold: o.bold, italics: o.italic, color: o.color || INK })] });
  const nb = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const memberTable = new Table({
    width: { size: 5400, type: WidthType.DXA },
    columnWidths: [5400],
    alignment: AlignmentType.CENTER,
    borders: { top: nb, bottom: nb, left: nb, right: nb, insideHorizontal: nb, insideVertical: nb },
    rows: MEMBERS.map((m) => new TableRow({ children: [new TableCell({ width: { size: 5400, type: WidthType.DXA }, borders: { top: nb, bottom: nb, left: nb, right: nb }, children: [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [new TextRun({ text: m, size: 24 })] })] })] })),
  });
  return [
    c('National University of Sciences and Technology (NUST)', { size: 28, bold: true, before: 600 }),
    c('Military College of Signals', { size: 26, after: 60 }),
    c('Department of Software Engineering', { size: 24, after: 600 }),
    c('Information Security (BESE 29B)', { size: 24, after: 40 }),
    c('AirEyes Information Security Project', { size: 24, italic: true, after: 900 }),
    c(meta.kicker.toUpperCase(), { size: 26, bold: true, color: HEAD, after: 120 }),
    c(meta.title, { size: 40, bold: true, color: HEAD, after: 200 }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 900 }, indent: { left: 720, right: 720 }, children: [new TextRun({ text: meta.subtitle, size: 24, italics: true })] }),
    c('Submitted by', { size: 24, bold: true, after: 120 }),
    memberTable,
    c('Submitted to', { size: 24, bold: true, before: 360, after: 80 }),
    c('Lecturer Hira Khan', { size: 24, after: 600 }),
    c(meta.date || '5 December 2026', { size: 24, after: 0 }),
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: 'Lead authors: ', bold: true }), new TextRun({ text: meta.leads }), new TextRun({ text: meta.leads.includes('all members') ? '.' : '. All members reviewed this document.' })] }),
  ];
}

async function build(meta, blocks, outFile) {
  numberingRefs = []; seen = new Set(); figNo = 0; tabNo = 0;
  const body = render(blocks);
  const doc = new Document({
    creator: 'AirEyes IS group (BESE 29B)',
    title: `${meta.kicker}: ${meta.title}`,
    description: meta.subtitle,
    styles: {
      default: { document: { run: { font: 'Calibri', size: 22, color: INK } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: 'Calibri', size: 30, bold: true, color: HEAD }, paragraph: { spacing: { before: 360, after: 160 }, keepNext: true, keepLines: true, outlineLevel: 0 } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: 'Calibri', size: 26, bold: true, color: HEAD }, paragraph: { spacing: { before: 280, after: 120 }, keepNext: true, keepLines: true, outlineLevel: 1 } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: 'Calibri', size: 23, bold: true, color: HEAD }, paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, keepLines: true, outlineLevel: 2 } },
      ],
    },
    numbering: {
      config: [
        { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 260 } } } }] },
        ...numberingRefs.map((reference) => ({ reference, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 300 } } } }] })),
      ],
    },
    sections: [{
      properties: { titlePage: true, page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1300, left: 1440, right: 1440, header: 600, footer: 560 } } },
      headers: {
        first: new Header({ children: [new Paragraph({ children: [] })] }),
        default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: GREY, space: 4 } }, children: [new TextRun({ text: `AirEyes Information Security Project, ${meta.kicker}`, size: 17, color: GREY })] })] }),
      },
      footers: {
        first: new Footer({ children: [new Paragraph({ children: [] })] }),
        default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Page ', size: 17, color: GREY }), new TextRun({ children: [PageNumber.CURRENT], size: 17, color: GREY }), new TextRun({ text: ' of ', size: 17, color: GREY }), new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 17, color: GREY })] })] }),
      },
      children: [...cover(meta), ...body],
    }],
  });
  fs.writeFileSync(outFile, await Packer.toBuffer(doc));
}

module.exports = { img2, h1, h2, h3, p, small, ul, ol, table, img, code, pb, note, build, GLOSSARY };
