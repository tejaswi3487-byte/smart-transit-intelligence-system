// Thin horizontal progress bar used for occupancy and share values.

const TONES = {
  blue: 'bg-brand-500',
  teal: 'bg-teal-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  emerald: 'bg-emerald-500',
  slate: 'bg-slate-400',
};

export default function ProgressBar({ value, max = 100, tone = 'blue', className = '' }) {
  const percent = Math.max(0, Math.min(100, (Number(value) / Number(max)) * 100));
  return (
    <div
      className={`h-2 w-full overflow-hidden rounded-full bg-slate-100 ${className}`}
      role="presentation"
    >
      <div
        className={`h-full rounded-full transition-all ${TONES[tone] || TONES.blue}`}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}
