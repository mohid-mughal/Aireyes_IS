import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ChevronDown, CircleAlert, CircleCheck, Info, Loader2, TriangleAlert, X } from 'lucide-react';
import { aqiColor } from '../lib/format';

export const cx = (...a) => a.filter(Boolean).join(' ');

/* ---------- layout ---------- */

export function Page({ title, subtitle, icon: Icon, actions, children }) {
  useEffect(() => { document.title = title ? `${title} · AirEyes` : 'AirEyes'; }, [title]);
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4 animate-rise">
        <div className="flex min-w-0 items-start gap-3.5">
          {Icon && <IconTile icon={Icon} size="lg" className="hidden sm:flex" />}
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[1.7rem]">{title}</h1>
            {subtitle && <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <div className="space-y-5">{children}</div>
    </div>
  );
}

export function Card({ title, description, icon: Icon, actions, children, className, padded = true }) {
  return (
    <section className={cx('rounded-2xl border border-slate-200/80 bg-white shadow-soft animate-rise', padded && 'p-5 sm:p-6', className)}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {Icon && <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><Icon size={17} strokeWidth={2} /></span>}
            <div className="min-w-0">
              {title && <h2 className="text-[15px] font-semibold text-ink">{title}</h2>}
              {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = {
  brand: 'bg-brand-50 text-brand-700 ring-brand-100',
  sky: 'bg-sky-50 text-sky-700 ring-sky-100',
  violet: 'bg-violet-50 text-violet-700 ring-violet-100',
  amber: 'bg-amber-50 text-amber-700 ring-amber-100',
  rose: 'bg-rose-50 text-rose-700 ring-rose-100',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
};

export function IconTile({ icon: Icon, tone = 'brand', size = 'md', className }) {
  const s = { sm: 'h-8 w-8 rounded-lg', md: 'h-10 w-10 rounded-xl', lg: 'h-12 w-12 rounded-2xl' }[size];
  return <span className={cx('flex shrink-0 items-center justify-center ring-1 ring-inset', TONES[tone], s, className)}><Icon size={size === 'lg' ? 22 : size === 'md' ? 19 : 16} strokeWidth={1.9} /></span>;
}

export function Stat({ label, value, hint, icon, tone = 'brand' }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft animate-rise">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        {icon && <IconTile icon={icon} tone={tone} size="sm" />}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight text-ink tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

/* ---------- controls ---------- */

export function Button({ kind = 'primary', size = 'md', icon: Icon, busy, className, children, ...p }) {
  const k = {
    primary: 'bg-gradient-to-b from-brand-500 to-brand-600 text-white shadow-brand hover:from-brand-600 hover:to-brand-700 disabled:from-brand-500/50 disabled:to-brand-600/50 disabled:shadow-none',
    secondary: 'border border-slate-200 bg-white text-slate-800 shadow-soft hover:border-slate-300 hover:bg-slate-50 disabled:text-slate-400',
    soft: 'bg-brand-50 text-brand-800 hover:bg-brand-100 disabled:opacity-50',
    danger: 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-soft hover:from-rose-600 hover:to-rose-700 disabled:opacity-50',
    ghost: 'text-brand-700 hover:bg-brand-50 disabled:text-slate-400',
    subtle: 'text-slate-600 hover:bg-slate-100 hover:text-ink disabled:text-slate-400',
  }[kind];
  const s = { sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg', md: 'h-10 px-4 text-sm gap-2 rounded-xl', lg: 'h-12 px-5 text-[15px] gap-2 rounded-xl' }[size];
  return (
    <button type="button" disabled={busy || p.disabled} className={cx('inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition duration-150 active:translate-y-px disabled:cursor-not-allowed', k, s, className)} {...p}>
      {busy ? <Loader2 size={size === 'sm' ? 14 : 16} className="animate-spin" aria-hidden /> : Icon && <Icon size={size === 'sm' ? 14 : 16} strokeWidth={2} aria-hidden />}
      {children}
    </button>
  );
}

/** Labelled form row. Use `group` when the child is a set of buttons (chips), so the label does not capture their clicks. */
export function Field({ label, hint, error, children, className, group }) {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className={cx('block text-sm', className)} {...(group ? { role: 'group', 'aria-label': label } : {})}>
      {label && <span className="mb-1.5 block text-[13px] font-medium text-slate-700">{label}</span>}
      {children}
      {hint && !error && <span className="mt-1.5 block text-xs leading-relaxed text-slate-500">{hint}</span>}
      {error && <span className="mt-1.5 block text-xs text-rose-600">{error}</span>}
    </Tag>
  );
}

const inputCls = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-ink shadow-[inset_0_1px_1px_rgb(15_31_42/0.03)] placeholder:text-slate-400 transition focus:border-brand-400 focus:ring-4 focus:ring-brand-100 focus:outline-none disabled:bg-slate-50';
export const Input = ({ className, ...p }) => <input className={cx(inputCls, className)} {...p} />;
export const Textarea = ({ className, ...p }) => <textarea className={cx(inputCls, 'min-h-24 leading-relaxed', className)} {...p} />;
export const Select = ({ options, className, ...p }) => (
  <span className="relative block">
    <select className={cx(inputCls, 'appearance-none pr-9', className)} {...p}>
      {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
    <ChevronDown size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-slate-400" aria-hidden />
  </span>
);

/** Accessible on/off switch. */
export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={!!checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={cx('relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-50', checked ? 'bg-brand-500' : 'bg-slate-300')}>
      <span className={cx('inline-block h-5 w-5 rounded-full bg-white shadow transition', checked ? 'translate-x-5.5' : 'translate-x-0.5')} />
    </button>
  );
}

/** Pill-shaped single or multiple choice. */
export function Chips({ options, value, onChange, multiple = false, size = 'md' }) {
  const sel = (v) => (multiple ? value.includes(v) : value === v);
  const pick = (v) => (multiple ? onChange(sel(v) ? value.filter((x) => x !== v) : [...value, v]) : onChange(v));
  return (
    <div className="flex flex-wrap gap-2" role={multiple ? 'group' : 'radiogroup'}>
      {options.map((o) => {
        const { value: v, label, icon: Icon } = typeof o === 'string' ? { value: o, label: o } : o;
        const on = sel(v);
        return (
          <button key={v} type="button" role={multiple ? 'checkbox' : 'radio'} aria-checked={on} onClick={() => pick(v)}
            className={cx('inline-flex items-center gap-1.5 rounded-full border font-medium transition', size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm',
              on ? 'border-brand-500 bg-brand-50 text-brand-800 ring-2 ring-brand-100' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-ink')}>
            {Icon && <Icon size={size === 'sm' ? 13 : 15} strokeWidth={2} />}{label}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- feedback ---------- */

const ALERT = {
  info: ['border-sky-200/80 bg-sky-50/80 text-sky-900', Info, 'text-sky-600'],
  ok: ['border-emerald-200/80 bg-emerald-50/80 text-emerald-900', CircleCheck, 'text-emerald-600'],
  warn: ['border-amber-200/80 bg-amber-50/80 text-amber-900', TriangleAlert, 'text-amber-600'],
  error: ['border-rose-200/80 bg-rose-50/80 text-rose-900', CircleAlert, 'text-rose-600'],
};

export function Alert({ kind = 'info', title, children, className }) {
  if (!children && !title) return null;
  const [cls, Icon, ic] = ALERT[kind];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={cx('flex gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-relaxed', cls, className)}>
      <Icon size={17} className={cx('mt-0.5 shrink-0', ic)} aria-hidden />
      <div className="min-w-0">
        {title && <div className="font-semibold">{title}</div>}
        {children}
      </div>
    </div>
  );
}

export function ErrorNote({ error }) {
  if (!error) return null;
  return <Alert kind="error">{error.message}{error.requestId && <span className="block text-xs opacity-70">Reference: {error.requestId}</span>}</Alert>;
}

export function Loading({ label = 'Loading…' }) {
  return <div className="flex items-center gap-2 py-6 text-sm text-slate-500"><Loader2 size={16} className="animate-spin text-brand-500" />{label}</div>;
}

export function Skeleton({ className }) {
  return <div className={cx('animate-pulse rounded-xl bg-slate-100', className)} />;
}

/** Friendly empty state. Children are the explanation; `title`, `icon` and `action` are optional. */
export function Empty({ children, title, icon: Icon, action }) {
  if (!Icon && !title) return <p className="py-4 text-sm text-slate-500">{children}</p>;
  return (
    <div className="flex flex-col items-center px-4 py-8 text-center">
      {Icon && <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-50 to-sky-50 text-brand-600 ring-1 ring-brand-100"><Icon size={22} strokeWidth={1.8} /></span>}
      {title && <div className="font-semibold text-ink">{title}</div>}
      {children && <p className="mt-1 max-w-sm text-sm text-slate-500">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Badge({ children, color = 'slate', icon: Icon }) {
  const k = { slate: 'bg-slate-100 text-slate-700 ring-slate-200', green: 'bg-emerald-50 text-emerald-700 ring-emerald-200', amber: 'bg-amber-50 text-amber-800 ring-amber-200', red: 'bg-rose-50 text-rose-700 ring-rose-200', blue: 'bg-sky-50 text-sky-700 ring-sky-200', purple: 'bg-violet-50 text-violet-700 ring-violet-200', brand: 'bg-brand-50 text-brand-700 ring-brand-200' }[color];
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset', k)}>{Icon && <Icon size={12} strokeWidth={2.2} />}{children}</span>;
}

export function AqiPill({ aqi, category, size = 'md' }) {
  const name = category || 'Unavailable';
  const c = aqiColor(name);
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ring-1 ring-inset', size === 'lg' ? 'px-4 py-1.5 text-lg' : 'px-2.5 py-0.5 text-xs')} style={{ background: `${c}14`, color: c, '--tw-ring-color': `${c}40` }}>
      <span className="h-2 w-2 rounded-full" style={{ background: c }} />
      {aqi ?? '—'}<span className="font-medium opacity-80">{name}</span>
    </span>
  );
}

/** Semi-circular AQI gauge (0-300+ scale). */
export function AqiGauge({ aqi, category, size = 200 }) {
  const c = aqiColor(category || 'Unavailable');
  const pct = aqi === null || aqi === undefined ? 0 : Math.min(1, aqi / 300);
  const r = 80; const len = Math.PI * r;
  return (
    <svg viewBox="0 0 200 116" width={size} height={size * 0.58} role="img" aria-label={`AQI ${aqi ?? 'unavailable'} ${category || ''}`}>
      <defs>
        <linearGradient id="aqi-track" x1="0" x2="1">
          <stop offset="0" stopColor="#16a34a" /><stop offset="0.33" stopColor="#ca8a04" /><stop offset="0.5" stopColor="#ea580c" /><stop offset="0.66" stopColor="#dc2626" /><stop offset="1" stopColor="#7e22ce" />
        </linearGradient>
      </defs>
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="url(#aqi-track)" strokeOpacity="0.18" strokeWidth="14" strokeLinecap="round" />
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke={c} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${len * pct} ${len}`} style={{ transition: 'stroke-dasharray .8s ease' }} />
      <text x="100" y="88" textAnchor="middle" fontSize="40" fontWeight="700" fill="#0f1f2a" style={{ fontVariantNumeric: 'tabular-nums' }}>{aqi ?? '—'}</text>
      <text x="100" y="108" textAnchor="middle" fontSize="11" fontWeight="600" fill="#64748b" letterSpacing="1.5">US AQI</text>
    </svg>
  );
}

export function Provenance({ p }) {
  if (!p) return null;
  const color = p.status === 'FRESH' ? 'green' : p.status === 'STALE' ? 'amber' : 'red';
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
      <Badge color={color}>{p.status.charAt(0) + p.status.slice(1).toLowerCase()}</Badge>
      <span>{p.sourceType === 'FORECAST' ? 'Forecast' : p.sourceType === 'MODELED' ? 'Modelled estimate' : p.sourceType}</span>
      <span>· {p.source}</span>
      {p.observedAt && <span>· {new Date(p.observedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span>}
    </div>
  );
}

export function Table({ cols, rows, empty = 'Nothing here yet.' }) {
  if (!rows || !rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="-mx-5 overflow-x-auto sm:-mx-6 scrollbar-thin">
      <table className="min-w-full text-sm">
        <thead><tr className="border-y border-slate-100 bg-slate-50/70">{cols.map((c) => <th key={c.key || c.label} className="px-5 py-2.5 text-left text-[11px] font-semibold tracking-wider whitespace-nowrap text-slate-500 uppercase sm:px-6">{c.label}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => <tr key={r.id || i} className="align-top transition hover:bg-slate-50/60">{cols.map((c) => <td key={c.key || c.label} className="px-5 py-3 sm:px-6">{c.render ? c.render(r) : r[c.key]}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

export function QR({ text, size = 180 }) {
  const [src, setSrc] = useState('');
  useEffect(() => { if (text) QRCode.toDataURL(text, { width: size, margin: 1, color: { dark: '#0f1f2a' } }).then(setSrc).catch(() => setSrc('')); }, [text, size]);
  return src ? <img src={src} width={size} height={size} alt="QR code" className="rounded-xl border border-slate-200 bg-white p-1.5 shadow-soft" /> : null;
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-slate-200/80 bg-white p-1 shadow-soft" role="tablist">
      {tabs.map((t) => {
        const Icon = t.icon;
        return (
          <button key={t.value} role="tab" aria-selected={value === t.value} type="button" onClick={() => onChange(t.value)}
            className={cx('inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition', value === t.value ? 'bg-brand-600 text-white shadow-brand' : 'text-slate-600 hover:bg-slate-50 hover:text-ink')}>
            {Icon && <Icon size={15} strokeWidth={2} />}{t.label}
          </button>
        );
      })}
    </div>
  );
}

export function Confirm({ text, onConfirm, children, kind = 'danger', busy, icon, size = 'md' }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button kind={kind === 'danger' ? 'secondary' : kind} size={size} icon={icon} onClick={() => setOpen(true)}>{children}</Button>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-sm text-rose-900">
      {text}
      <Button kind="danger" size="sm" busy={busy} onClick={async () => { await onConfirm(); setOpen(false); }}>Yes</Button>
      <Button kind="secondary" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
    </span>
  );
}

/** Lightweight modal dialog. */
export function Modal({ open, onClose, title, icon: Icon, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-slate-900/30 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-lift animate-rise">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"><X size={18} /></button>
        {Icon && <IconTile icon={Icon} size="lg" className="mb-4" />}
        {title && <h2 className="pr-8 text-lg font-semibold text-ink">{title}</h2>}
        <div className="mt-2 text-sm leading-relaxed text-slate-600">{children}</div>
        {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export const Disclaimer = () => (
  <p className="text-xs leading-relaxed text-slate-500">AirEyes gives environmental information and planning help. It does not diagnose, prescribe or replace your doctor. In an emergency, call 1122 (Pakistan) or your local emergency number.</p>
);
