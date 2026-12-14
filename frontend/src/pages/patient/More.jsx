import { Link } from 'react-router-dom';
import { ChevronRight, Ellipsis, FlaskConical, Sparkles } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { IconTile, Page } from '../../ui/kit';
import { MORE_SECTIONS } from '../../ui/nav';

/** "More" tab: every remaining feature in short titled sections (Titled Sections pattern). */
export default function More() {
  const { user, logout } = useAuth();
  const sections = user.demo ? [...MORE_SECTIONS, ['Prototype', [['/assistant/classic', 'Old Assistant (before redesign)', 'For comparison in the usability study', Sparkles]]]] : MORE_SECTIONS;
  return (
    <Page title="More" icon={Ellipsis} subtitle="Everything else in AirEyes, grouped by what you want to do.">
      {sections.map(([title, items]) => (
        <section key={title} aria-labelledby={`more-${title}`}>
          <h2 id={`more-${title}`} className="mb-2 text-base font-semibold tracking-wide text-slate-700 uppercase">{title}</h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft">
            {items.map(([to, label, desc, icon]) => (
              <li key={to}>
                <Link to={to} className="flex min-h-16 items-center gap-3 px-4 py-3 transition hover:bg-slate-50">
                  <IconTile icon={icon} size="md" />
                  <span className="min-w-0 flex-1"><span className="block text-base font-semibold text-ink">{label}</span><span className="block text-sm text-slate-600">{desc}</span></span>
                  <ChevronRight size={18} className="text-slate-400" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {user.demo && (
        <button type="button" onClick={logout} className="flex min-h-12 items-center gap-2 rounded-xl px-3 text-base font-semibold text-violet-800 underline"><FlaskConical size={18} aria-hidden />Leave the prototype</button>
      )}
    </Page>
  );
}
