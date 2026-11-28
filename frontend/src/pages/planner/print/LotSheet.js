import React, { useCallback, useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../../../components/ui/sheet';
import { Button } from '../../../components/ui/button';
import { Textarea } from '../../../components/ui/textarea';
import { Edit2, Trash2, X } from 'lucide-react';
import { TH, TD, Box, Empty, Pill, Alert, n0, dday, LotEta } from './ui';
import EnquiryThumbnail from '../../enquiries/EnquiryThumbnail';
import { toast } from 'sonner';

// Paste lines like "D-101, Navy, 1000" (comma or tab separated).
const parseRows = (text) => text.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
  const p = l.split(/\t|,/).map(x => x.trim());
  return { design_no: p[0], colourway: p.length > 2 ? p[1] : '', order_meters: p[p.length - 1] };
});

export const LotSheet = ({ lot, isAdmin, onPatch, onClose, onEdit, onChanged }) => {
  const [designs, setDesigns] = useState([]);
  const [paste, setPaste] = useState('');
  const load = useCallback(async () => {
    if (lot) setDesigns((await api.get('/pp/designs', { params: { lot_id: lot.id } })).data);
  }, [lot]);
  useEffect(() => { load(); }, [load]);
  if (!lot) return null;

  const add = async () => {
    const rows = parseRows(paste);
    if (!rows.length) return;
    try { const r = await api.post('/pp/designs/bulk', { lot_id: lot.id, rows }); toast.success(`${r.data.added} design(s) added`); setPaste(''); load(); onChanged(); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
  };
  const setPrinted = async (d, v) => { await api.put(`/pp/designs/${d.id}`, { printed_meters: Number(v || 0) }); load(); onChanged(); };
  const del = async (d) => { await api.delete(`/pp/designs/${d.id}`); load(); onChanged(); };
  const delLot = async () => { if (!window.confirm(`Delete ${lot.lot_no} and its designs?`)) return; await api.delete(`/pp/lots/${lot.id}`); onClose(); onChanged(); };
  const sumOrder = designs.reduce((s, d) => s + d.order_meters, 0);

  return (
    <Sheet open={!!lot} onOpenChange={o => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-2xl overflow-y-auto" data-testid="lot-sheet">
        <SheetHeader><SheetTitle className="flex items-center gap-2">{lot.image_path && <EnquiryThumbnail imagePath={lot.image_path} />}{lot.lot_no} · {lot.party}</SheetTitle></SheetHeader>
        <div className="mt-3 space-y-4 text-sm">
          <div className="flex flex-wrap gap-2 items-center text-xs text-zinc-600">
            <Pill v={lot.status} /> <Alert v={lot.alert} />
            <span>{lot.quality} · {lot.width}in · {lot.pt_method}</span>
            <span>· Delivery {dday(lot.delivery_date)}</span>
            <span>· ETA <LotEta l={lot} testId="lot-sheet-eta" /></span>
            {lot.enquiry_number && <span>· Enquiry #{lot.enquiry_number}</span>}
            {lot.waiting_for && <span className="text-amber-700">· Waiting for {lot.waiting_for}</span>}
            <div className="ml-auto flex gap-1">
              <Button variant="outline" size="sm" className="rounded-sm" onClick={() => onEdit(lot)} data-testid="lot-edit-btn"><Edit2 className="w-3.5 h-3.5 mr-1" /> Edit</Button>
              {isAdmin && <Button variant="outline" size="sm" className="rounded-sm text-rose-600" onClick={delLot} data-testid="lot-delete-btn"><Trash2 className="w-3.5 h-3.5" /></Button>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 border border-zinc-200 rounded-sm px-3 py-2 text-xs" data-testid="lot-ready-checks">
            <span className="font-semibold text-zinc-700">Ready checks</span>
            <label className="flex items-center gap-1.5">PT
              <select value={lot.pt_done} onChange={e => onPatch(lot, { pt_done: e.target.value })} className="h-7 border border-zinc-200 rounded-sm px-1 bg-white" data-testid="lot-sheet-pt"><option value="N">Not done</option><option value="Y">Done (padded)</option><option value="Online">Online</option></select></label>
            {[['files_ok', 'Files OK'], ['sample_approved', 'Sample approved']].map(([k, l]) => (
              <label key={k} className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={!!lot[k]} onChange={e => onPatch(lot, { [k]: e.target.checked })} className="w-4 h-4 accent-zinc-900" data-testid={`lot-sheet-${k}`} />{l}</label>
            ))}
            <span className={`ml-auto font-bold ${lot.ready ? 'text-emerald-700' : 'text-zinc-400'}`} data-testid="lot-sheet-ready">{lot.ready ? 'READY' : 'NOT READY'}</span>
          </div>
          <div className="grid grid-cols-4 gap-2 text-xs">
            {[['Received', lot.meters_received], ['Design order', sumOrder], ['Printed', lot.printed_meters], ['Balance', lot.balance]].map(([k, v]) => (
              <div key={k} className="border border-zinc-200 rounded-sm px-2 py-1.5"><div className="text-[10px] uppercase text-zinc-400">{k}</div><div className="font-semibold tabular-nums">{n0(v)}</div></div>
            ))}
          </div>
          {lot.meters_received > 0 && Math.abs(sumOrder - lot.meters_received) > 1 && designs.length > 0 && (
            <p className="text-[11px] text-amber-700" data-testid="lot-meter-mismatch">Design metres ({n0(sumOrder)}) differ from metres received ({n0(lot.meters_received)}).</p>
          )}
          <Box>
            <table className="w-full text-xs">
              <thead className="bg-zinc-50"><tr>{['Design', 'Colourway', 'Order m', 'Printed m', 'Balance', 'Status', ''].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
              <tbody>
                {designs.map(d => (
                  <tr key={d.id} className="border-t border-zinc-100" data-testid={`lot-design-${d.id}`}>
                    <td className={`${TD} font-semibold`}>{d.design_no}</td><td className={TD}>{d.colourway || '—'}</td>
                    <td className={`${TD} tabular-nums`}>{n0(d.order_meters)}</td>
                    <td className={TD}><input key={`${d.id}-${d.printed_meters}`} type="number" min="0" defaultValue={d.printed_meters || ''} onBlur={e => Number(e.target.value || 0) !== (d.printed_meters || 0) && setPrinted(d, e.target.value)}
                      className="w-20 h-7 border border-zinc-200 rounded-sm px-1.5 tabular-nums" data-testid={`lot-design-printed-${d.id}`} /></td>
                    <td className={`${TD} tabular-nums`}>{n0(d.balance)}</td><td className={TD}><Pill v={d.status} /></td>
                    <td className={TD}><button type="button" onClick={() => del(d)} className="text-zinc-400 hover:text-rose-600" data-testid={`lot-design-delete-${d.id}`}><X className="w-3.5 h-3.5" /></button></td>
                  </tr>
                ))}
                {!designs.length && <Empty cols={7} text="No designs yet — paste them below." />}
              </tbody>
            </table>
          </Box>
          <div className="space-y-2">
            <div className="text-xs font-semibold text-zinc-700">Add designs (one per line: Design No, Colourway, Metres)</div>
            <Textarea rows={4} value={paste} onChange={e => setPaste(e.target.value)} placeholder={'D-101, Navy, 1000\nD-102, Red, 1000'} className="font-mono text-xs" data-testid="lot-designs-paste" />
            <Button size="sm" className="rounded-sm" onClick={add} disabled={!paste.trim()} data-testid="lot-designs-add-btn">Add {parseRows(paste).length || ''} design(s)</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};
