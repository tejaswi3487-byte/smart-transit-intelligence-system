// Passenger demand forecasting page.
// Predictions come from the saved scikit-learn RandomForestRegressor in the Flask
// backend (/api/demand/forecast and /api/demand/predict). All data is synthetic.

import { useCallback, useEffect, useState } from 'react';
import { BrainCircuit, Clock, Flame, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import Badge from '../../components/Badge';
import Card from '../../components/Card';
import DataTable from '../../components/DataTable';
import Notice from '../../components/Notice';
import PageHeader from '../../components/PageHeader';
import StatCard from '../../components/StatCard';
import { apiRequest } from '../../lib/api';
import { formatDateTime, formatNumber } from '../../lib/format';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WINDOW_ORDER = ['morning', 'midday', 'evening', 'night'];
const WINDOW_SHORT = {
  morning: 'Morning',
  midday: 'Afternoon',
  evening: 'Evening',
  night: 'Night',
};

function shortDate(isoDate) {
  if (!isoDate) return '—';
  const [, month, day] = isoDate.split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day} ${names[Number(month) - 1] || month}`;
}

function longDate(isoDate) {
  if (!isoDate) return '—';
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function windowShort(id) {
  return WINDOW_SHORT[id] || id;
}

const selectClass = 'input-field';

export default function Demand() {
  const [forecast, setForecast] = useState(null);
  const [forecastError, setForecastError] = useState(null);
  const [loading, setLoading] = useState(true);

  const [daySelection, setDaySelection] = useState('');
  const [specialEvent, setSpecialEvent] = useState(false);
  const [routeFilter, setRouteFilter] = useState('all');
  const [windowFilter, setWindowFilter] = useState('all');

  const [evaluation, setEvaluation] = useState(null);
  const [evaluationError, setEvaluationError] = useState(null);

  const [predictForm, setPredictForm] = useState({
    routeId: 'R-101',
    dayOfWeek: 'Monday',
    timeWindow: 'morning',
    specialEvent: false,
  });
  const [predictResult, setPredictResult] = useState(null);
  const [predictError, setPredictError] = useState(null);
  const [predicting, setPredicting] = useState(false);

  const loadForecast = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (daySelection) params.set('dayOfWeek', daySelection);
      if (specialEvent) params.set('specialEvent', 'true');
      const query = params.toString();
      const data = await apiRequest(`/demand/forecast${query ? `?${query}` : ''}`);
      setForecast(data);
      setForecastError(null);
    } catch (error) {
      setForecastError(error.message || 'Cannot reach the backend.');
    } finally {
      setLoading(false);
    }
  }, [daySelection, specialEvent]);

  useEffect(() => {
    loadForecast();
  }, [loadForecast]);

  useEffect(() => {
    let active = true;
    apiRequest('/demand/evaluation')
      .then((data) => {
        if (active) {
          setEvaluation(data);
          setEvaluationError(null);
        }
      })
      .catch((error) => {
        if (active) setEvaluationError(error.message || 'Cannot load model evaluation.');
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePredict = async (event) => {
    event.preventDefault();
    setPredicting(true);
    setPredictError(null);
    try {
      const data = await apiRequest('/demand/predict', {
        method: 'POST',
        body: JSON.stringify(predictForm),
      });
      setPredictResult(data);
    } catch (error) {
      setPredictResult(null);
      setPredictError(error.message || 'Prediction failed.');
    } finally {
      setPredicting(false);
    }
  };

  const resetFilters = () => {
    setRouteFilter('all');
    setWindowFilter('all');
    setDaySelection('');
    setSpecialEvent(false);
  };

  const header = (
    <PageHeader
      title="Passenger Demand Forecasting"
      description="Predict expected passengers for each route and time window with the trained Random Forest model."
      badge={<Badge tone="info">Trained model · RandomForestRegressor</Badge>}
    />
  );

  if (forecastError && !forecast) {
    return (
      <div className="space-y-6">
        {header}
        <Notice tone="danger">
          {forecastError} Start the Flask backend to load predictions from the saved model.
        </Notice>
      </div>
    );
  }

  if (!forecast) {
    return (
      <div className="space-y-6">
        {header}
        <Card title="Loading predictions">
          <p className="text-sm text-slate-500">
            Loading {loading ? 'predictions from the saved model' : 'data'}…
          </p>
        </Card>
      </div>
    );
  }

  const dayValue = daySelection || forecast.dayOfWeek;
  const windows = forecast.windows || [];
  const windowLabelById = Object.fromEntries(windows.map((item) => [item.id, item.label]));
  const routeTotals = forecast.routeTotals || [];

  const filteredPredictions = (forecast.predictions || []).filter(
    (item) =>
      (routeFilter === 'all' || item.route === routeFilter) &&
      (windowFilter === 'all' || item.timeWindow === windowFilter),
  );

  const filteredRouteTotals = routeTotals
    .filter((item) => routeFilter === 'all' || item.route === routeFilter)
    .map((item) =>
      windowFilter === 'all'
        ? item
        : {
            ...item,
            predicted: item.windows?.[windowFilter] ?? 0,
            peakWindow: windowFilter,
            peakWindowLabel: windowLabelById[windowFilter] || windowFilter,
          },
    )
    .sort((a, b) => b.predicted - a.predicted);

  const filteredWindowTotals = (forecast.windowTotals || [])
    .filter((item) => windowFilter === 'all' || item.timeWindow === windowFilter)
    .map((item) => ({
      ...item,
      shortLabel: windowShort(item.timeWindow),
      predicted:
        routeFilter === 'all'
          ? item.predicted
          : filteredPredictions
              .filter((prediction) => prediction.timeWindow === item.timeWindow)
              .reduce((sum, prediction) => sum + prediction.passengers, 0),
    }));

  const filteredTotal = filteredRouteTotals.reduce((sum, item) => sum + item.predicted, 0);
  const peakWindow = [...filteredWindowTotals].sort((a, b) => b.predicted - a.predicted)[0];
  const topRoute = filteredRouteTotals[0];
  const routeDailyTotal = Object.fromEntries(
    routeTotals.map((item) => [item.route, item.predicted]),
  );

  const routeChartData = filteredRouteTotals.map((item) => ({
    route: item.route,
    routeName: item.routeName,
    predicted: item.predicted,
  }));

  const routeColumns = [
    {
      key: 'route',
      header: 'Route',
      render: (row) => <Badge tone="info">{row.route}</Badge>,
    },
    {
      key: 'routeName',
      header: 'Route name',
      render: (row) => (
        <span className="whitespace-nowrap font-medium text-slate-800">{row.routeName}</span>
      ),
    },
    {
      key: 'timeWindow',
      header: 'Time window',
      render: (row) => (
        <span className="whitespace-nowrap text-slate-600">
          {row.timeWindowLabel || windowShort(row.timeWindow)}
        </span>
      ),
    },
    {
      key: 'passengers',
      header: 'Predicted passengers',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-slate-900">{formatNumber(row.passengers)}</span>
      ),
    },
    {
      key: 'share',
      header: 'Share of route day',
      align: 'right',
      render: (row) => {
        const total = windowFilter === 'all' ? routeDailyTotal[row.route] : row.passengers;
        if (!total) return '—';
        return `${Math.round((row.passengers / total) * 100)}%`;
      },
    },
  ];

  const highDemandColumns = [
    {
      key: 'rank',
      header: '#',
      render: (row) => <span className="text-slate-500">{row.rank}</span>,
    },
    {
      key: 'route',
      header: 'Route',
      render: (row) => <Badge tone="info">{row.route}</Badge>,
    },
    {
      key: 'routeName',
      header: 'Route name',
      render: (row) => <span className="font-medium text-slate-800">{row.routeName}</span>,
    },
    {
      key: 'predicted',
      header: 'Predicted',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-slate-900">{formatNumber(row.predicted)}</span>
      ),
    },
    {
      key: 'peak',
      header: 'Peak window',
      render: (row) => (
        <span className="whitespace-nowrap text-slate-500">{row.peakWindowLabel}</span>
      ),
    },
  ];

  const highDemandRows = filteredRouteTotals.slice(0, 5).map((item, index) => ({
    ...item,
    rank: index + 1,
  }));

  // Held-out actual vs predicted rows filtered by route and window.
  const holdoutRows = evaluation?.holdout || [];
  const filteredHoldout = holdoutRows
    .filter(
      (row) =>
        (routeFilter === 'all' || row.route === routeFilter) &&
        (windowFilter === 'all' || row.timeWindow === windowFilter),
    )
    .map((row) => ({
      ...row,
      key: `${row.date}|${row.route}|${row.timeWindow}`,
      windowLabel: windowShort(row.timeWindow),
    }));

  const comparisonMap = new Map();
  filteredHoldout.forEach((row) => {
    const key = `${row.date}|${row.timeWindow}`;
    const entry = comparisonMap.get(key) || {
      key,
      date: row.date,
      timeWindow: row.timeWindow,
      label: `${shortDate(row.date)} · ${windowShort(row.timeWindow)}`,
      actual: 0,
      predicted: 0,
      baseline: 0,
      rows: 0,
    };
    entry.actual += row.actual;
    entry.predicted += row.predicted;
    entry.baseline += row.baseline;
    entry.rows += 1;
    comparisonMap.set(key, entry);
  });
  const comparisonData = [...comparisonMap.values()].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      WINDOW_ORDER.indexOf(a.timeWindow) - WINDOW_ORDER.indexOf(b.timeWindow),
  );

  const holdoutColumns = [
    {
      key: 'date',
      header: 'Date',
      render: (row) => <span className="whitespace-nowrap text-slate-600">{row.date}</span>,
    },
    {
      key: 'route',
      header: 'Route',
      render: (row) => <Badge tone="info">{row.route}</Badge>,
    },
    {
      key: 'windowLabel',
      header: 'Window',
      render: (row) => <span className="whitespace-nowrap">{row.windowLabel}</span>,
    },
    {
      key: 'actual',
      header: 'Actual',
      align: 'right',
      render: (row) => <span className="font-semibold text-slate-900">{formatNumber(row.actual)}</span>,
    },
    {
      key: 'predicted',
      header: 'Predicted',
      align: 'right',
      render: (row) => (
        <span className="font-semibold text-brand-700">{formatNumber(row.predicted)}</span>
      ),
    },
    {
      key: 'baseline',
      header: 'Baseline',
      align: 'right',
      render: (row) => <span className="text-slate-500">{formatNumber(row.baseline)}</span>,
    },
  ];

  const byRouteColumns = [
    {
      key: 'route',
      header: 'Route',
      render: (row) => <Badge tone="info">{row.route}</Badge>,
    },
    {
      key: 'rows',
      header: 'Held-out rows',
      align: 'right',
      render: (row) => row.rows,
    },
    {
      key: 'mae',
      header: 'Model MAE',
      align: 'right',
      render: (row) => <span className="font-semibold text-slate-900">{row.mae}</span>,
    },
    {
      key: 'rmse',
      header: 'Model RMSE',
      align: 'right',
      render: (row) => <span className="font-semibold text-slate-900">{row.rmse}</span>,
    },
    {
      key: 'baselineMae',
      header: 'Baseline MAE',
      align: 'right',
      render: (row) => <span className="text-slate-500">{row.baselineMae}</span>,
    },
    {
      key: 'baselineRmse',
      header: 'Baseline RMSE',
      align: 'right',
      render: (row) => <span className="text-slate-500">{row.baselineRmse}</span>,
    },
  ];

  const modelMetrics = evaluation?.modelMetrics || forecast.modelMetrics || {};
  const baselineMetrics = evaluation?.baselineMetrics || forecast.baselineMetrics || {};
  const dataset = evaluation?.dataset;

  return (
    <div className="space-y-6">
      {header}

      <Notice tone="warning">
        <strong>Synthetic data.</strong> Predictions come from a saved RandomForestRegressor
        trained on simulated demand history stored in SQLite. Error scores below are measured on
        simulated held-out days. Good scores on this synthetic dataset do not show that the model
        is accurate for real-world public transport.
      </Notice>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={TrendingUp}
          label="Predicted demand"
          value={formatNumber(filteredTotal)}
          hint={`${longDate(forecast.forecastDate)} · ${forecast.dayOfWeek}${
            forecast.specialEvent ? ' · special event' : ''
          }`}
          tone="blue"
        />
        <StatCard
          icon={Clock}
          label="Peak time window"
          value={peakWindow ? peakWindow.shortLabel : '—'}
          hint={
            peakWindow
              ? `${formatNumber(peakWindow.predicted)} predicted passengers`
              : 'No window selected'
          }
          tone="teal"
        />
        <StatCard
          icon={Flame}
          label="Top route"
          value={topRoute ? topRoute.route : '—'}
          hint={
            topRoute
              ? `${formatNumber(topRoute.predicted)} passengers · ${topRoute.routeName}`
              : 'No route selected'
          }
          tone="amber"
        />
        <StatCard
          icon={BrainCircuit}
          label="Held-out error (MAE / RMSE)"
          value={`${modelMetrics.mae ?? '—'} / ${modelMetrics.rmse ?? '—'}`}
          hint={`Baseline MAE ${baselineMetrics.mae ?? '—'} · synthetic data`}
          tone="indigo"
        />
      </div>

      <Card
        title="Filters"
        subtitle="Route and time-window filters update the view. Day and special-event changes ask the model again."
        action={
          <button
            type="button"
            onClick={resetFilters}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
          >
            Reset filters
          </button>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label htmlFor="demand-route" className="mb-1 block text-sm font-medium text-slate-700">
              Route
            </label>
            <select
              id="demand-route"
              value={routeFilter}
              onChange={(event) => setRouteFilter(event.target.value)}
              className={selectClass}
            >
              <option value="all">All routes ({routeTotals.length})</option>
              {routeTotals.map((item) => (
                <option key={item.route} value={item.route}>
                  {item.route} · {item.routeName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="demand-window" className="mb-1 block text-sm font-medium text-slate-700">
              Time window
            </label>
            <select
              id="demand-window"
              value={windowFilter}
              onChange={(event) => setWindowFilter(event.target.value)}
              className={selectClass}
            >
              <option value="all">All time windows</option>
              {windows.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} ({item.start}–{item.end})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="demand-day" className="mb-1 block text-sm font-medium text-slate-700">
              Day of week
            </label>
            <select
              id="demand-day"
              value={dayValue}
              onChange={(event) => setDaySelection(event.target.value)}
              className={selectClass}
            >
              {DAYS.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-500">
              Forecast date: {longDate(forecast.forecastDate)} ({forecast.dayType})
            </p>
          </div>

          <div className="flex flex-col justify-center">
            <span className="mb-1 block text-sm font-medium text-slate-700">Special event</span>
            <label className="inline-flex items-center gap-2 text-sm text-slate-600">
              <input
                id="demand-event"
                type="checkbox"
                checked={specialEvent}
                onChange={(event) => setSpecialEvent(event.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              Treat this day as a special event
            </label>
            <p className="mt-1 text-xs text-slate-500">
              {forecast.specialEvent ? 'Special-event flag is on.' : 'Normal day.'}
            </p>
          </div>
        </div>
        {loading && (
          <p className="mt-3 text-xs font-medium text-brand-600">Updating predictions from the model…</p>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="Demand by time window"
          subtitle={`Morning, afternoon (midday), evening and night — ${forecast.dayOfWeek}, ${shortDate(
            forecast.forecastDate,
          )}`}
        >
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={filteredWindowTotals}
                margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={{ stroke: '#e2e8f0' }}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(value) => formatNumber(value)}
                  width={56}
                />
                <Tooltip
                  formatter={(value) => [formatNumber(value), 'Predicted passengers']}
                  labelFormatter={(label, payload) => {
                    const item = payload?.[0]?.payload;
                    return item ? `${item.label} (${item.start}–${item.end})` : label;
                  }}
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Bar dataKey="predicted" name="Predicted passengers" fill="#2563eb" radius={[6, 6, 0, 0]} barSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Predicted boardings from the saved RandomForestRegressor for the selected route filter.
          </p>
        </Card>

        <Card
          title="High-demand routes"
          subtitle={`Top routes by predicted passengers for ${forecast.dayOfWeek}, ${shortDate(
            forecast.forecastDate,
          )}`}
          padded={false}
        >
          <DataTable
            columns={highDemandColumns}
            rows={highDemandRows}
            keyField="route"
            maxHeightClass="max-h-[320px]"
            emptyText="No routes match the current filters."
          />
          <p className="px-5 py-3 text-xs text-slate-400">
            Top 5 routes in the current filter. Held-out accuracy on synthetic data:{' '}
            MAE {modelMetrics.mae ?? '—'}, RMSE {modelMetrics.rmse ?? '—'}.
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="Predicted demand by route"
          subtitle={`Daily predicted boardings${windowFilter === 'all' ? '' : ` in ${windowShort(windowFilter)}`}`}
        >
          <div className="h-[380px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={routeChartData}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickFormatter={(value) => formatNumber(value)}
                />
                <YAxis
                  type="category"
                  dataKey="route"
                  width={52}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  formatter={(value, _name, item) => [
                    formatNumber(value),
                    item?.payload?.routeName ?? 'Predicted',
                  ]}
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Bar dataKey="predicted" name="Predicted passengers" fill="#2563eb" radius={[0, 6, 6, 0]} barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card
          title="Route-wise demand predictions"
          subtitle="Expected passengers for each route and time window"
          padded={false}
        >
          <DataTable
            columns={routeColumns}
            rows={filteredPredictions}
            keyField="key"
            maxHeightClass="max-h-[380px]"
            emptyText="No predictions match the current filters."
          />
          <p className="px-5 py-3 text-xs text-slate-400">
            Forecast date {longDate(forecast.forecastDate)} · {forecast.dayOfWeek} ·{' '}
            {forecast.modelName} · synthetic forecast
          </p>
        </Card>
      </div>

      <Card
        title="Actual vs predicted demand — held-out synthetic days"
        subtitle="RandomForestRegressor compared with the historical-average baseline on the last 3 simulated days"
        badge={<Badge tone="warning">Synthetic data</Badge>}
      >
        {evaluationError && (
          <Notice tone="warning" className="mb-4">
            {evaluationError}
          </Notice>
        )}
        {comparisonData.length === 0 ? (
          <p className="text-sm text-slate-500">No held-out rows match the current filters.</p>
        ) : (
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={{ stroke: '#e2e8f0' }}
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                  height={56}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(value) => formatNumber(value)}
                  width={56}
                />
                <Tooltip
                  formatter={(value) => formatNumber(value)}
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                <Bar dataKey="actual" name="Actual (simulated)" fill="#14b8a6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="predicted" name="Predicted (Random Forest)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="baseline" name="Baseline (route-window average)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="mt-2 text-xs text-slate-400">
          Totals are aggregated by date and time window for the current route/window filters. The
          chart uses simulated held-out demand only.
        </p>

        <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
          <DataTable
            columns={holdoutColumns}
            rows={[...filteredHoldout].sort(
              (a, b) =>
                a.date.localeCompare(b.date) ||
                a.route.localeCompare(b.route) ||
                WINDOW_ORDER.indexOf(a.timeWindow) - WINDOW_ORDER.indexOf(b.timeWindow),
            )}
            keyField="key"
            maxHeightClass="max-h-[320px]"
            emptyText="No held-out rows match the current filters."
          />
        </div>
      </Card>

      <Card
        title="Model vs baseline performance on held-out data"
        subtitle="Chronological split: earliest 18 simulated days train, last 3 days held out"
        badge={<Badge tone="warning">Synthetic data · not real-world accuracy</Badge>}
      >
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="min-w-0 space-y-4 lg:col-span-2">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-medium text-slate-500">Model MAE</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{modelMetrics.mae ?? '—'}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">passengers</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-medium text-slate-500">Model RMSE</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{modelMetrics.rmse ?? '—'}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">passengers</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-medium text-slate-500">Model MAPE</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">
                  {modelMetrics.mapePct ?? '—'}%
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">percentage error</p>
              </div>
            </div>

            <dl className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/50 p-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Model</dt>
                <dd className="text-right font-semibold text-slate-800">
                  {evaluation?.model || forecast.modelName}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Baseline method</dt>
                <dd className="text-right font-semibold text-slate-800">
                  {evaluation?.baselineMethod || 'Historical average per route and window'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Baseline error</dt>
                <dd className="text-right font-semibold text-slate-800">
                  MAE {baselineMetrics.mae ?? '—'} · RMSE {baselineMetrics.rmse ?? '—'}
                  <span className="block text-xs font-normal text-slate-500">
                    MAPE {baselineMetrics.mapePct ?? '—'}%
                  </span>
                </dd>
              </div>
              {dataset && (
                <>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Training records</dt>
                    <dd className="text-right font-semibold text-slate-800">
                      {formatNumber(dataset.trainRows)}
                      <span className="block text-xs font-normal text-slate-500">
                        {dataset.trainDays} days · {dataset.trainStart} to {dataset.trainEnd}
                      </span>
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Test records</dt>
                    <dd className="text-right font-semibold text-slate-800">
                      {formatNumber(dataset.testRows)}
                      <span className="block text-xs font-normal text-slate-500">
                        {dataset.testDays} days · {dataset.testStart} to {dataset.testEnd}
                      </span>
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500">Split method</dt>
                    <dd className="max-w-[220px] text-right text-xs font-medium text-slate-700">
                      {dataset.splitMethod}
                    </dd>
                  </div>
                </>
              )}
              {evaluation?.trainedAt && (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Model saved</dt>
                  <dd className="text-right text-xs font-medium text-slate-700">
                    {formatDateTime(evaluation.trainedAt)}
                  </dd>
                </div>
              )}
            </dl>

            <p className="text-xs leading-relaxed text-slate-400">
              {evaluation?.note ||
                'Synthetic-data result. Held-out scores compare the model with a simple baseline on simulated demand and do not prove real-world accuracy.'}
            </p>
          </div>

          <div className="min-w-0 lg:col-span-3">
            <p className="mb-2 text-sm font-semibold text-slate-800">
              Error by route on held-out simulated days
            </p>
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <DataTable
                columns={byRouteColumns}
                rows={evaluation?.byRoute || []}
                keyField="route"
                maxHeightClass="max-h-[400px]"
                emptyText="Evaluation data is not available."
              />
            </div>
            <p className="mt-2 text-xs text-slate-400">
              MAE and RMSE are in passengers per route and time window. Lower is better. The same
              metric functions are used for the model and the baseline.
            </p>
          </div>
        </div>
      </Card>

      <Card
        title="Single route prediction (API)"
        subtitle="Calls POST /api/demand/predict with route, day, time window and special-event flag"
      >
        <form onSubmit={handlePredict} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5 xl:items-end">
          <div>
            <label htmlFor="predict-route" className="mb-1 block text-sm font-medium text-slate-700">
              Route ID
            </label>
            <select
              id="predict-route"
              value={predictForm.routeId}
              onChange={(event) =>
                setPredictForm((previous) => ({ ...previous, routeId: event.target.value }))
              }
              className={selectClass}
            >
              {routeTotals.map((item) => (
                <option key={item.route} value={item.route}>
                  {item.route} · {item.routeName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="predict-day" className="mb-1 block text-sm font-medium text-slate-700">
              Day of week
            </label>
            <select
              id="predict-day"
              value={predictForm.dayOfWeek}
              onChange={(event) =>
                setPredictForm((previous) => ({ ...previous, dayOfWeek: event.target.value }))
              }
              className={selectClass}
            >
              {DAYS.map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="predict-window" className="mb-1 block text-sm font-medium text-slate-700">
              Time window
            </label>
            <select
              id="predict-window"
              value={predictForm.timeWindow}
              onChange={(event) =>
                setPredictForm((previous) => ({ ...previous, timeWindow: event.target.value }))
              }
              className={selectClass}
            >
              {windows.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <label className="inline-flex items-center gap-2 pb-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={predictForm.specialEvent}
              onChange={(event) =>
                setPredictForm((previous) => ({
                  ...previous,
                  specialEvent: event.target.checked,
                }))
              }
              className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            Special event
          </label>
          <button
            type="submit"
            disabled={predicting}
            className="btn-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            {predicting ? 'Predicting…' : 'Predict demand'}
          </button>
        </form>

        {predictError && (
          <Notice tone="danger" className="mt-4">
            {predictError}
          </Notice>
        )}

        {predictResult && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <div>
                <p className="text-xs font-medium text-slate-500">Predicted passengers</p>
                <p className="text-3xl font-bold text-slate-900">
                  {formatNumber(predictResult.predictedPassengers)}
                </p>
              </div>
              <dl className="grid flex-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt className="text-xs text-slate-500">Status</dt>
                  <dd className="font-semibold text-emerald-600">{predictResult.status}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Selected route</dt>
                  <dd className="font-semibold text-slate-800">
                    {predictResult.selectedRoute} · {predictResult.routeName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Selected time window</dt>
                  <dd className="font-semibold text-slate-800">
                    {predictResult.timeWindowLabel || predictResult.selectedTimeWindow}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Day / forecast date</dt>
                  <dd className="font-semibold text-slate-800">
                    {predictResult.dayOfWeek} · {predictResult.forecastDate}
                    {predictResult.specialEvent ? ' · special event' : ''}
                  </dd>
                </div>
              </dl>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Model: {predictResult.model} · synthetic data forecast. These model predictions are
              also available to the allocation module through GET /api/allocation
              (modelForecast and modelPredictedDemand).
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
