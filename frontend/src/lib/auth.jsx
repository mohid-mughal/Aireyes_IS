import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEMO_USER, endDemo, isDemo } from './demo';
import { api, mayHaveSession, refresh, setAccessToken, setSignedOutHandler } from './api';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (isDemo() ? DEMO_USER : null));
  const [ready, setReady] = useState(isDemo);
  const [notice, setNotice] = useState('');
  const timer = useRef(null);

  const schedule = useCallback((expiresIn) => {
    clearTimeout(timer.current);
    // refresh shortly before the 15-minute access token expires
    timer.current = setTimeout(() => { refresh().then((b) => setUser(b.user)).catch(() => {}); }, Math.max(30, (expiresIn || 900) - 60) * 1000);
  }, []);

  const accept = useCallback((body) => {
    setAccessToken(body.accessToken);
    setUser(body.user);
    schedule(body.expiresIn);
  }, [schedule]);

  const signOutLocal = useCallback((msg) => {
    clearTimeout(timer.current);
    setAccessToken(null);
    setUser(null);
    if (msg) setNotice(msg);
  }, []);

  useEffect(() => {
    setSignedOutHandler((e) => signOutLocal(e && e.message ? e.message : 'Your session ended. Please sign in again.'));
    if (isDemo()) return () => clearTimeout(timer.current); // prototype mode: sample user, no session
    if (!mayHaveSession()) { setReady(true); return () => clearTimeout(timer.current); }
    refresh().then((b) => { setUser(b.user); schedule(b.expiresIn); }).catch(() => {}).finally(() => setReady(true));
    return () => clearTimeout(timer.current);
  }, [schedule, signOutLocal]);

  const logout = useCallback(async () => {
    if (isDemo()) { endDemo(); signOutLocal('You left the prototype. Nothing you did was kept.'); return; }
    try { await api.csrfPost('/auth/logout'); } catch { /* already gone */ }
    signOutLocal('Signed out.');
  }, [signOutLocal]);

  const reload = useCallback(async () => { const b = await api.get('/auth/me'); setUser(b.user); return b.user; }, []);

  const value = useMemo(() => ({ user, ready, accept, logout, reload, notice, setNotice, signOutLocal }), [user, ready, accept, logout, reload, notice, signOutLocal]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
