import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../lib/api';
import EnquiryThumbnail from '../../enquiries/EnquiryThumbnail';
import { JobFormDialog, designPrefill } from '../JobFormDialog';
import { Input } from '../../../components/ui/input';
import { TH, TD, Box, Empty, n0, dday } from './ui';

const FILTERS = ['Open', 'Late', 'No line job', 'Planned', 'In progress', 'On hold', 'Completed', ''];
const LABEL = { '': 'All' };
const STATUS_CLS = {
  'No line job': 'bg-zinc-100 text-zinc-600 border-zinc-300', Planned: 'bg-sky-50 text-sky-800 border-sky-200',
  'In progress': 'bg-indigo-50 text-indigo-800 border-indigo-200', 'On hold': 'bg-amber-50 text-amber-800 border-amber-300',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200', Completed: 'bg-emerald-50 text-emerald-800 border-emerald-300',
};

export const OrderStatus = ({ d }) => (
  <span className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded-sm border whitespace-nowrap ${STATUS_CLS[d.status] || STATUS_CLS.Planned}`} data-testid={`order-status-${d.id}`}>{d.status}</span>
);

export const StageProgress = ({ d }) => (d.ops_total ? (
  <div className="min-w-[110px]" data-testid={`order-stage-${d.id}`}>
    <div className="h-1.5 bg-zinc-100 rounded-full overflow-hidden"><div className="h-full bg-zinc-900" style={{ width: `${(d.ops_done / d.ops_total) * 100}%` }} /></div>
    <div className="text-[10px] text-zinc-500 mt-0.5">{d.ops_done}/{d.ops_total} · {d.current_stage || 'done'}</div>
  </div>
) : <span className="text-zinc-400">—</span>);

export const OrderEta = ({ d }) => (
  <span className={`whitespace-nowrap ${d.is_late && d.status !== 'Completed' ? 'text-rose-600 font-semibold' : 'text-zinc-800'}`} data-testid={`order-eta-${d.id}`}>
    {d.eta_date ? dday(d.eta_date) : '—'}{d.is_late && d.status !== 'Completed' && <span className="block text-[9px] uppercase">Late</span>}
  </span>
);

export default function DesignsTab({ machines = [], refreshKey, onChanged, team }) {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState('Open');
  const [search, setSearch] = useState('');
  const [jobFor, setJobFor] = useState(null);
  const jobPrefill = useMemo(() => jobFor && designPrefill(jobFor), [jobFor]);
  const reqId = React.useRef(0);
  const load = useCallback(async () => {
    const id = ++reqId.current;
    try {
      const r = await api.get('/pp/designs', { params: { status: status || undefined, search: search || undefined, team: team || undefined } });
      if (id === reqId.current) setRows(r.data);
    } catch { if (id === reqId.current) setRows([]); }
  }, [status, search, team]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load, refreshKey]);
  const total = rows.reduce((t, d) => t + (d.order_meters || 0), 0);

  return (
    <div className="space-y-3" data-testid="orders-tab">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(f => (
          <button key={f || 'all'} type="button" onClick={() => setStatus(f)} data-testid={`orders-filter-${(f || 'all').replace(/\s+/g, '-').toLowerCase()}`}
            className={`text-xs px-2.5 py-1 rounded-sm border ${status === f ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-50'}`}>{LABEL[f] || f}</button>
        ))}
        <Input placeholder="Search PO, design, party, quality, enquiry…" value={search} onChange={e => setSearch(e.target.value)} className="h-8 w-full sm:w-72 sm:ml-auto" data-testid="orders-search" />
      </div>
      <p className="text-xs text-zinc-500" data-testid="orders-summary">{rows.length} order(s) · {n0(total)} m. Orders come from <b>PO okay</b> on enquiries; each one is tracked through its line stages.</p>
      <Box>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-zinc-50"><tr>{['Delivery', 'Enquiry', 'Design', 'Colourway', 'Party', 'Quality', 'Width', 'GSM', 'Qty m', 'PO', 'Line job', 'Stages', 'ETA', 'Status'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map(d => (
                <tr key={d.id} className="border-t border-zinc-100 hover:bg-zinc-50/60" data-testid={`order-row-${d.id}`}>
                  <td className={`${TD} whitespace-nowrap font-semibold`}>{dday(d.delivery_date)}</td>
                  <td className={TD}>{d.enquiry_id ? <Link to={`/enquiries/${d.enquiry_id}`} className="underline" data-testid={`order-enquiry-${d.id}`}>#{d.enquiry_number}</Link> : '—'}</td>
                  <td className={`${TD} font-semibold`}><div className="flex items-center gap-2" data-testid={`design-image-cell-${d.id}`}>{d.image_path && <div className="shrink-0"><EnquiryThumbnail imagePath={d.image_path} /></div>}<span>{d.design_no}</span></div></td>
                  <td className={TD}>{d.colourway || '—'}</td><td className={TD}>{d.party || '—'}</td><td className={TD}>{d.quality || '—'}</td>
                  <td className={`${TD} tabular-nums`}>{d.width ? `${d.width}"` : '—'}</td><td className={`${TD} tabular-nums`}>{d.gsm || '—'}</td>
                  <td className={`${TD} tabular-nums font-semibold`}>{n0(d.order_meters)}</td><td className={TD}>{d.po_no ? <Link to={`/po/${encodeURIComponent(d.po_no)}`} className="underline" data-testid={`design-po-link-${d.id}`}>{d.po_no}</Link> : '—'}</td>
                  <td className={TD}>{d.line_job_id
                    ? <Link to={`/planner?tab=jobs&job=${d.line_job_id}`} className="font-mono font-semibold hover:underline" data-testid={`design-line-job-${d.id}`}>{d.line_job_no}</Link>
                    : <button type="button" onClick={() => setJobFor(d)} disabled={!machines.length} data-testid={`design-add-line-job-${d.id}`}
                      className="text-[11px] px-2 py-0.5 border border-zinc-300 rounded-sm hover:bg-zinc-900 hover:text-white whitespace-nowrap disabled:opacity-50">+ Line job</button>}</td>
                  <td className={TD}><StageProgress d={d} /></td>
                  <td className={TD}><OrderEta d={d} /></td>
                  <td className={TD}><OrderStatus d={d} /></td>
                </tr>
              ))}
              {!rows.length && <Empty cols={14} text="No orders here. Do PO okay on an enquiry to add orders." />}
            </tbody>
          </table>
        </div>
      </Box>
      <JobFormDialog open={!!jobFor} machines={machines} prefill={jobPrefill} onClose={() => setJobFor(null)} onSaved={() => { load(); onChanged(); }} />
    </div>
  );
}
