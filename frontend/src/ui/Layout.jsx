import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BadgeCheck, Bell, Building2, CalendarClock, ChartLine, Database, FileText, Flag, HeartPulse, KeyRound, LayoutDashboard, LogOut,
  Menu, NotebookPen, Activity, Route, ScrollText, ShieldAlert, ShieldCheck, Sparkles, Stethoscope, TriangleAlert, Users, X,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { initials } from '../lib/format';
import { cx } from './kit';

/** Navigation per role, in groups. Client-side only; the API enforces every permission. */
export const NAV = {
  PATIENT: [
    ['Overview', [['/', 'Home', LayoutDashboard], ['/story', 'Air Story', ChartLine]]],
    ['Track', [['/journal', 'Symptom journal', NotebookPen], ['/monitoring', 'Personal monitoring', Activity]]],
    ['Plan', [['/assistant', 'Assistant', Sparkles], ['/planner', 'Activity planner', CalendarClock], ['/routes', 'Route planner', Route]]],
    ['Care', [['/doctors', 'My doctors', Stethoscope], ['/reports', 'Consultation reports', FileText], ['/profile', 'Health profile', HeartPulse]]],
    ['Connect', [['/community', 'Community', Users]]],
  ],
  DOCTOR: [
    ['Practice', [['/doctor', 'My patients', Users], ['/doctor/reports', 'Shared reports', FileText], ['/doctor/clinics', 'Clinics', Building2], ['/doctor/application', 'Verification', BadgeCheck]]],
    ['Connect', [['/community', 'Community', Users]]],
  ],
  ADMINISTRATOR: [
    ['Console', [['/admin', 'Overview', LayoutDashboard], ['/admin/users', 'Users', Users], ['/admin/doctors', 'Doctor verification', BadgeCheck]]],
    ['Security', [['/admin/events', 'Security events', ShieldAlert], ['/admin/audit', 'Audit log', ScrollText], ['/admin/sources', 'Data sources', Database]]],
    ['Community', [['/moderation', 'Moderation', Flag]]],
  ],
  MODERATOR: [['Community', [['/moderation', 'Moderation queue', Flag], ['/community', 'Community', Users]]]],
};

const ACCOUNT = (role) => [['/notifications', 'Notifications', Bell], ...(role === 'PATIENT' ? [['/privacy', 'Privacy & data', ShieldCheck]] : []), ['/security', 'Account security', KeyRound]];
const ROLE_LABEL = { PATIENT: 'Patient', DOCTOR: 'Doctor', ADMINISTRATOR: 'Admin', MODERATOR: 'Moderator' };
const ENDS = ['/', '/doctor', '/admin'];

function NavItem({ to, label, icon: Icon, badge, onClick }) {
  return (
    <NavLink to={to} end={ENDS.includes(to)} onClick={onClick}
      className={({ isActive }) => cx('group flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition',
        isActive ? 'bg-brand-50 font-semibold text-brand-800 ring-1 ring-brand-100' : 'text-slate-600 hover:bg-slate-100/70 hover:text-ink')}>
      {({ isActive }) => (
        <>
          <Icon size={18} strokeWidth={isActive ? 2.2 : 1.8} className={isActive ? 'text-brand-600' : 'text-slate-400 group-hover:text-slate-600'} />
          <span className="truncate">{label}</span>
          {badge > 0 && <span className="ml-auto min-w-5 rounded-full bg-brand-600 px-1.5 text-center text-[11px] leading-5 font-semibold text-white">{badge > 99 ? '99+' : badge}</span>}
        </>
      )}
    </NavLink>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const unread = useApi('/notifications?unread=true', [loc.pathname]);
  const count = unread.data ? unread.data.unread : 0;
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  const close = () => setOpen(false);
  const groups = [...(NAV[user.role] || []), ['Account', ACCOUNT(user.role)]];
  return (
    <div className="min-h-full lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <aside className={cx('fixed inset-y-0 left-0 z-40 flex w-[17rem] flex-col border-r border-slate-200/80 bg-white/95 backdrop-blur transition-transform duration-200 lg:sticky lg:top-0 lg:bottom-auto lg:h-screen lg:translate-x-0', open ? 'translate-x-0 shadow-lift' : '-translate-x-full')}>
        <div className="flex h-16 shrink-0 items-center gap-2.5 px-5">
          <img src="/icons/icon.svg" alt="" className="h-9 w-9 rounded-xl shadow-brand" />
          <div className="leading-tight">
            <div className="text-[17px] font-semibold tracking-tight">AirEyes</div>
            <div className="text-[11px] text-slate-500">Breathe with confidence</div>
          </div>
          <button type="button" onClick={close} className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden" aria-label="Close menu"><X size={18} /></button>
        </div>
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3 scrollbar-thin" aria-label="Main">
          {groups.map(([group, items]) => (
            <div key={group}>
              <div className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">{group}</div>
              <div className="space-y-0.5">
                {items.map(([to, label, icon]) => <NavItem key={to} to={to} label={label} icon={icon} badge={to === '/notifications' ? count : 0} onClick={close} />)}
              </div>
            </div>
          ))}
        </nav>
        <div className="shrink-0 border-t border-slate-100 p-3">
          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-sky-500 text-sm font-semibold text-white">{initials(user.fullName)}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{user.fullName}</div>
              <div className="truncate text-xs text-slate-500">{ROLE_LABEL[user.role] || user.role} · {user.email}</div>
            </div>
          </div>
          <button type="button" onClick={logout} className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-600 transition hover:bg-rose-50 hover:text-rose-700">
            <LogOut size={17} /> Sign out
          </button>
        </div>
      </aside>
      {open && <button type="button" aria-label="Close menu" className="fixed inset-0 z-30 bg-slate-900/25 backdrop-blur-[2px] lg:hidden" onClick={close} />}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-slate-200/80 bg-white/85 px-3 backdrop-blur-md lg:hidden">
          <button type="button" onClick={() => setOpen(true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="Open menu"><Menu size={20} /></button>
          <Link to="/" className="flex items-center gap-2"><img src="/icons/icon.svg" alt="" className="h-7 w-7 rounded-lg" /><span className="font-semibold">AirEyes</span></Link>
          <Link to="/notifications" className="relative ml-auto rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={`Notifications${count ? `, ${count} unread` : ''}`}>
            <Bell size={20} />{count > 0 && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />}
          </Link>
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
  if (user.passwordExpiryWarning && !user.mustChangePassword) msgs.push(<span key="pw">Your password expires in {user.passwordExpiresInDays} day{user.passwordExpiresInDays === 1 ? '' : 's'}. <Link className="font-semibold underline" to="/security">Change it now</Link>.</span>);
  if (user.mfaRequired && !user.mfaEnabled) msgs.push(<span key="mfa">Two-step verification is required for your role. <Link className="font-semibold underline" to="/security">Set it up</Link> to unlock your console.</span>);
  if (!msgs.length) return null;
  return (
    <div className="flex gap-2.5 border-b border-amber-200/80 bg-amber-50/90 px-4 py-2.5 text-sm text-amber-900 sm:px-6">
      <TriangleAlert size={17} className="mt-0.5 shrink-0 text-amber-600" />
      <div className="space-y-1">{msgs}</div>
    </div>
  );
}
