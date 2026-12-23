// Top bar with the menu button, current page name and role badge.

import { Info, LogOut, Menu } from 'lucide-react';
import Badge from './Badge';
import { useAuth } from '../context/AuthContext';

export default function Topbar({ title, roleLabel, roleTone = 'info', onMenuClick }) {
  const { logout, user } = useAuth();
  const initials = roleLabel === 'Admin' ? 'AD' : 'PA';
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onMenuClick}
          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-slate-900 sm:text-lg">
          {title}
        </h1>

        <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-500 md:inline-flex">
          <Info className="h-3.5 w-3.5 text-brand-500" />
          Prototype · Simulated data
        </span>

        <Badge tone={roleTone} dot>
          {roleLabel}
        </Badge>

        {user && (
          <button
            type="button"
            onClick={logout}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            aria-label="Log out"
            title="Log out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        )}

        <span className="hidden h-9 w-9 items-center justify-center rounded-full bg-navy-900 text-xs font-bold text-white sm:flex">
          {initials}
        </span>
      </div>
    </header>
  );
}
