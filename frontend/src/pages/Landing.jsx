// Landing page: explains the project and lets the user choose the Admin Dashboard or Passenger Portal.

import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, Bus, Map, Users, Workflow } from 'lucide-react';

const workflow = [
  'Historical passenger data',
  'Demand forecasting',
  'Route network analysis',
  'Fleet allocation optimization',
  'Disruption simulation',
  'Allocation recommendations',
  'Map and analytics dashboard',
];

export default function Landing() {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-br from-slate-50 via-blue-50 to-teal-50">
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-200/40 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-teal-200/40 blur-3xl" />

      <main className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-4 py-12 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-600 to-teal-500 text-white shadow-lg">
            <Bus className="h-6 w-6" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
              Hackathon Prototype
            </p>
            <p className="text-sm text-slate-500">Team of four · Simulated data</p>
          </div>
        </div>

        <h1 className="mt-6 text-center text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
          Smart Transit Intelligence System
        </h1>
        <p className="mt-4 max-w-3xl text-center text-base leading-relaxed text-slate-600 sm:text-lg">
          A planning tool for public transport. It forecasts passenger demand, optimizes bus
          allocation, simulates disruptions and shows results on maps and dashboards.
        </p>

        <div className="mt-8 grid w-full gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="text-base font-bold text-slate-900">The transport problem</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Fixed bus plans do not match changing passenger demand. Some routes become crowded
              while buses on other routes are underused.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="text-base font-bold text-slate-900">Why demand forecasting helps</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Forecasting shows where and when passengers will travel. Planners can add buses before
              crowding happens.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <h2 className="text-base font-bold text-slate-900">Why dynamic allocation helps</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Dynamic allocation moves buses to high-demand routes and time windows. This reduces
              unserved passengers and waiting time.
            </p>
          </div>
        </div>

        <div className="mt-8 w-full rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center gap-2">
            <Workflow className="h-5 w-5 text-brand-600" />
            <h2 className="text-base font-bold text-slate-900">System workflow</h2>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {workflow.map((item, index) => (
              <div key={item} className="flex items-center gap-2">
                <span className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">
                  {item}
                </span>
                {index < workflow.length - 1 && <ArrowRight className="h-4 w-4 text-slate-400" />}
              </div>
            ))}
          </div>
        </div>

        <div className="mt-8 grid w-full gap-5 sm:grid-cols-3">
          <Link
            to="/demo"
            className="group flex flex-col rounded-2xl border border-brand-200 bg-white p-6 shadow-card transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Map className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-lg font-bold text-slate-900">3-Minute Demo</h2>
            <p className="mt-1 flex-1 text-sm leading-relaxed text-slate-500">
              Guided demonstration with workflow, actual results, disruption steps and limitations.
            </p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-600 group-hover:text-brand-700">
              Start demo <ArrowRight className="h-4 w-4" />
            </span>
          </Link>

          <Link
            to="/admin"
            className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-card transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <BarChart3 className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-lg font-bold text-slate-900">Admin Dashboard</h2>
            <p className="mt-1 flex-1 text-sm leading-relaxed text-slate-500">
              For transport planners. View fleet status, demand forecasts, allocation plans,
              disruptions, complaints and reports.
            </p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-600 group-hover:text-brand-700">
              Open Admin Dashboard <ArrowRight className="h-4 w-4" />
            </span>
          </Link>

          <Link
            to="/portal"
            className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-card transition hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-lg"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <Users className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-lg font-bold text-slate-900">Passenger Portal</h2>
            <p className="mt-1 flex-1 text-sm leading-relaxed text-slate-500">
              For passengers. View routes and stops, check predicted crowding and submit complaints.
            </p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-teal-600 group-hover:text-teal-700">
              Open Passenger Portal <ArrowRight className="h-4 w-4" />
            </span>
          </Link>
        </div>

        <p className="mt-10 text-center text-xs text-slate-400">
          Prototype only · Simulated data · No live GPS tracking or live traffic
        </p>
      </main>
    </div>
  );
}
