import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../../lib/api';
import { Kpi, n0, pct } from './ui';
import { GreyAlerts } from './GreyAlerts';

export default function PrintDashboard({ refreshKey }) {
  const navigate = useNavigate();
  const [d, setD] = useState(null);
  useEffect(() => { api.get('/pp/dashboard').then(r => setD(r.data)); }, [refreshKey]);
  if (!d) return <div className="py-16 text-center text-sm text-zinc-400">Loading…</div>;
  const starving = d.days_ready < d.target_days;
  return (
    <div className="space-y-5" data-testid="pp-dashboard">
      <GreyAlerts refreshKey={refreshKey} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi testId="kpi-days-ready" label="Days of ready work in front of printer" value={d.days_ready.toFixed(2)} tone={starving ? 'text-rose-600' : 'text-emerald-700'}
          hint={starving ? `Below target of ${d.target_days} – printer will run out. Chase approvals / files.` : `At or above target of ${d.target_days}.`} />
        <Kpi testId="kpi-ready" label="Approved metres ready to print" value={n0(d.ready_meters)} hint="PT + files + approval done, not yet printed." />
        <Kpi testId="kpi-fresh" label="Fresh metres to plan per day" value={n0(d.fresh_per_day)} hint="Fill the printer up to this, not more." />
        <Kpi testId="kpi-bottleneck" label="Line bottleneck" value={d.bottleneck || '—'} hint={`Line supports ${n0(d.max_print)} m print/day.`} />
        <Kpi testId="kpi-waiting" label="Metres waiting (not ready)" value={n0(d.waiting_meters)} hint="Chase parties for approvals / files." />
        <Kpi testId="kpi-approval" label="Open lots waiting for approval" value={d.lots_waiting_approval} tone={d.approval_overdue ? 'text-amber-600' : ''} hint={`${d.approval_overdue} waiting longer than the follow-up limit.`} />
        <Kpi testId="kpi-overdue" label="Overdue lots" value={d.overdue_lots} tone={d.overdue_lots ? 'text-rose-600' : ''} hint="Give these first slots on the printer." />
        <Kpi testId="kpi-due-soon" label="Lots due in next 2 days" value={d.due_soon} tone={d.due_soon ? 'text-amber-600' : ''} hint="Check they're READY and on tomorrow's plan." />
        <Kpi testId="kpi-printed" label={`Printed this month (${d.month})`} value={n0(d.printed_month)} />
        <Kpi testId="kpi-reprint" label="Reprinted this month" value={`${n0(d.reprint_month)} m`} tone={d.reprint_pct > 0.03 ? 'text-rose-600' : ''} hint={`${pct(d.reprint_pct)} of printing – aim below 2–3%.`} />
        <Kpi testId="kpi-gap" label="Lost printer metres (gap) this month" value={n0(d.gap_month)} hint="See reasons for gap in the print plan." />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {d.teams.map(t => (
          <button key={t.team} type="button" onClick={() => navigate('/reports?tab=ppt-teams')} data-testid={`kpi-team-${t.team}`}
            className="text-left border border-zinc-200 bg-white rounded-sm p-4 hover:border-zinc-400 transition-colors">
            <div className="text-[11px] uppercase tracking-wide text-zinc-500">{t.team} – printed this month</div>
            <div className="mt-1 text-xl font-bold tabular-nums">{n0(t.printed_month)} m</div>
            <div className="text-[11px] text-zinc-500">{pct(t.share)} of printing (fair share {pct(t.fair_share)}) · {n0(t.ready_meters)} m ready · {t.overdue_lots} overdue</div>
          </button>
        ))}
      </div>
    </div>
  );
}
