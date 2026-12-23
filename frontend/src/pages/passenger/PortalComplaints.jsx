// Passenger complaints page: submit a complaint and read recent complaints.
// Complaints are stored in SQLite through the Flask API.

import { RefreshCw } from 'lucide-react';
import Badge, { COMPLAINT_STATUS_TONE } from '../../components/Badge';
import Card from '../../components/Card';
import ComplaintForm from '../../components/ComplaintForm';
import Notice from '../../components/Notice';
import PageHeader from '../../components/PageHeader';
import useComplaints from '../../hooks/useComplaints';
import { complaintCode, formatDateTime } from '../../lib/format';

export default function PortalComplaints() {
  const { complaints, loading, error, reload, addComplaint } = useComplaints();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Complaints"
        description="Report a problem with your trip. The transport team can see your complaint in the admin dashboard."
        badge={<Badge tone="teal">Saved to SQLite</Badge>}
      />

      {error && <Notice tone="warning">{error}</Notice>}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card
          className="lg:col-span-2"
          title="Submit a complaint"
          subtitle="Takes less than a minute"
        >
          <ComplaintForm onSubmit={addComplaint} />
        </Card>

        <Card
          className="lg:col-span-3"
          title="Recent complaints"
          subtitle="Newest first · from the local database"
          padded={false}
          action={
            <button type="button" onClick={reload} disabled={loading} className="btn-secondary !px-3 !py-1.5">
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          }
        >
          {loading && (
            <p className="px-5 py-10 text-center text-sm text-slate-500">Loading complaints…</p>
          )}

          {!loading && complaints.length === 0 && (
            <p className="px-5 py-10 text-center text-sm text-slate-500">
              No complaints yet. Be the first to send feedback.
            </p>
          )}

          {!loading && complaints.length > 0 && (
            <ul className="thin-scroll max-h-[560px] divide-y divide-slate-100 overflow-y-auto px-5">
              {complaints.map((item) => (
                <li key={item.id} className="py-4 first:pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">
                      {item.passenger}{' '}
                      <span className="font-normal text-slate-400">{complaintCode(item.id)}</span>
                    </p>
                    <Badge tone={COMPLAINT_STATUS_TONE[item.status] || 'neutral'} dot>
                      {item.status}
                    </Badge>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    {item.route && <Badge tone="info">{item.route}</Badge>}
                    <span>{item.category}</span>
                    {item.stop && (
                      <>
                        <span>·</span>
                        <span>{item.stop}</span>
                      </>
                    )}
                    <span>·</span>
                    <span>{formatDateTime(item.createdAt)}</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
