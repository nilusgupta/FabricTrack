import React, { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Label } from '../../components/ui/label';
import { Input } from '../../components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Plus, Edit2, Trash2, ArrowRight, Copy } from 'lucide-react';
import { RouteBuilder } from './RouteBuilder';
import { RoutePreviewDialog } from './RoutePreviewDialog';
import { toast } from 'sonner';

const key = (s) => (s || '').trim().toLowerCase();

const FabricTags = ({ fabrics, selected, onChange }) => {
  const [q, setQ] = useState('');
  const shown = fabrics.filter(f => key(f).includes(key(q)));
  const toggle = (f) => onChange(selected.includes(f) ? selected.filter(x => x !== f) : [...selected, f]);
  return (
    <div className="space-y-1.5">
      <Input placeholder="Search fabric…" value={q} onChange={e => setQ(e.target.value)} className="h-8" data-testid="route-fabric-search" />
      <div className="border border-zinc-200 rounded-sm max-h-40 overflow-y-auto divide-y divide-zinc-50" data-testid="route-fabric-list">
        {shown.map(f => (
          <label key={f} className="flex items-center gap-2 px-2.5 py-1.5 text-sm cursor-pointer hover:bg-zinc-50">
            <input type="checkbox" checked={selected.includes(f)} onChange={() => toggle(f)} data-testid={`route-fabric-check-${key(f).replace(/\s+/g, '-')}`} />
            <span className="flex-1">{f}</span>
          </label>
        ))}
        {!shown.length && <div className="px-3 py-3 text-xs text-zinc-400">No fabric found.</div>}
      </div>
      <p className="text-[11px] text-zinc-500">{selected.length} fabric(s) – optional; these routes are listed first for those fabrics.</p>
    </div>
  );
};

const RouteRow = ({ t, byId, isAdmin, onEdit, onCopy, onDelete }) => (
  <div className="flex items-center gap-3 px-3 py-2.5 text-sm" data-testid={`route-row-${t.id}`}>
    <div className="flex-1 min-w-0">
      <div className="flex flex-wrap items-center gap-1">
        <b className="text-zinc-900 mr-1">{t.name}</b>
        {(t.fabric_types || []).map(f => <span key={f} className="px-1.5 py-0.5 text-[10px] border border-zinc-300 rounded-sm text-zinc-600">{f}</span>)}
      </div>
      <div className="flex flex-wrap items-center gap-1 mt-1.5 text-[11px] text-zinc-600">
        {t.route.map((id, i) => <React.Fragment key={`${id}-${i}`}>{i > 0 && <ArrowRight className="w-3 h-3 text-zinc-300" />}<span className="px-1.5 py-0.5 bg-zinc-100 rounded-sm">{byId[id] || 'Removed stage'}</span></React.Fragment>)}
      </div>
    </div>
    {isAdmin && <Button variant="ghost" size="icon" title="Copy" onClick={() => onCopy(t)} data-testid={`copy-route-${t.id}`}><Copy className="w-4 h-4" /></Button>}
    {isAdmin && <Button variant="ghost" size="icon" onClick={() => onEdit(t)} data-testid={`edit-route-${t.id}`}><Edit2 className="w-4 h-4" /></Button>}
    {isAdmin && <Button variant="ghost" size="icon" onClick={() => onDelete(t)} data-testid={`delete-route-${t.id}`}><Trash2 className="w-4 h-4 text-rose-500" /></Button>}
  </div>
);

