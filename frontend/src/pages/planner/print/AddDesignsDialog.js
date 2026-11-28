import React, { useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import { Plus, X } from 'lucide-react';
import { n0, dday } from './ui';
import { toast } from 'sonner';

const EMPTY_ROW = { enquiry_number: '', design_no: '', colourway: '', order_meters: '' };

// Add designs to a chosen lot from the Design register; lot details come from the Lot register.
export const AddDesignsDialog = ({ open, onClose, onSaved, enquiryNumber = null }) => {
  const [lots, setLots] = useState([]);
  const [lotId, setLotId] = useState('');
  const [rows, setRows] = useState([{ ...EMPTY_ROW }]);
  useEffect(() => {
    if (!open) return;
    setLotId(''); setRows([{ ...EMPTY_ROW, enquiry_number: enquiryNumber || '' }]);
    api.get('/pp/lots', { params: { status: 'open' } }).then(r => setLots(r.data));
  }, [open]);
  const lot = lots.find(l => l.id === lotId);
  const newRow = () => ({ ...EMPTY_ROW, enquiry_number: enquiryNumber || lot?.enquiry_number || '' });
  const pickLot = (id) => {
    setLotId(id);
    if (enquiryNumber) return;
    const no = lots.find(l => l.id === id)?.enquiry_number || '';
    setRows(rs => rs.map(r => (r.enquiry_number ? r : { ...r, enquiry_number: no })));
  };
  const setRow = (i, k, v) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const filled = rows.filter(r => r.design_no.trim());
  const total = filled.reduce((s, r) => s + (Number(r.order_meters) || 0), 0);

  const save = async () => {
    try {
      const r = await api.post('/pp/designs/bulk', { lot_id: lotId, rows: filled.map(r => ({ ...r, enquiry_number: r.enquiry_number || null })) });
      toast.success(`${r.data.added} design(s) added to ${lot.lot_no}`); onSaved(); onClose();
    } catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-2xl rounded-sm max-h-[90vh] overflow-y-auto" data-testid="add-designs-dialog">
        <DialogHeader><DialogTitle>{enquiryNumber ? `Add designs for enquiry #${enquiryNumber}` : 'Add designs'}</DialogTitle></DialogHeader>
        <div>
          <Label>Lot number *</Label>
          <select value={lotId} onChange={e => pickLot(e.target.value)} className="w-full h-9 border border-zinc-200 rounded-md text-sm px-2 bg-white" data-testid="add-designs-lot">
            <option value="">Pick a lot from the Lot register…</option>
            {lots.map(l => <option key={l.id} value={l.id}>{l.lot_no} · {l.party} · {l.quality} · {n0(l.meters_received)} m</option>)}
          </select>
        </div>
        {lot && (
          <div className="grid grid-cols-4 gap-2 text-xs" data-testid="add-designs-lot-info">
            {[['Party', lot.party], ['Quality / width', `${lot.quality} · ${lot.width}in`], ['Delivery', dday(lot.delivery_date)], ['Metres received', n0(lot.meters_received)]].map(([k, v]) => (
              <div key={k} className="border border-zinc-200 rounded-sm px-2 py-1.5"><div className="text-[10px] uppercase text-zinc-400">{k}</div><div className="font-semibold truncate">{v}</div></div>
            ))}
          </div>
        )}
        <div className="space-y-1.5">
          <div className="grid grid-cols-[90px_1fr_1fr_110px_24px] gap-2 text-[11px] uppercase tracking-wide text-zinc-500"><span>Enquiry #</span><span>Design no</span><span>Colourway</span><span>Order m</span><span /></div>
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[90px_1fr_1fr_110px_24px] gap-2">
              <Input type="number" min="1" placeholder="#" value={r.enquiry_number} disabled={!!enquiryNumber} onChange={e => setRow(i, 'enquiry_number', e.target.value)} className="h-8" data-testid={`add-design-enquiry-${i}`} />
              <Input value={r.design_no} onChange={e => setRow(i, 'design_no', e.target.value)} className="h-8" data-testid={`add-design-no-${i}`} />
              <Input value={r.colourway} onChange={e => setRow(i, 'colourway', e.target.value)} className="h-8" data-testid={`add-design-colour-${i}`} />
              <Input type="number" min="0" value={r.order_meters} onChange={e => setRow(i, 'order_meters', e.target.value)} className="h-8"
                onKeyDown={e => e.key === 'Enter' && i === rows.length - 1 && setRows(rs => [...rs, newRow()])} data-testid={`add-design-meters-${i}`} />
              <button type="button" onClick={() => setRows(rs => (rs.length > 1 ? rs.filter((_, j) => j !== i) : rs))} className="text-zinc-400 hover:text-rose-600" data-testid={`add-design-remove-${i}`}><X className="w-4 h-4" /></button>
            </div>
          ))}
          <button type="button" onClick={() => setRows(rs => [...rs, newRow()])} className="text-xs text-zinc-600 hover:text-zinc-900 inline-flex items-center gap-1" data-testid="add-design-row"><Plus className="w-3.5 h-3.5" /> Add row</button>
        </div>
        {lot && total > 0 && <p className={`text-xs ${Math.abs(total - lot.meters_received) > 1 ? 'text-amber-700' : 'text-emerald-700'}`} data-testid="add-designs-total">These designs: {n0(total)} m · lot received {n0(lot.meters_received)} m</p>}
        <Button className="rounded-sm" disabled={!lotId || !filled.length} onClick={save} data-testid="add-designs-save">Add {filled.length || ''} design(s)</Button>
      </DialogContent>
    </Dialog>
  );
};
