import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Disclaimer } from '../../ui/kit';

export default function AuthShell({ title, subtitle, children, footer }) {
  useEffect(() => { document.title = `${title} · AirEyes`; }, [title]);
  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 px-4 py-10">
      <Link to="/signin" className="mb-6 flex items-center gap-2"><img src="/icons/icon.svg" alt="" className="h-10 w-10" /><span className="text-2xl font-semibold">AirEyes</span></Link>
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
        <div className="mt-5 space-y-4">{children}</div>
      </div>
      {footer && <div className="mt-4 text-sm text-slate-600">{footer}</div>}
      <div className="mt-8 max-w-md text-center"><Disclaimer /></div>
    </div>
  );
}
