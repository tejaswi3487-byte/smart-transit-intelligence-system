// White content card with an optional header row.

export default function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
  bodyClassName = '',
  padded = true,
}) {
  return (
    <section className={`min-w-0 rounded-xl border border-slate-200 bg-white shadow-card ${className}`}>
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={`${padded ? 'p-5' : ''} ${bodyClassName}`}>{children}</div>
    </section>
  );
}
