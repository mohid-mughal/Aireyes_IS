import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { aqiColor } from '../lib/format';

export const cx = (...a) => a.filter(Boolean).join(' ');

export function Page({ title, subtitle, actions, children }) {
  useEffect(() => { document.title = title ? `${title} · AirEyes` : 'AirEyes'; }, [title]);
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 max-w-3xl text-sm text-slate-600">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <div className="space-y-5">{children}</div>
    </div>
  );
}

export function Card({ title, actions, children, className }) {
  return (
    <section className={cx('rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5', className)}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Button({ kind = 'primary', busy, className, children, ...p }) {
  const k = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/50',
    secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
    danger: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-600/50',
    ghost: 'text-brand-700 hover:bg-brand-50',
  }[kind];
  return (
    <button type="button" disabled={busy || p.disabled} className={cx('inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition disabled:cursor-not-allowed', k, className)} {...p}>
      {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export function Field({ label, hint, error, children }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

const inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-xs focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none';
export const Input = (p) => <input className={inputCls} {...p} />;
export const Textarea = (p) => <textarea className={cx(inputCls, 'min-h-24')} {...p} />;
export const Select = ({ options, ...p }) => (
  <select className={inputCls} {...p}>
    {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
  </select>
);

export function Alert({ kind = 'info', title, children }) {
  if (!children && !title) return null;
  const k = { info: 'border-sky-200 bg-sky-50 text-sky-900', ok: 'border-emerald-200 bg-emerald-50 text-emerald-900', warn: 'border-amber-200 bg-amber-50 text-amber-900', error: 'border-red-200 bg-red-50 text-red-900' }[kind];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={cx('rounded-xl border px-3.5 py-2.5 text-sm', k)}>
      {title && <div className="font-semibold">{title}</div>}
      {children}
    </div>
  );
}

export function ErrorNote({ error }) {
  if (!error) return null;
  return <Alert kind="error">{error.message}{error.requestId && <span className="block text-xs opacity-70">Reference: {error.requestId}</span>}</Alert>;
}

export function Loading({ label = 'Loading…' }) {
  return <div className="flex items-center gap-2 py-6 text-sm text-slate-500"><span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />{label}</div>;
}

export const Empty = ({ children }) => <p className="py-4 text-sm text-slate-500">{children}</p>;

export function Badge({ children, color = 'slate' }) {
  const k = { slate: 'bg-slate-100 text-slate-700', green: 'bg-emerald-100 text-emerald-800', amber: 'bg-amber-100 text-amber-800', red: 'bg-red-100 text-red-800', blue: 'bg-sky-100 text-sky-800', purple: 'bg-violet-100 text-violet-800' }[color];
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', k)}>{children}</span>;
}

export function AqiPill({ aqi, category, size = 'md' }) {
  const name = category || 'Unavailable';
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full font-semibold text-white', size === 'lg' ? 'px-4 py-1.5 text-lg' : 'px-2.5 py-0.5 text-xs')} style={{ background: aqiColor(name) }}>
      {aqi ?? '—'}<span className="font-normal opacity-90">{name}</span>
    </span>
  );
}

export function Provenance({ p }) {
  if (!p) return null;
  const color = p.status === 'FRESH' ? 'green' : p.status === 'STALE' ? 'amber' : 'red';
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
      <Badge color={color}>{p.status}</Badge>
      <span>{p.sourceType === 'FORECAST' ? 'Forecast' : p.sourceType === 'MODELED' ? 'Modelled estimate' : p.sourceType}</span>
      <span>· {p.source}</span>
      {p.observedAt && <span>· for {new Date(p.observedAt).toLocaleString()}</span>}
    </div>
  );
}

export function Table({ cols, rows, empty = 'Nothing here yet.' }) {
  if (!rows || !rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="-mx-4 overflow-x-auto sm:mx-0">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <thead><tr>{cols.map((c) => <th key={c.key || c.label} className="px-3 py-2 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">{c.label}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => <tr key={r.id || i} className="align-top">{cols.map((c) => <td key={c.key || c.label} className="px-3 py-2">{c.render ? c.render(r) : r[c.key]}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

export function QR({ text, size = 180 }) {
  const [src, setSrc] = useState('');
  useEffect(() => { if (text) QRCode.toDataURL(text, { width: size, margin: 1 }).then(setSrc).catch(() => setSrc('')); }, [text, size]);
  return src ? <img src={src} width={size} height={size} alt="QR code" className="rounded-lg border border-slate-200" /> : null;
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} type="button" onClick={() => onChange(t.value)}
          className={cx('rounded-lg px-3 py-1.5 text-sm font-medium', value === t.value ? 'bg-white text-ink shadow-sm' : 'text-slate-600 hover:text-ink')}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Confirm({ text, onConfirm, children, kind = 'danger', busy }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button kind={kind === 'danger' ? 'secondary' : kind} onClick={() => setOpen(true)}>{children}</Button>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2 rounded-lg bg-red-50 px-2 py-1 text-sm text-red-900">
      {text}
      <Button kind="danger" busy={busy} onClick={async () => { await onConfirm(); setOpen(false); }}>Yes</Button>
      <Button kind="secondary" onClick={() => setOpen(false)}>Cancel</Button>
    </span>
  );
}

export const Disclaimer = () => (
  <p className="text-xs text-slate-500">AirEyes gives environmental information and planning help. It does not diagnose, prescribe or replace your doctor. In an emergency call 1122 (Pakistan) or your local emergency number.</p>
);
