import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { cx } from './kit';

export const NAV = {
  PATIENT: [
    ['/', 'Home'], ['/story', 'Air Story'], ['/journal', 'Symptom journal'], ['/monitoring', 'Personal monitoring'],
    ['/assistant', 'Assistant'], ['/planner', 'Activity planner'], ['/routes', 'Route planner'], ['/community', 'Community'],
    ['/doctors', 'My doctors'], ['/reports', 'Consultation reports'], ['/profile', 'Health profile'], ['/privacy', 'Privacy & data'],
  ],
  DOCTOR: [['/doctor', 'My patients'], ['/doctor/reports', 'Shared reports'], ['/doctor/clinics', 'Clinics'], ['/doctor/application', 'Verification'], ['/community', 'Community']],
  ADMINISTRATOR: [['/admin', 'Overview'], ['/admin/users', 'Users'], ['/admin/doctors', 'Doctor verification'], ['/admin/events', 'Security events'], ['/admin/audit', 'Audit log'], ['/admin/sources', 'Data sources'], ['/moderation', 'Moderation']],
  MODERATOR: [['/moderation', 'Moderation queue'], ['/community', 'Community']],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const unread = useApi('/notifications?unread=true', [loc.pathname]);
  const items = [...(NAV[user.role] || []), ['/notifications', 'Notifications'], ['/security', 'Account security']];
  const count = unread.data ? unread.data.unread : 0;
  return (
    <div className="min-h-full lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only">Skip to content</a>
      <aside className={cx('fixed inset-y-0 left-0 z-30 flex w-64 flex-col transform border-r border-slate-200 bg-white transition lg:sticky lg:top-0 lg:h-screen lg:translate-x-0', open ? 'translate-x-0' : '-translate-x-full')}>
        <div className="flex h-16 items-center gap-2 border-b border-slate-100 px-5">
          <img src="/icons/icon.svg" alt="" className="h-8 w-8" />
          <span className="text-lg font-semibold">AirEyes</span>
          <span className="ml-auto rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">{user.role === 'ADMINISTRATOR' ? 'ADMIN' : user.role}</span>
        </div>
        <nav className="flex-1 overflow-y-auto p-3" aria-label="Main">
          {items.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/' || to === '/doctor' || to === '/admin'} onClick={() => setOpen(false)}
              className={({ isActive }) => cx('flex items-center justify-between rounded-lg px-3 py-2 text-sm', isActive ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-700 hover:bg-slate-50')}>
              {label}
              {to === '/notifications' && count > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-xs text-white">{count}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-3 text-sm">
          <div className="truncate px-2 font-medium">{user.fullName}</div>
          <div className="truncate px-2 text-xs text-slate-500">{user.email}</div>
          <button type="button" onClick={logout} className="mt-2 w-full rounded-lg px-2 py-1.5 text-left text-slate-600 hover:bg-slate-50">Sign out</button>
        </div>
      </aside>
      {open && <button type="button" aria-label="Close menu" className="fixed inset-0 z-20 bg-black/20 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:hidden">
          <button type="button" onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-slate-100" aria-label="Open menu">☰</button>
          <span className="font-semibold">AirEyes</span>
        </header>
        <Banners />
        <main id="main"><Outlet /></main>
      </div>
    </div>
  );
}

function Banners() {
  const { user } = useAuth();
  const msgs = [];
  if (user.passwordExpiryWarning && !user.mustChangePassword) msgs.push(<span key="pw">Your password expires in {user.passwordExpiresInDays} day(s). <Link className="font-semibold underline" to="/security">Change it now</Link>.</span>);
  if (user.mfaRequired && !user.mfaEnabled) msgs.push(<span key="mfa">Two-factor authentication is required for your role. <Link className="font-semibold underline" to="/security">Set it up</Link> to unlock your console.</span>);
  if (!msgs.length) return null;
  return <div className="space-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-6">{msgs}</div>;
}
