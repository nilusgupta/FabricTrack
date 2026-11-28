import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, CalendarClock, Factory, Inbox, Link2Off } from 'lucide-react';

const STATUS = {
  received: { label: 'Order received', note: 'Your order is being prepared for production.', icon: Inbox, tone: 'text-zinc-700 bg-zinc-100' },
  scheduled: { label: 'Scheduled for production', note: 'Your order has a confirmed production slot.', icon: CalendarClock, tone: 'text-sky-800 bg-sky-50' },
  in_production: { label: 'In production', note: 'Your fabric is being printed and finished.', icon: Factory, tone: 'text-amber-800 bg-amber-50' },
  completed: { label: 'Production complete', note: 'Your order has finished production.', icon: CheckCircle2, tone: 'text-emerald-800 bg-emerald-50' },
  closed: { label: 'Closed', note: 'This order is closed.', icon: CheckCircle2, tone: 'text-zinc-700 bg-zinc-100' },
};
const STEPS = ['received', 'scheduled', 'in_production', 'completed'];

const longDate = (iso) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

export default function TrackProgressPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${process.env.REACT_APP_BACKEND_URL}/api/public/progress/${encodeURIComponent(token)}`)
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.detail || 'This link is not valid'); setData(j); })
      .catch(e => setError(e.message));
  }, [token]);

  if (error) {
    return (
      <div className="min-h-screen bg-zinc-50 grid place-items-center p-6" data-testid="track-error">
        <div className="text-center max-w-sm">
          <Link2Off className="w-10 h-10 text-zinc-400 mx-auto" />
          <h1 className="mt-4 text-xl font-semibold text-zinc-900">{error}</h1>
          <p className="mt-2 text-sm text-zinc-500">Please ask your contact for a new progress link.</p>
        </div>
      </div>
    );
  }
  if (!data) return <div className="min-h-screen bg-zinc-50 grid place-items-center text-sm text-zinc-400">Loading…</div>;

  const meta = STATUS[data.status] || STATUS.received;
  const Icon = meta.icon;
  const stepIdx = STEPS.indexOf(data.status);
  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-5" data-testid="track-page">
      <div className="w-full max-w-md bg-white border border-zinc-200 rounded-sm shadow-sm">
        <div className="px-6 pt-6 pb-4 border-b border-zinc-100">
          <p className="text-[11px] uppercase tracking-[0.2em] text-zinc-400">Order progress</p>
          <p className="mt-1 text-sm text-zinc-600" data-testid="track-reference">Reference #{data.reference}</p>
        </div>
        <div className="px-6 py-6 space-y-6">
          <div className={`flex items-center gap-3 rounded-sm px-4 py-3 ${meta.tone}`} data-testid="track-status">
            <Icon className="w-6 h-6 shrink-0" />
            <div>
              <div className="font-semibold">{meta.label}</div>
              <div className="text-xs opacity-80">{meta.note}</div>
            </div>
          </div>
          {stepIdx >= 0 && (
            <div className="flex items-center gap-1" data-testid="track-steps">
              {STEPS.map((s, i) => <div key={s} className={`h-1.5 flex-1 rounded-full ${i <= stepIdx ? 'bg-zinc-900' : 'bg-zinc-200'}`} title={STATUS[s].label} />)}
            </div>
          )}
          <div data-testid="track-expected">
            <p className="text-xs uppercase tracking-wide text-zinc-400">{data.status === 'completed' ? 'Completed on' : 'Expected completion'}</p>
            <p className="mt-1 text-2xl font-bold text-zinc-900 tracking-tight">{data.expected_date ? longDate(data.expected_date) : 'To be confirmed'}</p>
            {data.status !== 'completed' && data.expected_date && <p className="mt-1 text-xs text-zinc-500">Estimated from the current production plan and may change.</p>}
          </div>
        </div>
        <div className="px-6 py-3 border-t border-zinc-100 text-[11px] text-zinc-400 flex justify-between">
          <span>{data.updated_at ? `Updated ${longDate(data.updated_at)}` : ''}</span>
          <span data-testid="track-link-expiry">Link valid until {longDate(data.link_expires_at)}</span>
        </div>
      </div>
    </div>
  );
}
