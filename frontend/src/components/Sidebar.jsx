// Dark navy navigation sidebar. It becomes a slide-in drawer on small screens.

import { Bus, LogOut, X } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';

export default function Sidebar({
  navItems,
  open,
  onClose,
  roleLabel,
  brandTag,
  switchLink,
  footerText,
}) {
  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-navy-900 text-slate-300 transition-transform duration-200 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-5">
          <Link to="/" className="flex items-center gap-3" onClick={onClose}>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-teal-500 text-white shadow-lg">
              <Bus className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-bold tracking-tight text-white">Smart Transit</span>
              <span className="block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                {brandTag}
              </span>
            </span>
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-teal-300">
            {roleLabel}
          </span>
        </div>

        <nav className="thin-scroll mt-4 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onClose}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-white/10 text-white'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      isActive ? 'text-teal-300' : 'text-slate-400 group-hover:text-slate-200'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                  {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-teal-400" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-white/10 p-4">
          {switchLink && (
            <Link
              to={switchLink.to}
              onClick={onClose}
              className="flex items-center justify-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm font-medium text-white transition hover:bg-white/10"
            >
              <LogOut className="h-4 w-4" />
              {switchLink.label}
            </Link>
          )}
          {footerText && (
            <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-500">
              {footerText}
            </p>
          )}
        </div>
      </aside>
    </>
  );
}
