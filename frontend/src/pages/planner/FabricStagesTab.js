import React, { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Label } from '../../components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Plus, Edit2, Trash2, ArrowRight } from 'lucide-react';
import { RouteBuilder } from './RouteBuilder';
import { toast } from 'sonner';

// Line stages per fabric type (stored as route templates; matched by fabric type on new line jobs).
export default function FabricStagesTab({ machines, isAdmin }) {
  const [rows, setRows] = useState([]);
  const [fabrics, setFabrics] = useState([]);
  const [form, setForm] = useState(null);
  const byId = Object.fromEntries(machines.map(m => [m.id, m.name]));
  const load = useCallback(async () => { setRows((await api.get('/ppt/templates')).data); }, []);
  useEffect(() => { load(); api.get('/fabric-types').then(r => setFabrics(r.data)); }, [load]);
  const used = new Set(rows.map(r => (r.fabric_type || '').toLowerCase()));

  const save = async (e) => {
    e.preventDefault();
    const body = { name: form.fabric_type, fabric_type: form.fabric_type, quality: '', route: form.route };
    try {
      if (form.id) await api.put(`/ppt/templates/${form.id}`, body); else await api.post('/ppt/templates', body);
      toast.success('Line stages saved'); setForm(null); load();
    } catch (err) { toast.error(err.response?.data?.detail || 'Failed to save'); }
  };
  const remove = async (t) => {
    if (!window.confirm(`Remove line stages for ${t.fabric_type || t.name}?`)) return;
    await api.delete(`/ppt/templates/${t.id}`); load();
  };

  return (
    <div className="space-y-3" data-testid="fabric-stages-tab">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-zinc-500">Line stages for each fabric type. New line jobs (and PO okay) use these stages; other fabrics use one stage per process.</p>
        {isAdmin && <Button size="sm" className="rounded-sm shrink-0" onClick={() => setForm({ fabric_type: '', route: [] })} data-testid="add-fabric-stages-btn"><Plus className="w-4 h-4 mr-1" /> Add fabric</Button>}
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white divide-y divide-zinc-100">
        {rows.map(t => (
          <div key={t.id} className="flex items-center gap-3 px-3 py-2.5 text-sm" data-testid={`fabric-stages-row-${t.id}`}>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-zinc-800">{t.fabric_type || t.name}</div>
              <div className="flex flex-wrap items-center gap-1 mt-1 text-[11px] text-zinc-600">
                {t.route.map((id, i) => <React.Fragment key={`${id}-${i}`}>{i > 0 && <ArrowRight className="w-3 h-3 text-zinc-300" />}<span className="px-1.5 py-0.5 bg-zinc-100 rounded-sm">{byId[id] || 'Removed stage'}</span></React.Fragment>)}
              </div>
            </div>
            {isAdmin && <Button variant="ghost" size="icon" onClick={() => setForm({ ...t })} data-testid={`edit-fabric-stages-${t.id}`}><Edit2 className="w-4 h-4" /></Button>}
            {isAdmin && <Button variant="ghost" size="icon" onClick={() => remove(t)} data-testid={`delete-fabric-stages-${t.id}`}><Trash2 className="w-4 h-4 text-rose-500" /></Button>}
          </div>
        ))}
        {!rows.length && <div className="px-3 py-8 text-center text-sm text-zinc-400">No fabric line stages yet.</div>}
      </div>
      <Dialog open={!!form} onOpenChange={o => !o && setForm(null)}>
        <DialogContent className="max-w-lg rounded-sm max-h-[90vh] overflow-y-auto" data-testid="fabric-stages-dialog">
          <DialogHeader><DialogTitle>{form?.id ? 'Edit line stages' : 'Line stages for a fabric'}</DialogTitle></DialogHeader>
          {form && (
            <form onSubmit={save} className="space-y-3">
              <div>
                <Label>Fabric type *</Label>
                <select required value={form.fabric_type} onChange={e => setForm({ ...form, fabric_type: e.target.value })} data-testid="fabric-stages-fabric-select"
                  className="w-full h-9 border border-zinc-200 rounded-md text-sm px-2 bg-white">
                  <option value="">Pick fabric type…</option>
                  {form.fabric_type && !fabrics.some(x => x.name === form.fabric_type) && <option value={form.fabric_type}>{form.fabric_type}</option>}
                  {fabrics.filter(x => x.name === form.fabric_type || !used.has(x.name.toLowerCase())).map(x => <option key={x.id} value={x.name}>{x.name}</option>)}
                </select>
              </div>
              <RouteBuilder machines={machines} route={form.route} onChange={route => setForm(f => ({ ...f, route }))} />
              <Button type="submit" disabled={!form.route.length || !form.fabric_type} className="w-full rounded-sm" data-testid="fabric-stages-save-btn">Save line stages</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
