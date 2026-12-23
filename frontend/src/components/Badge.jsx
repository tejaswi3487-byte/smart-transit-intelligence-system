// Small status pill used in tables, cards and headers.

const TONES = {
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  warning: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  danger: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  info: 'bg-brand-50 text-brand-700 ring-brand-600/20',
  teal: 'bg-teal-50 text-teal-700 ring-teal-600/20',
  neutral: 'bg-slate-100 text-slate-600 ring-slate-500/20',
};

const DOTS = {
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
  info: 'bg-brand-500',
  teal: 'bg-teal-500',
  neutral: 'bg-slate-400',
};

export const BUS_STATUS_TONE = {
  'On Route': 'info',
  Available: 'success',
  Maintenance: 'warning',
};

export const COMPLAINT_STATUS_TONE = {
  Open: 'danger',
  'In Progress': 'warning',
  Resolved: 'success',
};

export const SEVERITY_TONE = {
  High: 'danger',
  Medium: 'warning',
  Low: 'success',
};

export const CROWDING_TONE = {
  High: 'danger',
  Moderate: 'warning',
  Low: 'success',
};

export const PRIORITY_TONE = {
  High: 'danger',
  Medium: 'warning',
  Low: 'neutral',
};

export default function Badge({ tone = 'neutral', dot = false, children, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
        TONES[tone] || TONES.neutral
      } ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${DOTS[tone] || DOTS.neutral}`} />}
      {children}
    </span>
  );
}
