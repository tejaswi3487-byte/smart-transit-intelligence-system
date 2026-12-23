// Passenger portal home: welcome banner, quick stats, crowding snapshot and notices.

import { Link } from 'react-router-dom';
import { apiRequest } from '../../lib/api';
import { formatNumber } from '../../lib/format';
import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Bus, Map, MessageSquare, Users } from 'lucide-react';
import Badge, { CROWDING_TONE } from '../../components/Badge';
import Card from '../../components/Card';
import ProgressBar from '../../components/ProgressBar';
import StatCard from '../../components/StatCard';
import {
  FLEET_SUMMARY,
  crowdingByRoute,
  overcrowdingAlerts,
  routes,
  serviceUpdates,
} from '../../data/sampleData';

const LEVEL_BAR_TONE = { High: 'rose', Moderate: 'amber', Low: 'teal' };
const UPDATE_TONE = { Delay: 'warning', 'Extra bus': 'teal', Info: 'info' };

export default function PortalHome() {
  const [overview, setOverview] = useState(null);
  const [allocation, setAllocation] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([apiRequest('/overview'), apiRequest('/allocation')])
      .then(([overviewData, allocationData]) => {
        if (active) {
          setOverview(overviewData);
          setAllocation(allocationData);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const routes = overview ? Array.from({ length: overview.activeRoutes }, (_, index) => index) : [];
  const topCrowded = Object.values(
    (allocation?.rows || []).reduce((acc, row) => {
      const current = acc[row.route];
      if (!current || row.optimized.capacityUtilizationPct > current.occupancyPct) {
        acc[row.route] = {
          route: row.route,
          routeName: row.routeName,
          occupancyPct: row.optimized.capacityUtilizationPct,
          level: row.optimized.capacityUtilizationPct >= 90 ? 'High' : row.optimized.capacityUtilizationPct >= 70 ? 'Moderate' : 'Low',
          note: `${row.optimized.predictedDemand} predicted passengers`,
        };
      }
      return acc;
    }, {}),
  )
    .sort((a, b) => b.occupancyPct - a.occupancyPct)
    .slice(0, 5);
  const highCrowdingRoutes = topCrowded.filter((item) => item.occupancyPct >= 90).length;

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-brand-600 via-brand-700 to-teal-700 p-6 text-white shadow-card sm:p-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-200">
            Passenger Portal
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Plan your trip with less crowding
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-blue-100">
            Check routes, stops and predicted crowding before you travel. Tell us when a trip does
            not go well.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              to="/portal/routes"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-brand-700 shadow-sm transition hover:bg-blue-50"
            >
              <Map className="h-4 w-4" />
              View routes
            </Link>
            <Link
              to="/portal/crowding"
              className="inline-flex items-center gap-2 rounded-lg border border-white/40 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              <Users className="h-4 w-4" />
              Check crowding
            </Link>
            <Link
              to="/portal/complaints"
              className="inline-flex items-center gap-2 rounded-lg border border-white/40 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              <MessageSquare className="h-4 w-4" />
              Submit a complaint
            </Link>
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Map}
          label="Active routes"
          value={overview?.activeRoutes ?? '—'}
          hint="From SQLite"
          tone="blue"
        />
        <StatCard
          icon={Bus}
          label="Buses on the road"
          value={overview?.fleet?.onRoute ?? '—'}
          hint="Serving passengers now"
          tone="teal"
        />
        <StatCard
          icon={Users}
          label="Predicted demand"
          value={overview ? formatNumber(overview.predictedDemandToday) : '—'}
          hint="Forecast for today"
          tone="amber"
        />
        <StatCard
          icon={AlertTriangle}
          label="Crowded routes"
          value={highCrowdingRoutes}
          hint="90% occupancy or more"
          tone="rose"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card
          className="lg:col-span-3"
          title="Crowding snapshot"
          subtitle="Routes with the highest predicted occupancy"
          action={
            <Link
              to="/portal/crowding"
              className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700"
            >
              See all <ArrowRight className="h-4 w-4" />
            </Link>
          }
        >
          <ul className="space-y-4">
            {topCrowded.map((item) => (
              <li key={item.route}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-sm font-semibold text-slate-800">{item.route}</span>
                    <span className="ml-2 text-xs text-slate-500">{item.routeName}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">{item.occupancyPct}%</span>
                    <Badge tone={CROWDING_TONE[item.level] || 'neutral'}>{item.level}</Badge>
                  </div>
                </div>
                <ProgressBar
                  value={Math.min(item.occupancyPct, 100)}
                  tone={LEVEL_BAR_TONE[item.level] || 'teal'}
                  className="mt-2"
                />
                <p className="mt-1.5 text-xs text-slate-500">{item.note}</p>
              </li>
            ))}
          </ul>
        </Card>

        <Card
          className="lg:col-span-2"
          title="Service updates"
          subtitle="Sample notices for today"
        >
          <ul className="space-y-4">
            {serviceUpdates.map((update) => (
              <li key={update.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={UPDATE_TONE[update.tag] || 'info'}>{update.tag}</Badge>
                  <span className="text-xs text-slate-400">{update.time}</span>
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-800">{update.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{update.detail}</p>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-slate-400">
            These notices are sample text. No SMS or push messages are sent in this prototype.
          </p>
        </Card>
      </div>
    </div>
  );
}
