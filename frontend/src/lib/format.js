// Formatting helpers used by pages and components.

export function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return Number(value).toLocaleString('en-IN');
}

export function formatCompact(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return '—';
  if (num >= 100000) return `${(num / 100000).toFixed(2)} L`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)} K`;
  return String(num);
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatSigned(value, suffix = '') {
  const num = Number(value);
  if (Number.isNaN(num)) return '—';
  const sign = num > 0 ? '+' : '';
  return `${sign}${num}${suffix}`;
}

export function crowdingLevel(occupancyPct) {
  if (occupancyPct >= 90) return 'High';
  if (occupancyPct >= 75) return 'Moderate';
  return 'Low';
}

export function complaintCode(id) {
  return `#C-${String(id).padStart(3, '0')}`;
}
