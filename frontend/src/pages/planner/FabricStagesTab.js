import React, { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Label } from '../../components/ui/label';
import { Input } from '../../components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Plus, Edit2, Trash2, ArrowRight } from 'lucide-react';
import { RouteBuilder } from './RouteBuilder';
import { toast } from 'sonner';

const key = (s) => (s || '').trim().toLowerCase();

const FabricPicker = ({ fabrics, selected, owner, onChange }) => {
  const [q, setQ] = useState('');
  const shown = fabrics.filter(f => key(f).includes(key(q)));
  const toggle = (f) => onChange(selected.includes(f) ? selected.filter(x => x !== f) : [...selected, f]);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <Input placeholder="Search fabric…" value={q} onChange={e => setQ(e.target.value)} className="h-8" data-testid="fabric-stages-search" />
        <button type="button" className="text-xs underline whitespace-nowrap" onClick={() => onChange([...new Set([...selected, ...shown])])} data-testid="fabric-stages-select-all">Select shown</button>
        <button type="button" className="text-xs underline whitespace-nowrap" onClick={() => onChange([])} data-testid="fabric-stages-clear">Clear</button>
      </div>
      <div className="border border-zinc-200 rounded-sm max-h-52 overflow-y-auto divide-y divide-zinc-50" data-testid="fabric-stages-fabric-list">
        {shown.map(f => (
          <label key={f} className="flex items-center gap-2 px-2.5 py-1.5 text-sm cursor-pointer hover:bg-zinc-50">
            <input type="checkbox" checked={selected.includes(f)} onChange={() => toggle(f)} data-testid={`fabric-stages-check-${key(f).replace(/\s+/g, '-')}`} />
            <span className="flex-1">{f}</span>
            {owner[key(f)] && <span className="text-[10px] text-amber-700">has stages – will be replaced</span>}
          </label>
        ))}
        {!shown.length && <div className="px-3 py-3 text-xs text-zinc-400">No fabric found.</div>}
      </div>
      <p className="text-[11px] text-zinc-500" data-testid="fabric-stages-selected-count">{selected.length} fabric(s) selected</p>
    </div>
  );
};

const RESULT_ROWS = [
  ['updated', 'Updated and re-planned from today', 'text-emerald-700'],
  ['already_same', 'Already on these stages', 'text-zinc-600'],
  ['completed', 'Completed – not changed', 'text-zinc-500'],
  ['own_stages', 'Fabric has its own line stages – not changed', 'text-zinc-500'],
  ['nothing_left', 'No stages left to plan – not changed', 'text-amber-700'],
];

const JobsResult = ({ result, onClose }) => (
  <Dialog open={!!result} onOpenChange={o => !o && onClose()}>
    <DialogContent className="max-w-md rounded-sm" data-testid="fabric-stages-result">
      <DialogHeader><DialogTitle>Existing line jobs</DialogTitle></DialogHeader>
      {result?.oldServer ? (
        <p className="text-sm text-rose-700" data-testid="fabric-stages-old-server">The server is still running the old backend, so existing jobs were not updated. Restart the backend on the server, then save again.</p>
      ) : result && !result.matched ? (
        <div className="space-y-2 text-sm" data-testid="fabric-stages-no-match">
          <p>No line jobs use the fabric {result.fabrics.map(f => <b key={f}>"{f}" </b>)}.</p>
          <p className="text-xs text-zinc-500">A job is updated when its fabric matches the fabric name here. Fabric names on open line jobs:</p>
          <div className="flex flex-wrap gap-1">{result.openFabrics.length ? result.openFabrics.map(f => <span key={f} className="text-xs px-1.5 py-0.5 border border-zinc-300 rounded-sm">{f}</span>) : <span className="text-xs text-zinc-400">none</span>}</div>
        </div>
      ) : result && (
        <div className="space-y-2" data-testid="fabric-stages-report">
          {RESULT_ROWS.filter(([k]) => result.rep[k].length).map(([k, label, cls]) => (
            <div key={k} data-testid={`fabric-stages-report-${k}`}>
              <div className={`text-sm font-semibold ${cls}`}>{label} ({result.rep[k].length})</div>
              <div className="text-xs font-mono text-zinc-600 break-words">{result.rep[k].join(', ')}</div>
            </div>
          ))}
        </div>
      )}
    </DialogContent>
  </Dialog>
);

