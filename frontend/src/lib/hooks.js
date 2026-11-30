import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

/** Load JSON from the API with loading/error state and a reload function. */
export function useApi(path, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(!!path);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true); setError(null);
    try { setData(await api.get(path)); } catch (e) { setError(e); } finally { setLoading(false); }
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, loading, reload: load, setData };
}

/** Wrap an async action with busy/error/success state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState('');
  const run = useCallback(async (fn, success) => {
    setBusy(true); setError(null); setOk('');
    try { const r = await fn(); if (success) setOk(typeof success === 'function' ? success(r) : success); return r; } catch (e) { setError(e); return undefined; } finally { setBusy(false); }
  }, []);
  return { busy, error, ok, run, setError, setOk };
}

/** Browser geolocation, only when the user asks for it. */
export function locate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Location is not available in this browser')); return; }
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: +p.coords.latitude.toFixed(5), lon: +p.coords.longitude.toFixed(5) }),
      () => reject(new Error('Location permission was denied')), { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  });
}
