import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { RouteBuilder } from './RouteBuilder';
import { fmtDay, todayISO } from './plannerUtils';
import { toast } from 'sonner';

const blank = (machines) => ({
  design_no: '', customer_name: '', fabric_type: '', colourways: '', lot_no: '', metres: '', start_date: todayISO(), due_date: '',
  priority: 'normal', remarks: '', enquiry_id: '', design_id: '', route: defaultRoute(machines),
});

// First active machine of each process, in machine order.
const defaultRoute = (machines) => {
  const seen = new Set();
  return machines.filter(m => m.is_active).filter(m => {
    const key = (m.process || '').trim().toLowerCase() || m.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(m => m.id);
};

export const EnquiryLink = ({ onPick }) => {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState([]);
  useEffect(() => {
    if (q.length < 1) { setHits([]); return undefined; }
    const t = setTimeout(() => api.get('/enquiries', { params: { search: q, page_size: 6 } })
      .then(r => setHits(r.data.enquiries || r.data.items || r.data || [])).catch(() => setHits([])), 300);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="relative">
      <Input placeholder="Link enquiry (search # / customer)…" value={q} onChange={e => setQ(e.target.value)} data-testid="job-enquiry-search" />
      {hits.length > 0 && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-zinc-200 rounded-sm shadow-lg max-h-48 overflow-auto">
          {hits.map(e => (
            <button key={e.id} type="button" onClick={() => { onPick(e); setQ(`#${e.enquiry_number}`); setHits([]); }} data-testid={`job-enquiry-hit-${e.id}`}
              className="w-full text-left px-3 py-1.5 text-xs hover:bg-zinc-50">#{e.enquiry_number} · {e.customer_name} · {e.fabric_type} {e.style_no ? `· ${e.style_no}` : ''}</button>
          ))}
        </div>
      )}
    </div>
  );
};

export const designPrefill = (d) => ({
  design_id: d.id, enquiry_id: d.enquiry_id || '', design_no: d.design_no, customer_name: d.party || '', fabric_type: d.quality || '', colourways: d.colourway || '',
  metres: d.balance || d.order_meters || '', due_date: d.delivery_date || '', priority: d.priority === 'High' ? 'high' : 'normal',
  remarks: d.po_no ? `PO ${d.po_no}` : '', design_label: `${d.po_no ? `PO ${d.po_no} · ` : ''}${d.design_no}${d.colourway ? ` · ${d.colourway}` : ''}`,
});

const DesignPick = ({ onPick }) => {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState([]);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!show) return undefined;
    const t = setTimeout(() => api.get('/pp/designs', { params: { for_line: true, search: q || undefined } }).then(r => setHits(r.data.slice(0, 30))), 250);
    return () => clearTimeout(t);
  }, [q, show]);
  return (
    <div className="relative">
      <Input placeholder="Pick from order list (orders without a line job)…" value={q} onFocus={() => setShow(true)} onBlur={() => setTimeout(() => setShow(false), 200)}
        onChange={e => setQ(e.target.value)} data-testid="job-design-register-search" />
      {show && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-zinc-200 rounded-sm shadow-lg max-h-56 overflow-auto" data-testid="job-design-register-list">
          {hits.map(d => (
            <button key={d.id} type="button" onMouseDown={() => { onPick(d); setQ(''); setShow(false); }} data-testid={`job-design-hit-${d.id}`}
              className="w-full text-left px-3 py-1.5 text-xs hover:bg-zinc-50">{d.po_no && <b className="font-mono">{d.po_no} · </b>}{d.design_no}{d.colourway ? ` · ${d.colourway}` : ''} · {d.party} · {Math.round(d.balance)} m · {d.status}</button>
          ))}
          {!hits.length && <div className="px-3 py-2 text-xs text-zinc-400">No orders without a line job.</div>}
        </div>
      )}
    </div>
  );
};

const matchTemplate = (templates, fabric) => {
  const f = (fabric || '').trim().toLowerCase();
  if (!f) return null;
  return templates.find(t => (t.fabric_type || '').trim().toLowerCase() === f)
    || templates.find(t => t.fabric_type && f.includes(t.fabric_type.trim().toLowerCase())) || null;
};

const TemplatePicker = ({ templates, value, onPick }) => (
  <select value={value} onChange={e => onPick(templates.find(t => t.id === e.target.value) || null)} data-testid="job-template-select"
    className="w-full h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white">
    <option value="">Default route (one machine per process)</option>
    {templates.map(t => <option key={t.id} value={t.id}>{t.name}{t.fabric_type ? ` — ${t.fabric_type}` : ''}{t.quality ? ` · ${t.quality}` : ''}</option>)}
  </select>
);

