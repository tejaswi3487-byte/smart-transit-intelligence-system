// Bar chart for average occupancy by hour with a full-capacity reference line.

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CROWDING_THRESHOLD_PCT, occupancyByHour } from '../data/sampleData';

function barColor(occupancyPct) {
  if (occupancyPct >= 100) return '#e11d48';
  if (occupancyPct >= CROWDING_THRESHOLD_PCT) return '#f59e0b';
  return '#14b8a6';
}

export default function OccupancyByHourChart({ data = occupancyByHour, heightClass = 'h-72' }) {
  return (
    <div className={heightClass}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 16, right: 12, left: -12, bottom: 0 }}>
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
            tickFormatter={(value) => `${value}%`}
            width={48}
          />
          <Tooltip
            formatter={(value) => [`${value}%`, 'Occupancy']}
            contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', fontSize: 12 }}
          />
          <ReferenceLine
            y={100}
            stroke="#e11d48"
            strokeDasharray="4 4"
            label={{
              value: 'Full capacity (100%)',
              position: 'insideTopRight',
              fontSize: 11,
              fill: '#e11d48',
            }}
          />
          <Bar dataKey="occupancyPct" radius={[5, 5, 0, 0]} barSize={16}>
            {data.map((entry) => (
              <Cell key={entry.hour} fill={barColor(entry.occupancyPct)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