// Named preset line stage routes; a fabric can have several. Edits preview, then re-plan open jobs on the route.
export default function FabricStagesTab({ machines, isAdmin }) {
  const [rows, setRows] = useState([]);
  const [fabrics, setFabrics] = useState([]);
  const [form, setForm] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const byId = Object.fromEntries(machines.map(m => [m.id, m.name]));
  const load = useCallback(async () => { setRows((await api.get('/ppt/templates')).data); }, []);
  useEffect(() => { load(); api.get('/fabric-types').then(r => setFabrics(r.data.map(x => x.name).sort((a, b) => a.localeCompare(b)))); }, [load]);
  const shown = rows.filter(t => !q || key(`${t.name} ${(t.fabric_types || []).join(' ')}`).includes(key(q)));

  const open = (t, copy = false, fabric = '') => {
    const route = (t?.route || []).filter(id => byId[id]);
    if (t && route.length < t.route.length) toast.warning('Removed stages that no longer exist – check the order and save');
    setForm({ id: copy ? '' : t?.id || '', name: t ? (copy ? `${t.name} (copy)` : t.name) : (fabric ? `${fabric} – ` : ''), fabric_types: t?.fabric_types || (fabric ? [fabric] : []), route });
  };
  const groups = (() => {
    const g = {};
    shown.forEach(t => (t.fabric_types?.length ? t.fabric_types : ['']).forEach(f => { (g[f] = g[f] || []).push(t); }));
    return Object.entries(g).sort(([a], [b]) => (!a) - (!b) || a.localeCompare(b));
  })();
  const [preview, setPreview] = useState(null);
  const fail = (err) => { const d = err.response?.data?.detail; toast.error(Array.isArray(d) ? d.map(x => x.msg).join(', ') : d || 'Failed to save'); };
  const bodyOf = () => ({ name: form.name, fabric_types: form.fabric_types, fabric_type: '', quality: '', route: form.route });
  const commit = async () => {
    setBusy(true);
    try {
      if (form.id) {
        const { data } = await api.put(`/ppt/templates/${form.id}`, bodyOf());
        const r = data.jobs_report || { updated: [], newly_late: [] };
        toast.success(`Route "${form.name}" saved`, { duration: 10000, description: `${r.updated.length} existing line job(s) re-planned.${r.newly_late?.length ? ` ${r.newly_late.length} now miss delivery: ${r.newly_late.map(m => m.job_no).join(', ')}` : ''}` });
      } else {
        await api.post('/ppt/templates', bodyOf());
        toast.success(`Route "${form.name}" saved`);
      }
      setPreview(null); setForm(null); load();
    } catch (err) { fail(err); } finally { setBusy(false); }
  };
  const save = async (e) => {
    e.preventDefault();
    if (!form.id) { commit(); return; }
    setBusy(true);
    try {
      const { data } = await api.post(`/ppt/templates/${form.id}/preview`, bodyOf());
      setBusy(false);
      if (!data.moves.length && !data.skipped.some(x => x.reason !== 'already on these stages')) commit(); else setPreview(data);
    } catch (err) { fail(err); setBusy(false); }
  };
  const remove = async (t) => {
    if (!window.confirm(`Delete route "${t.name}"? Existing line jobs keep their stages.`)) return;
    await api.delete(`/ppt/templates/${t.id}`); load();
  };

  return (
    <div className="space-y-3" data-testid="fabric-stages-tab">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-500 max-w-2xl">Named line stage routes. A fabric can have several – you pick one on PO okay or when creating a line job. Editing a route also re-plans every open line job on it – finished and running stages are kept, the rest move forward from today.</p>
        <div className="flex items-center gap-2">
          <Input placeholder="Search route or fabric…" value={q} onChange={e => setQ(e.target.value)} className="h-9 w-56" data-testid="route-search" />
          {isAdmin && <Button size="sm" className="rounded-sm shrink-0" onClick={() => open(null)} data-testid="add-route-btn"><Plus className="w-4 h-4 mr-1" /> Add route</Button>}
        </div>
      </div>
      {groups.map(([fabric, list]) => (
        <div key={fabric || 'none'} className="border border-zinc-200 rounded-sm bg-white" data-testid={`route-group-${fabric ? key(fabric).replace(/\s+/g, '-') : 'none'}`}>
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-zinc-50 border-b border-zinc-200">
            <h3 className="text-sm font-semibold text-zinc-800">{fabric || 'Not tagged to a fabric'} <span className="text-xs font-normal text-zinc-500">· {list.length} route{list.length === 1 ? '' : 's'}</span></h3>
            {isAdmin && fabric && <Button size="sm" variant="outline" className="h-7 rounded-sm text-xs" onClick={() => open(null, false, fabric)} data-testid={`add-route-for-${key(fabric).replace(/\s+/g, '-')}`}><Plus className="w-3.5 h-3.5 mr-1" /> Add route for {fabric}</Button>}
          </div>
          <div className="divide-y divide-zinc-100">
            {list.map(t => <RouteRow key={`${fabric}-${t.id}`} t={t} byId={byId} isAdmin={isAdmin} onEdit={open} onCopy={x => open({ ...x, fabric_types: fabric ? [fabric] : x.fabric_types }, true)} onDelete={remove} />)}
          </div>
        </div>
      ))}
      {!groups.length && <div className="border border-zinc-200 rounded-sm bg-white px-3 py-8 text-center text-sm text-zinc-400">No line stage routes yet.</div>}
      <Dialog open={!!form} onOpenChange={o => !o && setForm(null)}>
        <DialogContent className="max-w-lg rounded-sm max-h-[90vh] overflow-y-auto" data-testid="route-dialog">
          <DialogHeader><DialogTitle>{form?.id ? 'Edit route' : 'New line stage route'}</DialogTitle></DialogHeader>
          {form && (
            <form onSubmit={save} className="space-y-3">
              <div><Label>Route name *</Label><Input required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Cotton – Reactive print" data-testid="route-name-input" /></div>
              <div><Label>Used for fabrics</Label><FabricTags fabrics={fabrics} selected={form.fabric_types} onChange={fabric_types => setForm(f => ({ ...f, fabric_types }))} /></div>
              <RouteBuilder machines={machines} route={form.route} onChange={route => setForm(f => ({ ...f, route }))} />
              <Button type="submit" disabled={busy || !form.route.length || !form.name.trim()} className="w-full rounded-sm" data-testid="route-save-btn">{busy ? 'Saving…' : 'Save route'}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <RoutePreviewDialog preview={preview} name={form?.name} busy={busy} onConfirm={commit} onClose={() => setPreview(null)} />
    </div>
  );
}
