import React, { useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import { Checkbox } from '../../../components/ui/checkbox';
import { EnquiryLink } from '../JobFormDialog';
import { todayISO } from '../plannerUtils';
import { toast } from 'sonner';

const blank = () => ({ inward_date: todayISO(), party: '', quality: '', width: '', meters_received: '', delivery_date: '', priority: 'Normal',
  pt_done: 'N', files_ok: false, sample_approved: false, meters_dispatched: 0, remarks: '', enquiry_id: '' });

export const LotDialog = ({ open, lot, prefill = null, onClose, onSaved }) => {
  const [f, setF] = useState(blank());
  const [opts, setOpts] = useState({ customers: [], fabrics: [] });
  useEffect(() => {
    if (!open) return;
    setF(lot ? { ...blank(), ...lot } : { ...blank(), ...(prefill || {}) });
    Promise.all([api.get('/customers'), api.get('/fabric-types')]).then(([c, ft]) => setOpts({
      customers: c.data.map(x => x.name), fabrics: (ft.data.fabric_types || ft.data.items || ft.data || []).map(x => x.name),
    })).catch(() => {});
  }, [open, lot, prefill]);
  const set = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const body = { ...f, width: Number(f.width), meters_received: Number(f.meters_received || 0), meters_dispatched: Number(f.meters_dispatched || 0) };
    ['id', 'lot_no', 'enquiry_number', 'image_path', 'created_at', 'created_by'].forEach(k => delete body[k]);
    try {
      const r = lot ? await api.put(`/pp/lots/${lot.id}`, body) : await api.post('/pp/lots', body);
      toast.success(lot ? 'Lot updated' : `${r.data.lot_no} added`); onSaved(r.data); onClose();
    } catch (err) { toast.error(err.response?.data?.detail?.[0]?.msg || err.response?.data?.detail || 'Failed'); }
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-xl rounded-sm max-h-[90vh] overflow-y-auto" data-testid="lot-dialog">
        <DialogHeader><DialogTitle>{lot ? `Edit ${lot.lot_no}` : 'New lot'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          {f.enquiry_id ? <div className="text-xs bg-zinc-50 border border-zinc-200 rounded-sm px-3 py-2" data-testid="lot-linked-enquiry">Linked to enquiry {f.enquiry_number ? `#${f.enquiry_number}` : ''} <button type="button" className="ml-2 underline" onClick={() => setF(p => ({ ...p, enquiry_id: '', enquiry_number: '' }))}>unlink</button></div>
            : <EnquiryLink onPick={en => setF(p => ({ ...p, enquiry_id: en.id, enquiry_number: en.enquiry_number, party: en.customer_name || p.party, quality: en.fabric_type || p.quality }))} />}
          <datalist id="pp-customers">{opts.customers.map(c => <option key={c} value={c} />)}</datalist>
          <datalist id="pp-fabrics">{opts.fabrics.map(c => <option key={c} value={c} />)}</datalist>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>Party *</Label><Input required list="pp-customers" value={f.party} onChange={set('party')} data-testid="lot-party-input" /></div>
            <div><Label>Fabric quality *</Label><Input required list="pp-fabrics" value={f.quality} onChange={set('quality')} data-testid="lot-quality-input" /></div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div><Label>Width (in) *</Label><Input required type="number" step="0.1" min="1" value={f.width} onChange={set('width')} data-testid="lot-width-input" /></div>
            <div><Label>Metres received</Label><Input type="number" min="0" value={f.meters_received} onChange={set('meters_received')} data-testid="lot-meters-input" /></div>
            <div><Label>Dispatched m</Label><Input type="number" min="0" value={f.meters_dispatched} onChange={set('meters_dispatched')} data-testid="lot-dispatched-input" /></div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div><Label>Inward *</Label><Input required type="date" value={f.inward_date} onChange={set('inward_date')} data-testid="lot-inward-input" /></div>
            <div><Label>Delivery</Label><Input type="date" value={f.delivery_date} onChange={set('delivery_date')} data-testid="lot-delivery-input" /></div>
            <div><Label>Priority</Label>
              <select value={f.priority} onChange={set('priority')} className="w-full h-9 border border-zinc-200 rounded-md text-sm px-2 bg-white" data-testid="lot-priority-select"><option>Normal</option><option>High</option></select>
            </div>
          </div>
          {lot && <div className="grid grid-cols-3 gap-2 items-end">
            <div><Label>PT done</Label>
              <select value={f.pt_done} onChange={set('pt_done')} className="w-full h-9 border border-zinc-200 rounded-md text-sm px-2 bg-white" data-testid="lot-pt-select"><option value="N">No</option><option value="Y">Yes (padded)</option><option value="Online">Online</option></select>
            </div>
            <label className="flex items-center gap-2 text-sm h-9"><Checkbox checked={f.files_ok} onCheckedChange={v => setF(p => ({ ...p, files_ok: !!v }))} data-testid="lot-files-checkbox" /> Files OK</label>
            <label className="flex items-center gap-2 text-sm h-9"><Checkbox checked={f.sample_approved} onCheckedChange={v => setF(p => ({ ...p, sample_approved: !!v }))} data-testid="lot-approved-checkbox" /> Sample approved</label>
          </div>}
          <div><Label>Remarks</Label><Input value={f.remarks} onChange={set('remarks')} data-testid="lot-remarks-input" /></div>
          <Button type="submit" className="w-full rounded-sm" data-testid="lot-save-btn">Save lot</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
