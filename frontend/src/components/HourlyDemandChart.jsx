// Area chart for hourly passenger demand (predicted vs reported boardings).

import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { hourlyDemand } from '../data/sampleData';
import { formatNumber } from '../lib/format';

export default function HourlyDemandChart({ data = hourlyDemand, heightClass = 'h-72' }) {
  return (
    <div className={heightClass}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id="predictedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="actualFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.22} />
              <stop offset="95%" stopColor="#14b8a6" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis
            dataKey="hour"
            tick={{ fontSize: 11, fill: '#64748b' }}
            tickLine={false}
            axisLine={{ stroke: '#e2e8f0' }}
            interval="preserveStartEnd"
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
          <Area
            type="monotone"
            dataKey="predicted"
            name="Predicted"
            stroke="#2563eb"
            strokeWidth={2.5}
            fill="url(#predictedFill)"
          />
          <Area
            type="monotone"
            dataKey="actual"
            name="Reported (sample)"
            stroke="#14b8a6"
            strokeWidth={2}
            fill="url(#actualFill)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
