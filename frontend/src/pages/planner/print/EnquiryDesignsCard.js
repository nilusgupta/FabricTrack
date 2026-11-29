import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import EnquiryThumbnail from '../../enquiries/EnquiryThumbnail';
import api from '../../../lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/card';
import { Button } from '../../../components/ui/button';
import { Palette, Plus } from 'lucide-react';
import { AddDesignsDialog } from './AddDesignsDialog';
import { JobFormDialog, designPrefill } from '../JobFormDialog';
import { TH, TD, Pill, n0 } from './ui';

export const EnquiryDesignsCard = ({ enquiry, onChanged }) => {
  const [rows, setRows] = useState([]);
  const [adding, setAdding] = useState(false);
  const [machines, setMachines] = useState([]);
  const [jobFor, setJobFor] = useState(null);
  const jobPrefill = useMemo(() => jobFor && designPrefill(jobFor), [jobFor]);
  useEffect(() => { api.get('/ppt/machines').then(r => setMachines(r.data)); }, []);
  const load = useCallback(async () => {
    setRows((await api.get('/pp/designs', { params: { enquiry_id: enquiry.id } })).data);
  }, [enquiry.id]);
  useEffect(() => { load(); }, [load]);
  const sum = (k) => rows.reduce((s, d) => s + (d[k] || 0), 0);

  return (
    <Card className="rounded-sm border-zinc-200 shadow-none" data-testid="enquiry-designs-card">
      <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-sm font-semibold flex items-center gap-2"><Palette className="w-4 h-4" /> Designs ({rows.length})</CardTitle>
        <Button size="sm" variant="outline" className="rounded-sm h-8" onClick={() => setAdding(true)} data-testid="enquiry-add-designs-btn"><Plus className="w-4 h-4 mr-1" /> Add designs</Button>
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-zinc-50"><tr>{['Lot', 'Design', 'Colourway', 'Order m', 'Printed m', 'Balance m', 'Status', 'Line job'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
              <tbody>
                {rows.map(d => (
                  <tr key={d.id} className="border-t border-zinc-100" data-testid={`enquiry-design-row-${d.id}`}>
                    <td className={`${TD} font-mono`}><Link to={`/planner?tab=lots&lot=${d.lot_id}`} className="hover:underline">{d.lot_no}</Link></td>
                    <td className={`${TD} font-semibold`}><div className="flex items-center gap-2" data-testid={`design-image-cell-${d.id}`}>{d.image_path && <div className="shrink-0"><EnquiryThumbnail imagePath={d.image_path} /></div>}<span>{d.design_no}</span></div></td><td className={TD}>{d.colourway || '—'}</td>
                    <td className={`${TD} tabular-nums`}>{n0(d.order_meters)}</td>
                    <td className={`${TD} tabular-nums`} data-testid={`enquiry-design-printed-${d.id}`}>{n0(d.printed_meters || 0)}</td>
                    <td className={`${TD} tabular-nums font-semibold`} data-testid={`enquiry-design-balance-${d.id}`}>{n0(d.balance)}</td>
                    <td className={TD}><Pill v={d.status} /></td>
                    <td className={TD}>{d.line_job_id
                      ? <Link to={`/planner?tab=jobs&job=${d.line_job_id}`} className="font-mono font-semibold hover:underline" data-testid={`enquiry-design-line-job-${d.id}`}>{d.line_job_no}</Link>
                      : d.status === 'Printed' ? '—' : <button type="button" onClick={() => setJobFor(d)} disabled={!machines.length} data-testid={`enquiry-design-add-line-job-${d.id}`}
                        className="text-[11px] px-2 py-0.5 border border-zinc-300 rounded-sm hover:bg-zinc-900 hover:text-white whitespace-nowrap disabled:opacity-50">+ Line job</button>}</td>
                  </tr>
                ))}
                <tr className="border-t border-zinc-200 font-semibold" data-testid="enquiry-designs-total">
                  <td className={TD} colSpan={3}>Total</td><td className={`${TD} tabular-nums`}>{n0(sum('order_meters'))}</td>
                  <td className={`${TD} tabular-nums`}>{n0(sum('printed_meters'))}</td><td className={`${TD} tabular-nums`}>{n0(sum('balance'))}</td><td className={TD} colSpan={2} />
                </tr>
              </tbody>
            </table>
          </div>
        ) : <p className="text-xs text-zinc-500" data-testid="enquiry-designs-empty">No designs linked yet. Add designs and pick the lot number to put them in the design register.</p>}
      </CardContent>
      <JobFormDialog open={!!jobFor} machines={machines} prefill={jobPrefill} onClose={() => setJobFor(null)} onSaved={() => { load(); onChanged?.(); }} />
      <AddDesignsDialog open={adding} enquiryNumber={enquiry.enquiry_number} onClose={() => setAdding(false)} onSaved={load} />
    </Card>
  );
};
