import React, { useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import { BadgeCheck, Undo2 } from 'lucide-react';
import { n0 } from './ui';
import { toast } from 'sonner';

const SEL = 'w-full h-9 border border-zinc-200 rounded-md text-sm px-2 bg-white';

const designNoOf = (enquiry, stages) => {
  const st = stages.find(s => /design\s*no/i.test(s.name || ''));
  const v = st && enquiry.stage_values?.[st.id];
  return (typeof v === 'object' ? v?.value : v) || enquiry.style_no || '';
};

const GreyToggle = ({ value, onChange }) => (
  <div className="flex gap-1" data-testid="po-grey-toggle">
    {[['yes', true], ['no', false]].map(([l, v]) => (
      <button key={l} type="button" onClick={() => onChange(v)} data-testid={`po-grey-${l}`}
        className={`flex-1 h-9 text-sm rounded-md border ${value === v ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white border-zinc-200 text-zinc-600 hover:bg-zinc-50'}`}>{l === 'yes' ? 'Yes' : 'No'}</button>
    ))}
  </div>
);

const doneMessage = (d) => {
  const where = d.lot_no ? `lot ${d.lot_no}` : 'design register (awaiting grey)';
  const late = d.jobs.filter(j => j.plan_mode === 'backward_failed').map(j => j.job_no);
  const plan = !d.jobs.length ? 'No line stages set up – add the line jobs later.'
    : `${d.jobs.length} line job(s) ${d.jobs.map(j => j.job_no).join(', ')} reverse-planned${d.route_name ? ` on "${d.route_name}"` : ''} – ETA ${d.eta_date}`
      + (late.length ? `. Can't fit before delivery: ${late.join(', ')} – planned from today (LATE)` : '');
  return [`PO okay – ${d.designs.length} design(s), ${d.total_meters} m moved to ${where}; enquiry closed`, plan];
};

const ROW = { design_no: '', colourway: '', order_qty: '' };

const DesignRows = ({ rows, setRows }) => {
  const upd = (i, k, v) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const total = rows.reduce((t, r) => t + (Number(r.order_qty) || 0), 0);
  return (
    <div className="space-y-1.5" data-testid="po-design-rows">
      <div className="grid grid-cols-[1fr_1fr_100px_24px] gap-2 text-[11px] uppercase tracking-wide text-zinc-500"><span>Design no *</span><span>Colourway</span><span>Order qty (m) *</span><span /></div>
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_100px_24px] gap-2">
          <Input required value={r.design_no} onChange={e => upd(i, 'design_no', e.target.value)} className="h-8" data-testid={`po-design-input-${i}`} />
          <Input value={r.colourway} onChange={e => upd(i, 'colourway', e.target.value)} className="h-8" data-testid={`po-colour-input-${i}`} />
          <Input required type="number" min="1" step="any" value={r.order_qty} onChange={e => upd(i, 'order_qty', e.target.value)} className="h-8" data-testid={`po-qty-input-${i}`} />
          <button type="button" disabled={rows.length === 1} onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} className="text-zinc-400 hover:text-rose-600 disabled:opacity-30" data-testid={`po-row-remove-${i}`}>×</button>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => setRows(rs => [...rs, { ...ROW }])} className="text-xs underline text-zinc-600" data-testid="po-add-row">+ Add design</button>
        <span className="text-xs text-zinc-600" data-testid="po-total">{rows.length} design(s) · <b className="tabular-nums">{n0(total)} m</b></span>
      </div>
    </div>
  );
};

