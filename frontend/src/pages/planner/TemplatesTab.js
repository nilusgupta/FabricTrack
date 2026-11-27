import React, { useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Plus, Edit2, Trash2, ArrowRight } from 'lucide-react';
import { RouteBuilder } from './RouteBuilder';
import { toast } from 'sonner';

export default function TemplatesTab({ templates, machines, isAdmin, onChanged }) {
  const [form, setForm] = useState(null);
  const [editId, setEditId] = useState(null);
  const byId = Object.fromEntries(machines.map(m => [m.id, m.name]));

  const save = async (e) => {
    e.preventDefault();
    if (!form.route.length) return;
    const body = { name: form.name, fabric_type: form.fabric_type, quality: form.quality, route: form.route };
    try {
      if (editId) await api.put(`/ppt/templates/${editId}`, body); else await api.post('/ppt/templates', body);
      toast.success('Route saved'); setForm(null); onChanged();
    } catch (err) { toast.error(err.response?.data?.detail || 'Failed to save'); }
  };
  const remove = async (t) => {
    if (!window.confirm(`Delete route ${t.name}?`)) return;
    await api.delete(`/ppt/templates/${t.id}`); toast.success('Deleted'); onChanged();
  };

  return (
    <div className="space-y-3" data-testid="templates-tab">
      <div className="flex items-center justify-between">
        <p className="text-sm text-zinc-500">Saved machine routes. Tag a fabric or quality so it's suggested automatically on new jobs.</p>
        <Button size="sm" className="rounded-sm" onClick={() => { setEditId(null); setForm({ name: '', fabric_type: '', quality: '', route: [] }); }} data-testid="add-template-btn"><Plus className="w-4 h-4 mr-1" /> New route</Button>
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white divide-y divide-zinc-100">
        {templates.map(t => (
          <div key={t.id} className="flex items-center gap-3 px-3 py-2.5 text-sm" data-testid={`template-row-${t.id}`}>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-zinc-800">{t.name} <span className="text-[11px] font-normal text-zinc-500">{[t.fabric_type, t.quality].filter(Boolean).join(' · ')}</span></div>
              <div className="flex flex-wrap items-center gap-1 mt-1 text-[11px] text-zinc-600">
                {t.route.map((id, i) => <React.Fragment key={`${id}-${i}`}>{i > 0 && <ArrowRight className="w-3 h-3 text-zinc-300" />}<span className="px-1.5 py-0.5 bg-zinc-100 rounded-sm">{byId[id] || 'Removed machine'}</span></React.Fragment>)}
              </div>
            </div>
            <Button variant="ghost" size="icon" onClick={() => { setEditId(t.id); setForm({ ...t }); }} data-testid={`edit-template-${t.id}`}><Edit2 className="w-4 h-4" /></Button>
            {isAdmin && <Button variant="ghost" size="icon" onClick={() => remove(t)} data-testid={`delete-template-${t.id}`}><Trash2 className="w-4 h-4 text-rose-500" /></Button>}
          </div>
        ))}
        {templates.length === 0 && <div className="px-3 py-8 text-center text-sm text-zinc-400">No saved routes yet.</div>}
      </div>
      <Dialog open={!!form} onOpenChange={o => !o && setForm(null)}>
        <DialogContent className="max-w-lg rounded-sm max-h-[90vh] overflow-y-auto" data-testid="template-dialog">
          <DialogHeader><DialogTitle>{editId ? 'Edit route' : 'New route'}</DialogTitle></DialogHeader>
          {form && (
            <form onSubmit={save} className="space-y-3">
              <div><Label>Route name</Label><Input required placeholder="Reactive on cotton" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} data-testid="template-name-input" /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>Fabric type</Label><Input value={form.fabric_type} onChange={e => setForm({ ...form, fabric_type: e.target.value })} data-testid="template-fabric-input" /></div>
                <div><Label>Quality</Label><Input value={form.quality} onChange={e => setForm({ ...form, quality: e.target.value })} data-testid="template-quality-input" /></div>
              </div>
              <RouteBuilder machines={machines} route={form.route} onChange={route => setForm(f => ({ ...f, route }))} />
              <Button type="submit" disabled={!form.route.length} className="w-full rounded-sm" data-testid="template-save-btn">Save route</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
