import React, { useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import { BadgeCheck, Undo2 } from 'lucide-react';
import { n0 } from './ui';
import { toast } from 'sonner';
import { PoSiblingPicker } from './PoSiblingPicker';
import { RoutePicker } from '../RoutePicker';

const SEL = 'w-full h-9 border border-zinc-200 rounded-md text-sm px-2 bg-white';

export const designNoOf = (enquiry, stages) => {
  const st = stages.find(s => /^\s*design\s*no\.?\s*$/i.test(s.name || '')) || stages.find(s => /design\s*no/i.test(s.name || ''));
  const v = st && enquiry.stage_values?.[st.id];
  return (typeof v === 'object' ? v?.value : v) || enquiry.style_no || '';
};

const doneMessage = (d) => {
  const late = d.jobs.filter(j => j.plan_mode === 'backward_failed').map(j => j.job_no);
  const plan = !d.jobs.length ? 'No line stages set up – add the line jobs later.'
    : `${d.jobs.length} line job(s) ${d.jobs.map(j => j.job_no).join(', ')} reverse-planned${d.route_name ? ` on "${d.route_name}"` : ''} – ETA ${d.eta_date}`
      + (late.length ? `. Can't fit before delivery: ${late.join(', ')} – planned from today (LATE)` : '');
  return [`PO okay – ${d.designs.length} design(s), ${d.total_meters} m added to the order list; ${d.enquiries > 1 ? `${d.enquiries} enquiries` : 'enquiry'} closed`, plan];
};

const ROW = { enquiry_id: '', design_no: '', colourway: '', order_qty: '' };

const DesignRows = ({ rows, setRows, enquiries }) => {
  const upd = (i, k, v) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const total = rows.reduce((t, r) => t + (Number(r.order_qty) || 0), 0);
  return (
    <div className="space-y-1.5" data-testid="po-design-rows">
      <div className={`grid ${enquiries.length > 1 ? 'grid-cols-[90px_1fr_1fr_100px_24px]' : 'grid-cols-[1fr_1fr_100px_24px]'} gap-2 text-[11px] uppercase tracking-wide text-zinc-500`}>{enquiries.length > 1 && <span>Enquiry</span>}<span>Design no *</span><span>Colourway</span><span>Order qty (m) *</span><span /></div>
      {rows.map((r, i) => (
        <div key={i} className={`grid ${enquiries.length > 1 ? 'grid-cols-[90px_1fr_1fr_100px_24px]' : 'grid-cols-[1fr_1fr_100px_24px]'} gap-2`}>
          {enquiries.length > 1 && (
            <select value={r.enquiry_id} onChange={e => upd(i, 'enquiry_id', e.target.value)} className="h-8 border border-zinc-200 rounded-md text-xs px-1 bg-white" data-testid={`po-row-enquiry-${i}`}>
              {enquiries.map(e => <option key={e.id} value={e.id}>#{e.enquiry_number}</option>)}
            </select>
          )}
          <Input required value={r.design_no} onChange={e => upd(i, 'design_no', e.target.value)} className="h-8" data-testid={`po-design-input-${i}`} />
          <Input value={r.colourway} onChange={e => upd(i, 'colourway', e.target.value)} className="h-8" data-testid={`po-colour-input-${i}`} />
          <Input required type="number" min="1" step="any" value={r.order_qty} onChange={e => upd(i, 'order_qty', e.target.value)} className="h-8" data-testid={`po-qty-input-${i}`} />
          <button type="button" disabled={rows.length === 1} onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} className="text-zinc-400 hover:text-rose-600 disabled:opacity-30" data-testid={`po-row-remove-${i}`}>×</button>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => setRows(rs => [...rs, { ...ROW, enquiry_id: rs[rs.length - 1]?.enquiry_id || '' }])} className="text-xs underline text-zinc-600" data-testid="po-add-row">+ Add design</button>
        <span className="text-xs text-zinc-600" data-testid="po-total">{rows.length} design(s) · <b className="tabular-nums">{n0(total)} m</b></span>
      </div>
    </div>
  );
};

export const PoOkayButton = ({ enquiry, stages = [], onDone }) => {
  const [open, setOpen] = useState(false);
  const [fabrics, setFabrics] = useState([]);
  const [f, setF] = useState({});
  const [rows, setRows] = useState([{ ...ROW }]);
  const [busy, setBusy] = useState(false);
  const [siblings, setSiblings] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [routeId, setRouteId] = useState('');
  const [picked, setPicked] = useState([]);
  useEffect(() => {
    if (!open) return;
    setPicked([]);
    api.get(`/pp/po-okay/${enquiry.id}/siblings`).then(r => setSiblings(r.data)).catch(() => setSiblings([]));
    setF({ po_no: enquiry.po_no || '', width: '', quality: enquiry.fabric_type || '', gsm: '', delivery_date: (enquiry.po_del_date || '').slice(0, 10) });
    setRows([{ ...ROW, enquiry_id: enquiry.id, design_no: designNoOf(enquiry, stages) }]);
    api.get('/fabric-types').then(r => setFabrics(r.data));
    setRouteId('');
    api.get('/ppt/templates').then(r => setRoutes(r.data)).catch(() => setRoutes([]));
  }, [open, enquiry, stages]);
  if (enquiry.status === 'closed' || enquiry.po_okay) return null;
  const chosen = [enquiry, ...siblings.filter(x => picked.includes(x.id))];
  const togglePick = (sib) => {
    if (picked.includes(sib.id)) {
      setPicked(p => p.filter(x => x !== sib.id));
      setRows(rs => { const left = rs.filter(r => r.enquiry_id !== sib.id); return left.length ? left : [{ ...ROW, enquiry_id: enquiry.id }]; });
    } else {
      setPicked(p => [...p, sib.id]);
      setRows(rs => [...rs, { ...ROW, enquiry_id: sib.id, design_no: designNoOf(sib, stages) }]);
    }
  };
  const set = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    const empty = chosen.filter(x => !rows.some(r => (r.enquiry_id || enquiry.id) === x.id));
    if (empty.length) { toast.error(`Add a design row for enquiry ${empty.map(x => `#${x.enquiry_number}`).join(', ')} or untick it`); return; }
    setBusy(true);
    try {
      const r = await api.post(`/pp/po-okay/${enquiry.id}`, {
        ...f, width: Number(f.width), gsm: Number(f.gsm || 0), route_id: routeId,
        designs: rows.map(r => ({ enquiry_id: r.enquiry_id || enquiry.id, design_no: r.design_no, colourway: r.colourway, order_qty: Number(r.order_qty) })),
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
          <DialogHeader><DialogTitle>PO okay – add to order list</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="space-y-3">
            <div><Label>PO No *</Label><Input required value={f.po_no || ''} onChange={set('po_no')} data-testid="po-no-input" /></div>
            <PoSiblingPicker enquiry={enquiry} siblings={siblings} picked={picked} onToggle={togglePick} />
            <DesignRows rows={rows} setRows={setRows} enquiries={chosen} />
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
            {routes.length > 0 && (
              <div>
                <Label>Line stage route *</Label>
                <RoutePicker templates={routes} fabric={f.quality} value={routeId} onChange={t => setRouteId(t?.id || '')} required testId="po-route-select" />
              </div>
            )}
            <div><Label>Delivery date *</Label><Input required type="date" value={f.delivery_date || ''} onChange={set('delivery_date')} data-testid="po-delivery-input" /></div>
            <p className="text-[11px] text-zinc-500">Each design gets its own line job on the chosen line stage route and is planned backwards from the delivery date. If it can't fit, it starts today and is marked late.</p>
            <Button type="submit" disabled={busy} className="w-full rounded-sm" data-testid="po-okay-submit">{busy ? 'Saving…' : chosen.length > 1 ? `PO okay & close ${chosen.length} enquiries` : 'PO okay & close enquiry'}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
};

export const ReversePoButton = ({ enquiry, onDone }) => {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!window.confirm(`Reverse PO okay for enquiry #${enquiry.enquiry_number}?\n\nThis deletes its orders from the order list and their line jobs, clears the PO and reopens the enquiry.`)) return;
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