export const PoOkayButton = ({ enquiry, stages = [], onDone }) => {
  const [open, setOpen] = useState(false);
  const [lots, setLots] = useState([]);
  const [fabrics, setFabrics] = useState([]);
  const [f, setF] = useState({});
  const [rows, setRows] = useState([{ ...ROW }]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setF({ po_no: enquiry.po_no || '', grey_received: null, width: '',
      quality: enquiry.fabric_type || '', gsm: '', delivery_date: (enquiry.po_del_date || '').slice(0, 10), lot_id: '' });
    setRows([{ ...ROW, design_no: designNoOf(enquiry, stages) }]);
    api.get('/fabric-types').then(r => setFabrics(r.data));
    api.get('/pp/lots', { params: { status: 'open' } }).then(r => {
      const party = (enquiry.customer_name || '').toLowerCase();
      setLots([...r.data].sort((a, b) => ((b.party || '').toLowerCase() === party) - ((a.party || '').toLowerCase() === party)));
    });
  }, [open, enquiry, stages]);
  if (enquiry.status === 'closed' || enquiry.po_okay) return null;
  const set = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }));
  const lot = lots.find(l => l.id === f.lot_id);
  const pickLot = (e) => {
    const l = lots.find(x => x.id === e.target.value);
    setF(p => ({ ...p, lot_id: e.target.value, width: p.width || l?.width || '', quality: p.quality || l?.quality || '' }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (f.grey_received === null) { toast.error('Choose Grey rec Yes or No'); return; }
    setBusy(true);
    try {
      const r = await api.post(`/pp/po-okay/${enquiry.id}`, {
        ...f, width: Number(f.width), gsm: Number(f.gsm || 0), lot_id: f.grey_received ? f.lot_id : '',
        designs: rows.map(r => ({ design_no: r.design_no, colourway: r.colourway, order_qty: Number(r.order_qty) })),
      });
      const [title, description] = doneMessage(r.data);
      (r.data.plan_mode === 'backward_failed' ? toast.warning : toast.success)(title, { description, duration: 8000 });
      setOpen(false); onDone();
    } catch (err) { toast.error(err.response?.data?.detail?.[0]?.msg || err.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };

  return (
    <>
      <Button size="sm" className="bg-emerald-700 hover:bg-emerald-800 text-white" onClick={() => setOpen(true)} data-testid="po-okay-btn"><BadgeCheck className="w-3.5 h-3.5 mr-1" /> PO okay</Button>
      <Dialog open={open} onOpenChange={o => !o && setOpen(false)}>
        <DialogContent className="max-w-xl rounded-sm max-h-[92vh] overflow-y-auto" data-testid="po-okay-dialog">
          <DialogHeader><DialogTitle>PO okay – move to design register</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div><Label>PO No *</Label><Input required value={f.po_no || ''} onChange={set('po_no')} data-testid="po-no-input" /></div>
              <div><Label>Grey rec *</Label><GreyToggle value={f.grey_received} onChange={v => setF(p => ({ ...p, grey_received: v }))} /></div>
            </div>
            {f.grey_received && (
              <div>
                <Label>Lot number *</Label>
                <select required value={f.lot_id || ''} onChange={pickLot} className={SEL} data-testid="po-lot-select">
                  <option value="">Pick a lot from the Lot register…</option>
                  {lots.map(l => <option key={l.id} value={l.id}>{l.lot_no} · {l.party} · {l.quality} · {n0(l.meters_received)} m</option>)}
                </select>
                {!lots.length && <p className="text-[11px] text-amber-700 mt-1">No open lots. Add the lot in the Lot register first.</p>}
                {lot && <p className="text-[11px] text-zinc-500 mt-1" data-testid="po-lot-info">{lot.party} · {lot.quality} · {lot.width}in · balance {n0(lot.balance)} m</p>}
              </div>
            )}
            {f.grey_received === false && <p className="text-[11px] text-amber-700" data-testid="po-grey-no-note">Grey not received – the design goes to the register as "Awaiting grey". Set its lot there when the fabric arrives.</p>}
            <DesignRows rows={rows} setRows={setRows} />
            <div>
              <Label>Quality (fabric type) *</Label>
              <select required value={f.quality || ''} onChange={set('quality')} className={SEL} data-testid="po-quality-select">
                <option value="">Pick fabric type…</option>
                {f.quality && !fabrics.some(x => x.name === f.quality) && <option value={f.quality}>{f.quality}</option>}
                {fabrics.map(x => <option key={x.id} value={x.name}>{x.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Width (inches) *</Label><Input required type="number" min="1" step="any" value={f.width || ''} onChange={set('width')} data-testid="po-width-input" /></div>
              <div><Label>GSM</Label><Input type="number" min="0" step="any" value={f.gsm || ''} onChange={set('gsm')} data-testid="po-gsm-input" /></div>
            </div>
            <div><Label>Delivery date *</Label><Input required type="date" value={f.delivery_date || ''} onChange={set('delivery_date')} data-testid="po-delivery-input" /></div>
            <p className="text-[11px] text-zinc-500">Each design gets its own line job on the line stages set for this fabric type and is planned backwards from the delivery date. If it can't fit, it starts today and is marked late.</p>
            <Button type="submit" disabled={busy} className="w-full rounded-sm" data-testid="po-okay-submit">{busy ? 'Saving…' : 'PO okay & close enquiry'}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
};

export const ReversePoButton = ({ enquiry, onDone }) => {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!window.confirm(`Reverse PO okay for enquiry #${enquiry.enquiry_number}?\n\nThis deletes its designs from the Design register and their line jobs, clears the PO and reopens the enquiry.`)) return;
    setBusy(true);
    try { await api.post(`/pp/po-okay/${enquiry.id}/reverse`); toast.success('PO okay reversed – enquiry reopened'); onDone(); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };
  return (
    <Button variant="outline" size="sm" disabled={busy} onClick={run} className="border-rose-200 text-rose-700 hover:bg-rose-50" data-testid="reverse-po-okay-btn">
      <Undo2 className="w-3 h-3 mr-1" /> Reverse PO okay
    </Button>
  );
};
