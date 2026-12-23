// Application routes.
// "/" is the role choice, "/admin/*" is the admin dashboard and
// "/portal/*" is the passenger portal. Both dashboards share DashboardLayout.

import { Navigate, Route, Routes } from 'react-router-dom';
import DashboardLayout from './components/DashboardLayout';
import { adminNav, passengerNav } from './config/navigation';

import Landing from './pages/Landing';
import Demo from './pages/Demo';
import Login from './pages/Login';
import Signup from './pages/Signup';
import ProtectedRoute from './components/ProtectedRoute';
import NotFound from './pages/NotFound';

import Overview from './pages/admin/Overview';
import RoutesStops from './pages/admin/RoutesStops';
import NetworkMap from './pages/admin/NetworkMap';
import Fleet from './pages/admin/Fleet';
import Demand from './pages/admin/Demand';
import Allocation from './pages/admin/Allocation';
import Overcrowding from './pages/admin/Overcrowding';
import Simulator from './pages/admin/Simulator';
import WhatIf from './pages/admin/WhatIf';
import Complaints from './pages/admin/Complaints';
import Reports from './pages/admin/Reports';

import PortalHome from './pages/passenger/PortalHome';
import PortalRoutes from './pages/passenger/PortalRoutes';
import PortalCrowding from './pages/passenger/PortalCrowding';
import PortalComplaints from './pages/passenger/PortalComplaints';

const ADMIN_ROLE = {
  label: 'Admin',
  tag: 'Administrator',
  brandTag: 'Admin Console',
  tone: 'info',
};

const PASSENGER_ROLE = {
  label: 'Passenger',
  tag: 'Passenger',
  brandTag: 'Passenger Portal',
  tone: 'teal',
};

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/demo" element={<Demo />} />
      <Route path="/admin/login" element={<Login role="admin" />} />
      <Route path="/admin/signup" element={<Signup role="admin" />} />
      <Route path="/portal/login" element={<Login role="passenger" />} />
      <Route path="/portal/signup" element={<Signup role="passenger" />} />
      <Route path="/login" element={<Navigate to="/portal/login" replace />} />
      <Route path="/signup" element={<Navigate to="/portal/signup" replace />} />

      <Route
        path="/admin"
        element={
          <ProtectedRoute role="admin">
            <DashboardLayout navItems={adminNav} role={ADMIN_ROLE} />
          </ProtectedRoute>
        }
      >
        <Route index element={<Overview />} />
        <Route path="routes" element={<RoutesStops />} />
        <Route path="network-map" element={<NetworkMap />} />
        <Route path="fleet" element={<Fleet />} />
        <Route path="demand" element={<Demand />} />
        <Route path="allocation" element={<Allocation />} />
        <Route path="overcrowding" element={<Overcrowding />} />
        <Route path="simulator" element={<Simulator />} />
        <Route path="what-if" element={<WhatIf />} />
        <Route path="complaints" element={<Complaints />} />
        <Route path="reports" element={<Reports />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>

      <Route
        path="/portal"
        element={
          <ProtectedRoute role="passenger">
            <DashboardLayout navItems={passengerNav} role={PASSENGER_ROLE} />
          </ProtectedRoute>
        }
      >
        <Route index element={<PortalHome />} />
        <Route path="routes" element={<PortalRoutes />} />
        <Route path="crowding" element={<PortalCrowding />} />
        <Route path="complaints" element={<PortalComplaints />} />
        <Route path="map" element={<NetworkMap />} />
        <Route path="*" element={<Navigate to="/portal" replace />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
