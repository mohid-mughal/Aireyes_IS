const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const totp = require('/home/user/aireyes_is/backend/src/security/totp');
const OUT = '/home/user/aireyes_is/docs/evidence/v2';
const BASE = 'http://localhost:5050';
const T = Date.now();
const PW = 'Clean-Air-Walks-2026';
const NEWPW = 'Fresh-Mountain-Breeze-77';
const box = async (page, to) => { const b = await (await page.request.get(`${BASE}/__outbox`)).json(); const m = b.reverse().find((x) => x.to === to && /Code: (\d{6})/.test(x.text)); return m && /Code: (\d{6})/.exec(m.text)[1]; };
let step = 30_000;

async function signIn(page, email, pw, secret) {
  await page.goto(`${BASE}/signin`);
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(pw);
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (secret) {
    await page.waitForSelector('text=Two-step verification');
    step += 30_000;
    await page.getByLabel('6-digit code').fill(totp.totp(secret, Date.now() + step));
    await page.getByRole('button', { name: 'Verify and sign in' }).click();
  }
  await page.waitForFunction(() => document.querySelector('nav[aria-label=Main]') || document.body.innerText.includes('change your password'), null, { timeout: 15000 });
}
async function register(page, email, name, type) {
  await page.goto(`${BASE}/register`);
  if (type) await page.getByRole('radio', { name: type === 'DOCTOR' ? /Doctor/ : /Patient/ }).click();
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.locator('input[type=password]').fill(PW);
  await page.locator('input[type=checkbox]').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/verify/);
  await page.getByLabel('Code').fill(await box(page, email));
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.waitForURL(/signin/);
}
async function enableMfa(page) {
  await page.goto(`${BASE}/security`);
  await page.getByRole('button', { name: 'Set up' }).click();
  await page.waitForSelector('img[alt="QR code"]');
  const secret = (await page.locator('code').first().innerText()).replace(/\s/g, '');
  await page.getByLabel('Code from the app').fill(totp.totp(secret));
  await page.getByRole('button', { name: 'Turn on' }).click();
  await page.waitForSelector('text=Save your recovery codes');
  await page.getByRole('button', { name: 'I have saved them' }).click();
  return secret;
}

