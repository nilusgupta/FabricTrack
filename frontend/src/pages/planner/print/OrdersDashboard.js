import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../lib/api';
import { Kpi, TH, TD, n0, dday } from './ui';
import { OrderStatus, StageProgress, OrderEta } from './DesignsTab';
import { TeamLateSummary } from './TeamLateSummary';
import { MovedToday } from './MovedToday';
import EnquiryThumbnail from '../../enquiries/EnquiryThumbnail';

const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

export default function OrdersDashboard({ refreshKey, team }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get('/pp/designs', { params: { status: 'Open', team: team || undefined } }).then(r => setRows(r.data)).catch(() => setRows([])); }, [refreshKey, team]);
  if (!rows) return <p className="text-sm text-zinc-400" data-testid="orders-dashboard-loading">Loading orders…</p>;
  const week = addDays(7);
  const late = rows.filter(d => d.is_late);
  const dueWeek = rows.filter(d => d.delivery_date && d.delivery_date <= week);
  const noJob = rows.filter(d => !d.line_job_id);
  const watch = [...new Map([...late, ...dueWeek, ...noJob].map(d => [d.id, d])).values()]
    .sort((a, b) => (a.delivery_date || '9999').localeCompare(b.delivery_date || '9999'));

  return (
    <div className="space-y-5" data-testid="orders-dashboard">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Kpi label="Open orders" value={rows.length} testId="kpi-open-orders" />
        <Kpi label="Open metres" value={n0(rows.reduce((t, d) => t + (d.order_meters || 0), 0))} testId="kpi-open-metres" />
        <Kpi label="Late" value={late.length} tone={late.length ? 'text-rose-600' : ''} testId="kpi-late-orders" />
        <Kpi label="Due in 7 days" value={dueWeek.length} testId="kpi-due-week" />
        <Kpi label="No line job" value={noJob.length} tone={noJob.length ? 'text-amber-600' : ''} testId="kpi-no-line-job" />
      </div>
      <MovedToday team={team} refreshKey={refreshKey} />
      <TeamLateSummary rows={rows} team={team} />
      <div className="border border-zinc-200 rounded-sm bg-white">
        <div className="px-4 py-2.5 border-b border-zinc-100 flex items-center gap-2">
          <span className="text-sm font-semibold">Needs attention</span>
          <span className="text-[11px] text-zinc-500">late, due within 7 days, or without a line job</span>
          <Link to="/planner?tab=designs" className="ml-auto text-xs underline" data-testid="dashboard-all-orders">All orders</Link>
        </div>
        {watch.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-zinc-50"><tr>{['Delivery', 'Design', 'Party', 'Team', 'Qty m', 'PO', 'Line job', 'Stages', 'ETA', 'Status'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
              <tbody>
                {watch.map(d => (
                  <tr key={d.id} className="border-t border-zinc-100" data-testid={`dashboard-order-${d.id}`}>
                    <td className={`${TD} whitespace-nowrap font-semibold`}>{dday(d.delivery_date)}</td>
                    <td className={`${TD} font-semibold`}><div className="flex items-center gap-2">{d.image_path && <span className="shrink-0" data-testid={`dashboard-thumb-${d.id}`}><EnquiryThumbnail imagePath={d.image_path} /></span>}<span>{d.enquiry_id ? <Link to={`/enquiries/${d.enquiry_id}`} className="hover:underline">{d.design_no}</Link> : d.design_no}{d.colourway ? ` · ${d.colourway}` : ''}</span></div></td>
                    <td className={TD}>{d.party || '—'}</td><td className={TD}>{d.team || '—'}</td><td className={`${TD} tabular-nums`}>{n0(d.order_meters)}</td><td className={TD}>{d.po_no || '—'}</td>
                    <td className={`${TD} font-mono`}>{d.line_job_id ? <Link to={`/planner?tab=jobs&job=${d.line_job_id}`} className="hover:underline">{d.line_job_no}</Link> : '—'}</td>
                    <td className={TD}><StageProgress d={d} /></td><td className={TD}><OrderEta d={d} /></td><td className={TD}><OrderStatus d={d} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="px-4 py-4 text-xs text-zinc-500" data-testid="dashboard-all-good">All open orders are on track.</p>}
      </div>
    </div>
  );
}
