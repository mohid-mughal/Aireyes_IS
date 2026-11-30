import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CalendarClock, ShieldCheck, Stethoscope } from 'lucide-react';
import { Disclaimer } from '../../ui/kit';
import { AirScene } from '../../ui/Illustrations';

const FEATURES = [
  [BellRing, 'Live air quality and alerts', 'Know what the air is like before you step outside.'],
  [CalendarClock, 'Plan around clean air', 'Find the best hours and routes for walks, runs and errands.'],
  [Stethoscope, 'Share with your doctor', 'Your exposure and symptom history in one clear report.'],
  [ShieldCheck, 'Private by design', 'Encrypted health data, two-step sign-in and consent for every use.'],
];

export default function AuthShell({ title, subtitle, children, footer }) {
  useEffect(() => { document.title = `${title} · AirEyes`; }, [title]);
  return (
    <div className="flex min-h-full">
      <aside className="relative hidden w-[46%] max-w-2xl flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-50 via-white to-sky-50 p-10 lg:flex xl:p-14">
        <Link to="/signin" className="flex items-center gap-2.5"><img src="/icons/icon.svg" alt="" className="h-10 w-10 rounded-xl shadow-brand" /><span className="text-xl font-semibold tracking-tight">AirEyes</span></Link>
        <div>
          <h2 className="max-w-md text-3xl leading-tight font-semibold tracking-tight text-ink xl:text-4xl">Breathe easier with air you can plan around.</h2>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-slate-600">Air-quality guidance, exposure history and doctor sharing for people living with asthma.</p>
          <AirScene className="mt-8 w-full max-w-lg drop-shadow-sm" />
        </div>
        <ul className="mt-8 grid max-w-lg grid-cols-2 gap-x-6 gap-y-4">
          {FEATURES.map(([Icon, t, d]) => (
            <li key={t} className="flex gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-brand-600 shadow-soft ring-1 ring-brand-100"><Icon size={17} /></span>
              <div><div className="text-sm font-semibold text-ink">{t}</div><div className="text-xs leading-relaxed text-slate-500">{d}</div></div>
            </li>
          ))}
        </ul>
      </aside>
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
        <Link to="/signin" className="mb-8 flex items-center gap-2.5 lg:hidden"><img src="/icons/icon.svg" alt="" className="h-10 w-10 rounded-xl shadow-brand" /><span className="text-2xl font-semibold tracking-tight">AirEyes</span></Link>
        <div className="w-full max-w-[26rem] animate-rise">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{subtitle}</p>}
          <div className="mt-6 space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft">{children}</div>
          {footer && <div className="mt-5 text-center text-sm text-slate-600">{footer}</div>}
          <div className="mt-8 text-center"><Disclaimer /></div>
        </div>
      </div>
    </div>
  );
}