// Line stages per fabric type (stored as route templates). Fabrics with the same stages are shown and edited together.
export default function FabricStagesTab({ machines, isAdmin }) {
  const [rows, setRows] = useState([]);
  const [fabrics, setFabrics] = useState([]);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const byId = Object.fromEntries(machines.map(m => [m.id, m.name]));
  const load = useCallback(async () => { setRows((await api.get('/ppt/templates')).data); }, []);
  useEffect(() => { load(); api.get('/fabric-types').then(r => setFabrics(r.data.map(x => x.name))); }, [load]);

  const groups = useMemo(() => {
    const g = {};
    rows.forEach(t => { const k = t.route.join('>'); (g[k] = g[k] || { route: t.route, items: [] }).items.push(t); });
    return Object.values(g);
  }, [rows]);
  const owner = useMemo(() => Object.fromEntries(rows.map(t => [key(t.fabric_type || t.name), t])), [rows]);
  const allFabrics = useMemo(() => [...new Set([...fabrics, ...rows.map(t => t.fabric_type || t.name)])].sort((a, b) => a.localeCompare(b)), [fabrics, rows]);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const chosen = new Set(form.fabrics.map(key));
      const rep = { updated: [], already_same: [], completed: [], own_stages: [], nothing_left: [] };
      let oldServer = false;
      for (const f of form.fabrics) {
        const body = { name: f, fabric_type: f, quality: '', route: form.route };
        const t = owner[key(f)];
        const r = t ? await api.put(`/ppt/templates/${t.id}`, body) : await api.post('/ppt/templates', body);
        if (!r.data.jobs_report) oldServer = true;
        Object.keys(rep).forEach(k => rep[k].push(...(r.data.jobs_report?.[k] || [])));
      }
      const matched = Object.values(rep).reduce((t, l) => t + l.length, 0);
      let open = [];
      if (!matched && !oldServer) {
        const jobs = (await api.get('/ppt/jobs')).data.filter(j => j.source !== 'print_run' && j.status !== 'completed');
        open = [...new Set(jobs.map(j => (j.fabric_type || '').trim()).filter(Boolean))].sort();
      }
      setResult({ rep, oldServer, matched, fabrics: form.fabrics, openFabrics: open });
      for (const t of form.original) if (!chosen.has(key(t.fabric_type || t.name))) await api.delete(`/ppt/templates/${t.id}`);
      toast.success(`Line stages saved for ${form.fabrics.length} fabric(s)`); setForm(null); load();
    } catch (err) {
      const d = err.response?.data?.detail;
      toast.error(Array.isArray(d) ? d.map(x => x.msg).join(', ') : d || 'Failed to save'); load();
    }
    finally { setBusy(false); }
  };
  const remove = async (g) => {
    if (!window.confirm(`Remove these line stages for ${g.items.length} fabric(s)?`)) return;
    for (const t of g.items) await api.delete(`/ppt/templates/${t.id}`);
    load();
  };
  const edit = (g) => {
    const route = g.route.filter(id => byId[id]);
    if (route.length < g.route.length) toast.warning('Removed stages that no longer exist – check the order and save');
    setForm({ route, fabrics: g.items.map(t => t.fabric_type || t.name), original: g.items });
  };
  const visibleOwner = form ? Object.fromEntries(Object.entries(owner).filter(([, t]) => !form.original.some(o => o.id === t.id))) : {};

  return (
    <div className="space-y-3" data-testid="fabric-stages-tab">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-zinc-500">Line stages for each fabric type. Tick several fabrics that run on the same stages. New and existing line jobs (not-yet-done stages) follow these; other fabrics use one stage per process.</p>
        {isAdmin && <Button size="sm" className="rounded-sm shrink-0" onClick={() => setForm({ fabrics: [], route: [], original: [] })} data-testid="add-fabric-stages-btn"><Plus className="w-4 h-4 mr-1" /> Add line stages</Button>}
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white divide-y divide-zinc-100">
        {groups.map(g => (
          <div key={g.route.join('>')} className="flex items-center gap-3 px-3 py-2.5 text-sm" data-testid={`fabric-stages-row-${g.items[0].id}`}>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap gap-1">
                {g.items.map(t => <span key={t.id} className="px-1.5 py-0.5 text-xs font-semibold border border-zinc-300 rounded-sm">{t.fabric_type || t.name}</span>)}
              </div>
              <div className="flex flex-wrap items-center gap-1 mt-1.5 text-[11px] text-zinc-600">
                {g.route.map((id, i) => <React.Fragment key={`${id}-${i}`}>{i > 0 && <ArrowRight className="w-3 h-3 text-zinc-300" />}<span className="px-1.5 py-0.5 bg-zinc-100 rounded-sm">{byId[id] || 'Removed stage'}</span></React.Fragment>)}
              </div>
            </div>
            {isAdmin && <Button variant="ghost" size="icon" onClick={() => edit(g)} data-testid={`edit-fabric-stages-${g.items[0].id}`}><Edit2 className="w-4 h-4" /></Button>}
            {isAdmin && <Button variant="ghost" size="icon" onClick={() => remove(g)} data-testid={`delete-fabric-stages-${g.items[0].id}`}><Trash2 className="w-4 h-4 text-rose-500" /></Button>}
          </div>
        ))}
        {!groups.length && <div className="px-3 py-8 text-center text-sm text-zinc-400">No fabric line stages yet.</div>}
      </div>
      <JobsResult result={result} onClose={() => setResult(null)} />
      <Dialog open={!!form} onOpenChange={o => !o && setForm(null)}>
        <DialogContent className="max-w-lg rounded-sm max-h-[90vh] overflow-y-auto" data-testid="fabric-stages-dialog">
          <DialogHeader><DialogTitle>{form?.original.length ? 'Edit line stages' : 'Line stages for fabrics'}</DialogTitle></DialogHeader>
          {form && (
            <form onSubmit={save} className="space-y-3">
              <div>
                <Label>Fabric types *</Label>
                <FabricPicker fabrics={allFabrics} selected={form.fabrics} owner={visibleOwner} onChange={fabrics => setForm(f => ({ ...f, fabrics }))} />
              </div>
              <RouteBuilder machines={machines} route={form.route} onChange={route => setForm(f => ({ ...f, route }))} />
              <Button type="submit" disabled={busy || !form.route.length || !form.fabrics.length} className="w-full rounded-sm" data-testid="fabric-stages-save-btn">
                {busy ? 'Saving…' : `Save line stages for ${form.fabrics.length} fabric(s)`}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
