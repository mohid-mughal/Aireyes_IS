/**
 * Secure file handling (SRS 3.4.3; SDD 5.5.7 "file type and size checks").
 * - Size limit, allow-list of types checked by MAGIC BYTES (not by the
 *   client-supplied name or MIME type).
 * - JPEG metadata (EXIF incl. GPS position) is stripped so photos cannot
 *   reveal where a reporter lives (FR-10.18).
 * - Stored AES-256-GCM encrypted; served only through authorised endpoints
 *   with nosniff and a strict content type.
 */
const crypto = require('crypto');
const { HttpError } = require('../security/middleware');

const MAGIC = [
  { mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', test: (b) => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'application/pdf', test: (b) => b.slice(0, 5).toString('latin1') === '%PDF-' },
];

function detect(buf) {
  const m = MAGIC.find((x) => x.test(buf));
  return m ? m.mime : null;
}

/** Remove APP1..APP15 (EXIF/XMP/IPTC) and COM segments from a JPEG. */
function stripJpegMetadata(buf) {
  if (!(buf[0] === 0xff && buf[1] === 0xd8)) return buf;
  const parts = [buf.slice(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return buf; // malformed; keep original rather than corrupt
    const marker = buf[i + 1];
    if (marker === 0xda) { parts.push(buf.slice(i)); return Buffer.concat(parts); } // start of scan
    const len = buf.readUInt16BE(i + 2);
    const seg = buf.slice(i, i + 2 + len);
    const isMeta = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMeta) parts.push(seg);
    i += 2 + len;
  }
  return Buffer.concat(parts);
}

/** Remove ancillary text chunks (tEXt, iTXt, zTXt, eXIf) from a PNG. */
function stripPngMetadata(buf) {
  const out = [buf.slice(0, 8)];
  let i = 8;
  while (i + 8 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.slice(i + 4, i + 8).toString('latin1');
    const chunk = buf.slice(i, i + 12 + len);
    if (!['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME'].includes(type)) out.push(chunk);
    i += 12 + len;
    if (type === 'IEND') break;
  }
  return Buffer.concat(out);
}

/**
 * @param {string} base64
 * @param {{allowed:string[], maxBytes:number}} opts
 */
function acceptUpload(base64, { allowed, maxBytes }) {
  if (typeof base64 !== 'string' || !/^[A-Za-z0-9+/=\s]+$/.test(base64)) throw new HttpError(422, 'BAD_FILE', 'The file could not be read');
  const buf = Buffer.from(base64, 'base64');
  if (!buf.length || buf.length > maxBytes) throw new HttpError(413, 'FILE_TOO_LARGE', `Files must be under ${Math.round(maxBytes / 1024 / 1024)} MB`);
  const mime = detect(buf);
  if (!mime || !allowed.includes(mime)) throw new HttpError(415, 'BAD_FILE_TYPE', `Allowed types: ${allowed.join(', ')}`);
  let clean = buf;
  if (mime === 'image/jpeg') clean = stripJpegMetadata(buf);
  if (mime === 'image/png') clean = stripPngMetadata(buf);
  if (mime === 'application/pdf' && /\/(JavaScript|JS|Launch|EmbeddedFile)\b/.test(buf.toString('latin1'))) {
    throw new HttpError(415, 'BAD_FILE_TYPE', 'PDFs with scripts or embedded files are not accepted');
  }
  return { buf: clean, mime, sha256: crypto.createHash('sha256').update(clean).digest('hex') };
}

module.exports = { acceptUpload, detect, stripJpegMetadata, stripPngMetadata };
