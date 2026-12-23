// Shared dashboard shell for the admin dashboard and the passenger portal.
// It renders the sidebar, top bar and the active page via <Outlet />.

import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

export default function DashboardLayout({ navItems, role, switchLink }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  const currentItem =
    navItems.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    ) || navItems[0];

  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar
        navItems={navItems}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        roleLabel={role.tag}
        brandTag={role.brandTag}
        switchLink={switchLink}
        footerText="Hackathon prototype · Team of four"
      />

      <div className="flex min-h-screen flex-col lg:pl-64">
        <Topbar
          title={currentItem.label}
          roleLabel={role.label}
          roleTone={role.tone}
          onMenuClick={() => setSidebarOpen(true)}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>

        <footer className="border-t border-slate-200 px-4 py-4 text-center text-xs text-slate-400 sm:px-6 lg:px-8">
          Smart Transit Intelligence System · All data is simulated.
        </footer>
      </div>
    </div>
  );
}
