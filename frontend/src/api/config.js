/**
 * Central API configuration (Aireyes)
 *
 * - API_BASE comes from the VITE_API_URL build variable instead of being
 *   hard-coded to http://localhost:5000 in every file.
 * - Every axios request and every authFetch() call to the API automatically
 *   carries the JWT issued at login as `Authorization: Bearer <token>`.
 * - A 401 from the API clears the stale session.
 */
import axios from 'axios';

export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

const TOKEN_KEY = 'token';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

function isApiUrl(url) {
  return typeof url === 'string' && (url.startsWith(API_BASE) || url.startsWith('/'));
}

function clearSessionOn401(status, url) {
  if (status === 401 && isApiUrl(url) && !String(url).includes('/auth/login')) {
    setToken(null);
    try { localStorage.removeItem('user'); } catch { /* ignore */ }
  }
}

axios.interceptors.request.use((config) => {
  const token = getToken();
  if (token && isApiUrl(config.url)) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

axios.interceptors.response.use(
  (res) => res,
  (error) => {
    clearSessionOn401(error?.response?.status, error?.config?.url);
    return Promise.reject(error);
  }
);

/** fetch() wrapper that adds the bearer token for API calls. */
export async function authFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getToken();
  if (token && isApiUrl(url)) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...options, headers });
  clearSessionOn401(res.status, url);
  return res;
}
