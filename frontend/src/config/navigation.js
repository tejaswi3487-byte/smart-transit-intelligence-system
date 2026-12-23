// Navigation items for the admin dashboard and the passenger portal.
// Each page imports its icon from lucide-react.

import {
  BarChart3,
  Bus,
  CloudLightning,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  Map,
  MessageSquare,
  Shuffle,
  TrendingUp,
  Users,
} from 'lucide-react';

export const adminNav = [
  { to: '/admin', label: 'Overview Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/routes', label: 'Routes & Bus Stops', icon: Map },
  { to: '/admin/network-map', label: 'Simulated Network Map', icon: Map },
  { to: '/admin/fleet', label: 'Bus Fleet Management', icon: Bus },
  { to: '/admin/demand', label: 'Passenger Demand Forecasting', icon: TrendingUp },
  { to: '/admin/allocation', label: 'Dynamic Fleet Allocation', icon: Shuffle },
  { to: '/admin/overcrowding', label: 'Overcrowding Analysis', icon: Users },
  { to: '/admin/simulator', label: 'Disruption Simulator', icon: CloudLightning },
  { to: '/admin/what-if', label: 'What-if Analysis', icon: FlaskConical },
  { to: '/admin/complaints', label: 'Passenger Complaints', icon: MessageSquare },
  { to: '/admin/reports', label: 'Reports & Analytics', icon: BarChart3 },
];

export const passengerNav = [
  { to: '/portal', label: 'Passenger Home', icon: Gauge, end: true },
  { to: '/portal/routes', label: 'Routes & Stops', icon: Map },
  { to: '/portal/map', label: 'Simulated Map', icon: Map },
  { to: '/portal/crowding', label: 'Crowding Information', icon: Users },
  { to: '/portal/complaints', label: 'Complaints', icon: MessageSquare },
];