(async () => {
  const b = await chromium.launch();
  const mk = async () => (await b.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' })).newPage();
  const errors = [];
  const admin = await mk(); const doc = await mk(); const pat = await mk();
  for (const p of [admin, doc, pat]) p.on('pageerror', (e) => errors.push(String(e)));
  const shot = (p, n, full = false) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: full });

  // ---- bootstrap administrator (CLI only; no API path to become admin)
  const aEmail = `admin.${T}@example.test`;
  execFileSync('node', ['-e', "require('/home/user/aireyes_is/backend/test/env.js'); require('/home/user/aireyes_is/backend/scripts/create-admin.js')"], { env: { ...process.env, ADMIN_EMAIL: aEmail, ADMIN_NAME: 'AirEyes Admin', ADMIN_PASSWORD: 'Bootstrap-Only-Pass-91' }, stdio: 'inherit' });
  await signIn(admin, aEmail, 'Bootstrap-Only-Pass-91');
  await shot(admin, '13-admin-forced-password-change');
  await admin.getByLabel('Current password').fill('Bootstrap-Only-Pass-91');
  await admin.locator('input[autocomplete=new-password]').fill(NEWPW);
  await admin.getByRole('button', { name: 'Change password' }).click();
  await admin.waitForURL(/signin/);
  await signIn(admin, aEmail, NEWPW);
  await admin.goto(`${BASE}/admin`);
  await admin.waitForTimeout(800);
  await shot(admin, '14-admin-blocked-until-mfa');
  const aSecret = await enableMfa(admin);

  // ---- doctor registers, sets MFA, applies
  const dEmail = `dr.qureshi.${T}@example.test`;
  await register(doc, dEmail, 'Ayaan Qureshi', 'DOCTOR');
  await signIn(doc, dEmail, PW);
  const dSecret = await enableMfa(doc);
  await doc.goto(`${BASE}/doctor`);
  await doc.waitForSelector('text=Verification:');
  await shot(doc, '15-doctor-gated-until-verified');
  await doc.goto(`${BASE}/doctor/application`);
  const fill = async (label, v) => doc.getByLabel(label).fill(v);
  await fill('Full name (as registered)', 'Dr Ayaan Qureshi'); await fill('Qualifications', 'MBBS, FCPS (Pulmonology)'); await fill('Specialty', 'Pulmonology');
  await fill('Licence / registration number', `PMDC-${T % 100000}-P`); await fill('Registration authority', 'PMDC'); await fill('Hospital / affiliation', 'PIMS Islamabad');
  await fill('Clinic address', 'Chest Clinic, G-8 Markaz, Islamabad'); await fill('Clinic phone', '+92 51 9261170');
  await doc.getByRole('button', { name: 'Submit for review' }).click();
  await doc.waitForSelector('text=Status: pending');
  require('fs').writeFileSync('/tmp/claude-0/-home-user/76836c60-9130-5efa-84dd-fe8831714c2f/scratchpad/licence.pdf', '%PDF-1.4\n1 0 obj<< /Type /Catalog >>endobj\ntrailer<<>>\n%%EOF');
  await doc.locator('input[type=file]').setInputFiles('/tmp/claude-0/-home-user/76836c60-9130-5efa-84dd-fe8831714c2f/scratchpad/licence.pdf');
  await doc.getByRole('button', { name: 'Upload' }).click();
  await doc.waitForSelector('text=application/pdf');
  await shot(doc, '16-doctor-application', true);

  // ---- admin verifies
  await admin.goto(`${BASE}/admin/doctors`);
  await admin.waitForSelector('text=Dr Ayaan Qureshi');
  const sec = admin.locator('section').filter({ hasText: `PMDC-${T % 100000}-P` }).last();
  await sec.scrollIntoViewIfNeeded();
  await sec.getByPlaceholder('Reason / evidence checked (required)').fill('Licence checked on PMDC public register; name and specialty match.');
  await sec.screenshot({ path: `${OUT}/17-admin-doctor-verification.png` });
  await sec.getByRole('button', { name: 'Approve' }).click();
  await admin.waitForSelector('text=Doctor verified');

  // ---- patient links with doctor
  const pEmail = `ayesha.${T}@example.test`;
  await register(pat, pEmail, 'Ayesha Khan');
  await signIn(pat, pEmail, PW);
  await pat.goto(`${BASE}/journal`);
  for (const t of ['Coughing after walking past roadside waste burning', 'Tight chest in the evening, used reliever once']) {
    await pat.getByLabel('What happened?').fill(t); await pat.getByRole('button', { name: 'Add entry' }).click(); await pat.waitForTimeout(600);
  }
  await pat.goto(`${BASE}/doctors`);
  await pat.getByRole('button', { name: 'Create link code' }).click();
  await pat.waitForSelector('.font-mono');
  const linkCode = await pat.locator('.font-mono').first().innerText();
  await doc.goto(`${BASE}/doctor`);
  await doc.getByLabel("Patient's link code").fill(linkCode);
  await doc.getByRole('button', { name: 'Send request' }).click();
  await doc.waitForSelector('text=Request sent');
  await pat.goto(`${BASE}/doctors`);
  await pat.waitForTimeout(1500); await shot(pat, 'debug', true);
  await pat.waitForSelector('text=wants to connect');
  await pat.getByRole('checkbox', { name: 'Consultation reports I share' }).click();
  await shot(pat, '18-patient-approve-scope', true);
  await pat.getByRole('button', { name: 'Approve', exact: true }).click();
  await pat.waitForSelector('text=Doctors with access');
  await pat.waitForTimeout(600);
  await doc.goto(`${BASE}/doctor`);
  await doc.getByRole('link', { name: 'Ayesha Khan' }).click();
  await doc.waitForSelector('text=Read-only view');
  await shot(doc, '19-doctor-scoped-patient-view', true);

  // ---- report preview + share
  await pat.goto(`${BASE}/reports`);
  await pat.getByRole('button', { name: 'Preview' }).click();
  await pat.waitForSelector('text=Check what the doctor will see');
  await pat.getByLabel('Doctor').selectOption({ label: 'Dr Ayaan Qureshi' });
  await shot(pat, '20-report-preview-and-share', true);
  await pat.getByRole('button', { name: 'Share read-only' }).click();
  await pat.waitForSelector('text=Shared for');
  await doc.goto(`${BASE}/doctor/reports`);
  await doc.getByRole('link').filter({ hasText: '–' }).first().click();
  await doc.waitForSelector('text=Integrity (SHA-256) verified');
  await shot(doc, '21-doctor-reads-shared-report', true);

  // ---- admin monitoring
  await admin.goto(`${BASE}/admin`);
  await admin.waitForSelector('text=Hash chain intact');
  await shot(admin, '22-admin-overview-audit-integrity', true);
  await admin.goto(`${BASE}/admin/events`);
  await admin.waitForTimeout(800);
  await shot(admin, '23-admin-security-events');
  await admin.goto(`${BASE}/admin/audit`);
  await admin.waitForTimeout(800);
  await shot(admin, '24-admin-audit-log');
  console.log(JSON.stringify({ errors, aSecret: !!aSecret, dSecret: !!dSecret }));
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
