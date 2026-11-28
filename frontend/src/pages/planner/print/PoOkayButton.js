import React, { useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import { BadgeCheck } from 'lucide-react';
import { n0 } from './ui';
import { toast } from 'sonner';

const designNoOf = (enquiry, stages) => {
  const st = stages.find(s => /design\s*no/i.test(s.name || ''));
  const v = st && enquiry.stage_values?.[st.id];
  return (typeof v === 'object' ? v?.value : v) || enquiry.style_no || '';
};

export const PoOkayButton = ({ enquiry, stages = [], onDone }) => {
  const [open, setOpen] = useState(false);
  const [lots, setLots] = useState([]);
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF({ po_no: enquiry.po_no || '', po_meters: '', design_no: designNoOf(enquiry, stages), colourway: '', lot_id: '' });
    api.get('/pp/lots', { params: { status: 'open' } }).then(r => {
      const party = (enquiry.customer_name || '').toLowerCase();
      setLots([...r.data].sort((a, b) => ((b.party || '').toLowerCase() === party) - ((a.party || '').toLowerCase() === party)));
    });
  }, [open, enquiry, stages]);
  if (enquiry.status === 'closed') return null;
  const set = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }));
  const lot = lots.find(l => l.id === f.lot_id);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post(`/pp/po-okay/${enquiry.id}`, { ...f, po_meters: Number(f.po_meters) });
      toast.success(`PO okay – design ${r.data.design.design_no} moved to lot ${r.data.lot_no}; enquiry closed`, { description: r.data.job_no ? `Line job ${r.data.job_no} planned – ETA ${r.data.eta_date}` : 'No line stages set up – add the line job later.' });
      setOpen(false); onDone();
    } catch (err) { toast.error(err.response?.data?.detail?.[0]?.msg || err.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800 text-white" onClick={() => setOpen(true)} data-testid="po-okay-btn"><BadgeCheck className="w-3.5 h-3.5 mr-1" /> PO okay</Button>
      <Dialog open={open} onOpenChange={o => !o && setOpen(false)}>
        <DialogContent className="max-w-lg rounded-sm" data-testid="po-okay-dialog">
          <DialogHeader><DialogTitle>PO okay – move to design register</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div><Label>PO No *</Label><Input required value={f.po_no || ''} onChange={set('po_no')} data-testid="po-no-input" /></div>
              <div><Label>PO metres *</Label><Input required type="number" min="1" step="any" value={f.po_meters || ''} onChange={set('po_meters')} data-testid="po-meters-input" /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Design no *</Label><Input required value={f.design_no || ''} onChange={set('design_no')} data-testid="po-design-input" /></div>
              <div><Label>Colourway</Label><Input value={f.colourway || ''} onChange={set('colourway')} data-testid="po-colour-input" /></div>
            </div>
            <div>
              <Label>Lot number *</Label>
              <select required value={f.lot_id || ''} onChange={set('lot_id')} className="w-full h-9 border border-zinc-200 rounded-md text-sm px-2 bg-white" data-testid="po-lot-select">
                <option value="">Pick a lot from the Lot register…</option>
                {lots.map(l => <option key={l.id} value={l.id}>{l.lot_no} · {l.party} · {l.quality} · {n0(l.meters_received)} m</option>)}
              </select>
              {!lots.length && <p className="text-[11px] text-amber-700 mt-1">No open lots. Add the lot in the Lot register first.</p>}
              {lot && <p className="text-[11px] text-zinc-500 mt-1" data-testid="po-lot-info">{lot.party} · {lot.quality} · {lot.width}in · balance {n0(lot.balance)} m</p>}
            </div>
            <p className="text-[11px] text-zinc-500">The design goes into the Design register under this lot, linked to enquiry #{enquiry.enquiry_number}; a line job is auto-planned on the line stages and the enquiry is closed.</p>
            <Button type="submit" disabled={busy} className="w-full rounded-sm" data-testid="po-okay-submit">{busy ? 'Saving…' : 'PO okay & close enquiry'}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
};