export const JobFormDialog = ({ open, machines, prefill = null, onClose, onSaved }) => {
  const [form, setForm] = useState(blank(machines));
  const [templates, setTemplates] = useState([]);
  useEffect(() => { if (open) api.get('/ppt/templates').then(r => setTemplates(r.data)); }, [open]);
  const [tplId, setTplId] = useState('');
  const [auto, setAuto] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setForm({ ...blank(machines), ...(prefill || {}) }); setTplId(''); setAuto(true); } }, [open, machines, prefill]);
  const applyTemplate = (t, isAuto = false) => {
    setAuto(isAuto);
    setTplId(t ? t.id : '');
    const ids = new Set(machines.map(m => m.id));
    setForm(f => ({ ...f, route: t ? t.route.filter(id => ids.has(id)) : defaultRoute(machines) }));
  };
  // Auto-match a saved route to the fabric until the user picks one manually.
  useEffect(() => {
    if (!open || !auto) return;
    const t = matchTemplate(templates, form.fabric_type);
    if ((t?.id || '') === tplId) return;
    applyTemplate(t, true);
    if (t) toast.message(`Using fabric line stages "${t.name}" for ${form.fabric_type}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.fabric_type, open, templates]);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const pickEnquiry = (e) => setForm(f => ({ ...f, enquiry_id: e.id, customer_name: e.customer_name || f.customer_name, fabric_type: e.fabric_type || f.fabric_type, design_no: f.design_no || e.style_no || '' }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.route.length) return;
    setBusy(true);
    try {
      const res = await api.post('/ppt/jobs', { ...form, design_label: undefined, metres: Number(form.metres) });
      toast.success(`${res.data.job_no} planned — finishes ${fmtDay(res.data.projected_end)}`);
      onSaved(res.data); onClose();
    } catch (err) { toast.error(err.response?.data?.detail?.[0]?.msg || err.response?.data?.detail || 'Failed to create'); }
    finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-2xl rounded-sm max-h-[90vh] overflow-y-auto" data-testid="job-form-dialog">
        <DialogHeader><DialogTitle>{prefill?.enquiry_id ? 'Send to print plan' : form.design_id ? 'Line job from design' : 'New line job'}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="grid md:grid-cols-2 gap-5">
          <div className="space-y-3">
            {form.design_id ? (
              <div className="flex items-center justify-between text-xs border border-emerald-200 bg-emerald-50 rounded-sm px-3 py-2" data-testid="job-linked-design">
                <span>From order list: <b>{form.design_label}</b></span>
                {!prefill?.design_id && <button type="button" className="underline text-zinc-600" onClick={() => setForm(f => ({ ...blank(machines), route: f.route }))} data-testid="job-design-clear">Change</button>}
              </div>
            ) : prefill?.enquiry_id ? (
              <div className="text-xs border border-zinc-200 bg-zinc-50 rounded-sm px-3 py-2" data-testid="job-linked-enquiry">Linked to enquiry <b>#{prefill.enquiry_number}</b></div>
            ) : (<>
              <DesignPick onPick={(d) => setForm(f => ({ ...f, ...designPrefill(d) }))} />
              <EnquiryLink onPick={pickEnquiry} />
            </>)}
            <div><Label>Design no *</Label><Input required value={form.design_no} onChange={set('design_no')} data-testid="job-design-input" /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Customer</Label><Input value={form.customer_name} onChange={set('customer_name')} data-testid="job-customer-input" /></div>
              <div><Label>Fabric</Label><Input value={form.fabric_type} onChange={set('fabric_type')} data-testid="job-fabric-input" /></div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div><Label>Metres *</Label><Input required type="number" min="1" value={form.metres} onChange={set('metres')} data-testid="job-metres-input" /></div>
              <div><Label>Colourways</Label><Input value={form.colourways} onChange={set('colourways')} data-testid="job-colourways-input" /></div>
              <div><Label>Lot no.</Label><Input value={form.lot_no} onChange={set('lot_no')} data-testid="job-lot-no-input" /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Start date *</Label><Input required type="date" value={form.start_date} onChange={set('start_date')} data-testid="job-start-input" /></div>
              <div><Label>Due date</Label><Input type="date" value={form.due_date} onChange={set('due_date')} data-testid="job-due-input" /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Priority</Label>
                <select value={form.priority} onChange={set('priority')} className="w-full h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white" data-testid="job-priority-select">
                  <option value="normal">Normal</option><option value="high">High</option>
                </select>
              </div>
              <div><Label>Remarks</Label><Input value={form.remarks} onChange={set('remarks')} data-testid="job-remarks-input" /></div>
            </div>
          </div>
          <div className="space-y-2">
            <Label className="text-xs uppercase tracking-wide text-zinc-500">Route (stages)</Label>
            {templates.length > 0 && <TemplatePicker templates={templates} value={tplId} onPick={(t) => applyTemplate(t, false)} />}
            {auto && tplId && <p className="text-[11px] text-emerald-700" data-testid="job-template-auto-hint">Auto-selected from fabric — pick another to override.</p>}
            <RouteBuilder machines={machines} route={form.route} onChange={route => setForm(f => ({ ...f, route }))} />
            <p className="text-[11px] text-zinc-500">Each stage is booked on its free capacity, starting after the previous stage's lead time.</p>
          </div>
          <Button type="submit" disabled={busy || !form.route.length} className="md:col-span-2 rounded-sm" data-testid="job-submit-btn">{busy ? 'Planning…' : 'Create & auto-plan'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};
