/**
 * API client.
 * - The access token (15 min JWT) lives only in memory, never in localStorage,
 *   so an XSS payload cannot lift a long-lived credential from storage.
 * - The refresh token is an HttpOnly, SameSite=Strict cookie the script cannot
 *   read; refreshing needs the double-submit CSRF token in a header.
 * - On 401 the client refreshes once and retries; if that fails the user is
 *   signed out.
 */
import { demoRequest, isDemo } from './demo';

let accessToken = null;
let onSignedOut = () => {};
let refreshing = null;

export class ApiError extends Error {
  constructor(status, body) {
    const e = (body && body.error) || {};
    super(e.message || `Request failed (${status})`);
    this.status = status; this.code = e.code || 'ERROR'; this.extra = e; this.requestId = e.requestId;
  }
}

export const setAccessToken = (t) => { accessToken = t; };
export const hasAccessToken = () => !!accessToken;
/** A refresh can only succeed when the double-submit CSRF cookie exists; skip the call (and its 403) otherwise. */
export const mayHaveSession = () => !!csrfToken();
export const setSignedOutHandler = (fn) => { onSignedOut = fn; };

function csrfToken() {
  const m = document.cookie.match(/(?:^|;\s*)(?:__Host-)?aireyes_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

async function raw(method, path, body, { auth = true, headers = {} } = {}) {
  const h = { Accept: 'application/json', ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (auth && accessToken) h.Authorization = `Bearer ${accessToken}`;
  return fetch(`/v1${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin', cache: 'no-store' });
}

export async function refresh() {
  if (!refreshing) {
    refreshing = (async () => {
      const r = await raw('POST', '/auth/refresh', undefined, { auth: false, headers: { 'X-CSRF-Token': csrfToken() } });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) { accessToken = null; throw new ApiError(r.status, b); }
      accessToken = b.accessToken;
      return b;
    })().finally(() => { setTimeout(() => { refreshing = null; }, 0); });
  }
  return refreshing;
}

export async function request(method, path, body, opts = {}) {
  if (isDemo()) {
    // prototype mode: sample data, no server call (see lib/demo.js)
    try { return await demoRequest(method, path, body); } catch (e) { throw new ApiError(e.status || 400, { error: { message: e.message, code: e.code } }); }
  }
  let r = await raw(method, path, body, opts);
  if (r.status === 401 && opts.auth !== false && !opts.noRetry) {
    try { await refresh(); r = await raw(method, path, body, opts); } catch (e) { onSignedOut(e); throw e; }
  }
  if (opts.blob) {
    if (!r.ok) throw new ApiError(r.status, await r.json().catch(() => ({})));
    return { blob: await r.blob(), filename: (/filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '') || [])[1] };
  }
  const b = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && opts.auth !== false) onSignedOut(new ApiError(r.status, b));
    throw new ApiError(r.status, b);
  }
  return b;
}

export const api = {
  get: (p, o) => request('GET', p, undefined, o),
  post: (p, b, o) => request('POST', p, b ?? {}, o),
  put: (p, b, o) => request('PUT', p, b ?? {}, o),
  patch: (p, b, o) => request('PATCH', p, b ?? {}, o),
  del: (p, b, o) => request('DELETE', p, b, o),
  csrfPost: (p, b) => request('POST', p, b ?? {}, { headers: { 'X-CSRF-Token': csrfToken() } }),
};

/** Download a protected file (CSV, PDF, JSON export) without exposing the token in a URL. */
export async function download(path, fallbackName) {
  const { blob, filename } = await request('GET', path, undefined, { blob: true });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename || fallbackName; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const qs = (o) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};
