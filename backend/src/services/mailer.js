/**
 * Outbound e-mail (SMTP over TLS with certificate verification).
 * All dynamic values are HTML-escaped. Bodies never contain health data,
 * passwords or tokens other than one-time codes/links meant for the recipient.
 * In test / mock mode messages are kept in memory (used by the test suite).
 */
const nodemailer = require('nodemailer');
const config = require('../config');

const outbox = []; // mock mode only
let transporter;

function getTransport() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.mail.host,
      port: config.mail.port,
      secure: config.mail.port === 465,
      requireTLS: config.mail.port !== 465,
      auth: { user: config.mail.user, pass: config.mail.pass },
      tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transporter;
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function layout(title, paragraphs, code) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 12px">${esc(p)}</p>`).join('');
  const codeBlock = code ? `<p style="font-size:28px;letter-spacing:6px;font-weight:700;margin:16px 0">${esc(code)}</p>` : '';
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#14213d;max-width:560px;margin:auto">
  <h2 style="color:#0e7c6b">${esc(title)}</h2>${body}${codeBlock}
  <p style="color:#6b7785;font-size:12px">AirEyes never asks for your password by e-mail. If you did not request this, you can ignore it or secure your account from Settings &gt; Security.</p>
  </body></html>`;
}

async function send({ to, subject, title, paragraphs, code }) {
  const html = layout(title || subject, paragraphs || [], code);
  const text = [...(paragraphs || []), code ? `Code: ${code}` : ''].join('\n\n');
  if (config.mail.mock || !config.mail.user) {
    outbox.push({ to, subject, text });
    if (outbox.length > 200) outbox.shift();
    return { mocked: true };
  }
  try {
    await getTransport().sendMail({ from: `AirEyes <${config.mail.from}>`, to, subject, html, text });
    return { sent: true };
  } catch (err) {
    console.error('[mail] send failed', err.code || err.message);
    return { sent: false };
  }
}

module.exports = { send, outbox, esc };
