import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../../lib/api';
import { Input } from '../../../components/ui/input';
import { Plus, Search } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Link } from 'react-router-dom';
import EnquiryThumbnail from '../../enquiries/EnquiryThumbnail';
import { toast } from 'sonner';
import { AddDesignsDialog } from './AddDesignsDialog';
import { SetLotCell } from './SetLotCell';
import { JobFormDialog, designPrefill } from '../JobFormDialog';
import { TH, TD, Box, Empty, Pill, n0, dday } from './ui';

const FILTERS = ['', 'Ready', 'Waiting', 'Awaiting grey', 'Part printed', 'Printed', 'For line'];
const FILTER_LABEL = { '': 'All', 'For line': 'Pending · no line job' };

export default function DesignsTab({ machines = [], refreshKey, onChanged }) {
  const [jobFor, setJobFor] = useState(null);
  const jobPrefill = useMemo(() => jobFor && designPrefill(jobFor), [jobFor]);
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(200);
  const [adding, setAdding] = useState(false);
  const load = useCallback(async () => {
    setRows((await api.get('/pp/designs', { params: { status: (status !== 'For line' && status) || undefined, for_line: status === 'For line' || undefined, search: search || undefined } })).data);
  }, [status, search]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load, refreshKey]);

  const save = async (d, v) => { await api.put(`/pp/designs/${d.id}`, { printed_meters: Number(v || 0) }); load(); onChanged(); };
  const saveEnq = async (d, v) => {
    try { await api.put(`/pp/designs/${d.id}`, { enquiry_number: v ? Number(v) : null }); load(); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed'); load(); }
  };

  return (
    <div className="space-y-3" data-testid="designs-tab">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-60"><Search className="w-4 h-4 absolute left-2.5 top-2.5 text-zinc-400" />
          <Input placeholder="Lot, design, colour, party…" value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9" data-testid="designs-search" /></div>
        {FILTERS.map(f => (
          <button key={f || 'all'} type="button" onClick={() => setStatus(f)} data-testid={`designs-filter-${(f || 'all').replace(' ', '-').toLowerCase()}`}
            className={`text-xs px-2.5 py-1 border rounded-sm ${status === f ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white text-zinc-600 border-zinc-200'}`}>{FILTER_LABEL[f] || f}</button>
        ))}
        <span className="text-xs text-zinc-500 ml-auto">{rows.length} designs</span>
        <Button size="sm" className="rounded-sm" onClick={() => setAdding(true)} data-testid="add-designs-btn"><Plus className="w-4 h-4 mr-1" /> Add designs</Button>
      </div>
      <Box>
        <table className="w-full text-xs">
          <thead className="bg-zinc-50"><tr>{['Lot', 'Enquiry', 'Design', 'Colourway', 'Order m', 'Party', 'Quality', 'Width', 'PT', 'Delivery', 'Pri', 'Lot ready', 'Printed m', 'Print date', 'Balance', 'Status', 'Print group', 'Team', 'Line job'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.slice(0, limit).map(d => (
              <tr key={d.id} className="border-t border-zinc-100" data-testid={`design-row-${d.id}`}>
                <td className={`${TD} font-mono`}>{d.lot_id ? d.lot_no : <SetLotCell design={d} onSaved={() => { load(); onChanged(); }} />}</td>
                <td className={TD}><div className="flex items-center gap-1">
                  <input key={`${d.id}-e-${d.enquiry_number}`} type="number" min="1" placeholder="#" defaultValue={d.enquiry_number || ''} data-testid={`design-enquiry-${d.id}`}
                    onBlur={e => String(e.target.value) !== String(d.enquiry_number || '') && saveEnq(d, e.target.value)} className="w-16 h-7 border border-zinc-200 rounded-sm px-1.5 tabular-nums" />
                  {d.enquiry_id && <Link to={`/enquiries/${d.enquiry_id}`} className="text-[11px] underline text-zinc-500" data-testid={`design-enquiry-link-${d.id}`}>open</Link>}
                </div></td>
                <td className={`${TD} font-semibold`}><div className="flex items-center gap-2" data-testid={`design-image-cell-${d.id}`}>{d.image_path && <div className="shrink-0"><EnquiryThumbnail imagePath={d.image_path} /></div>}<span>{d.design_no}</span></div></td><td className={TD}>{d.colourway || '—'}</td>
                <td className={`${TD} tabular-nums`}>{n0(d.order_meters)}</td><td className={`${TD} max-w-[140px] truncate`}>{d.party}</td><td className={TD}>{d.quality}</td>
                <td className={TD}>{d.width}</td><td className={TD}>{d.pt_method}</td><td className={TD}>{dday(d.delivery_date)}</td><td className={TD}>{d.priority}</td>
                <td className={`${TD} font-bold ${d.lot_ready ? 'text-emerald-700' : 'text-zinc-400'}`}>{d.lot_ready ? 'READY' : 'NO'}</td>
                <td className={TD}><input key={`${d.id}-${d.printed_meters}`} type="number" min="0" defaultValue={d.printed_meters || ''} data-testid={`design-printed-${d.id}`}
                  onBlur={e => Number(e.target.value || 0) !== (d.printed_meters || 0) && save(d, e.target.value)} className="w-20 h-7 border border-zinc-200 rounded-sm px-1.5 tabular-nums" /></td>
                <td className={TD}>{dday(d.print_date)}</td><td className={`${TD} tabular-nums font-semibold`}>{n0(d.balance)}</td>
                <td className={TD}><Pill v={d.status} /></td><td className={`${TD} text-zinc-500 max-w-[220px] truncate`} title={d.group_key}>{d.group_key}</td><td className={TD}>{d.team || '—'}</td>
                <td className={TD}>{d.line_job_id
                  ? <Link to={`/planner?tab=jobs&job=${d.line_job_id}`} className="font-mono font-semibold underline-offset-2 hover:underline" data-testid={`design-line-job-${d.id}`}>{d.line_job_no}</Link>
                  : d.status !== 'Printed' && <button type="button" onClick={() => setJobFor(d)} disabled={!machines.length} data-testid={`design-add-line-job-${d.id}`}
                    className="text-[11px] px-2 py-0.5 border border-zinc-300 rounded-sm hover:bg-zinc-900 hover:text-white whitespace-nowrap">+ Line job</button>}</td>
              </tr>
            ))}
            {!rows.length && <Empty cols={19} text="No designs." />}
          </tbody>
        </table>
      </Box>
      <JobFormDialog open={!!jobFor} machines={machines} prefill={jobPrefill} onClose={() => setJobFor(null)} onSaved={() => { load(); onChanged(); }} />
      <AddDesignsDialog open={adding} onClose={() => setAdding(false)} onSaved={() => { load(); onChanged(); }} />
      {rows.length > limit && <button type="button" className="text-xs underline text-zinc-600" onClick={() => setLimit(l => l + 200)} data-testid="designs-show-more">Show more ({rows.length - limit} left)</button>}
    </div>
  );
}
