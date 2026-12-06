import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Switch } from '../../components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Plus, Edit2, Trash2 } from 'lucide-react';
import { WEEKDAYS } from './plannerUtils';
import { toast } from 'sonner';
import { ResponsiblePicker } from './ResponsiblePicker';

const EMPTY = { name: '', process: '', daily_capacity: '', off_days: [6], order: 0, is_active: true, role: '', share: 1, speed_m_min: 0, ends: 1, lead_time_days: 1, responsible_users: [] };
const ROLES = [['', 'Other'], ['pretreat', 'Pretreatment'], ['printer', 'Printer'], ['steamer', 'Steamer'], ['washer', 'Washing'], ['stenter', 'Stenter']];

export default function MachinesTab({ machines, isAdmin, onChanged }) {
  const [form, setForm] = useState(null);
  const [pp, setPp] = useState({ running_hours: 20, efficiency: 0.85 });
  const [users, setUsers] = useState([]);
  useEffect(() => { api.get('/pp/settings').then(r => setPp(r.data)).catch(() => {}); api.get('/users').then(r => setUsers(r.data.filter(u => u.is_active !== false))).catch(() => {}); }, []);
  const userName = Object.fromEntries(users.map(u => [u._id, u.name]));
  const speedCap = (f) => Math.round(Number(f.speed_m_min) * 60 * pp.running_hours * pp.efficiency * Math.max(Number(f.ends) || 1, 1));
  const [editId, setEditId] = useState(null);

  const openNew = () => { setEditId(null); setForm({ ...EMPTY, order: machines.length }); };
  const openEdit = (m) => { setEditId(m.id); setForm({ ...EMPTY, ...m }); };
  const toggleDay = (i) => setForm(f => ({ ...f, off_days: f.off_days.includes(i) ? f.off_days.filter(d => d !== i) : [...f.off_days, i] }));

  const save = async (e) => {
    e.preventDefault();
    const body = { name: form.name, process: form.process, daily_capacity: Number(form.daily_capacity) || 0, off_days: form.off_days, order: Number(form.order) || 0, is_active: form.is_active, role: form.role, share: Number(form.share), speed_m_min: Number(form.speed_m_min) || 0, ends: Number(form.ends) || 1, lead_time_days: form.lead_time_days === '' ? 1 : Math.max(0, parseInt(form.lead_time_days, 10) || 0), responsible_users: form.responsible_users || [] };
    try {
      if (editId) await api.put(`/ppt/machines/${editId}`, body); else await api.post('/ppt/machines', body);
      toast.success('Machine saved'); setForm(null); onChanged();
    } catch (err) { toast.error(err.response?.data?.detail || 'Failed to save'); }
  };

  const remove = async (m) => {
    if (!window.confirm(`Delete ${m.name}?`)) return;
    try { await api.delete(`/ppt/machines/${m.id}`); toast.success('Deleted'); onChanged(); }
    catch (err) { toast.error(err.response?.data?.detail || 'Failed'); }
  };

  return (
    <div className="space-y-3" data-testid="machines-tab">
      <div className="flex items-center justify-between">
        <p className="text-sm text-zinc-500">Line stages in route order. Capacity is metres per working day; lead time is days before the next stage can start.</p>
        {isAdmin && <Button size="sm" className="rounded-sm" onClick={openNew} data-testid="add-machine-btn"><Plus className="w-4 h-4 mr-1" /> Add line stage</Button>}
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white divide-y divide-zinc-100">
        {machines.map(m => (
          <div key={m.id} className="flex items-center gap-3 px-3 py-2.5 text-sm" data-testid={`machine-row-${m.id}`}>
            <span className="w-6 text-xs text-zinc-400 tabular-nums">{m.order}</span>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-zinc-800">{m.name} {!m.is_active && <span className="text-[10px] text-zinc-400 font-normal">(inactive)</span>}</div>
              <div className="text-xs text-zinc-500">{m.process || '—'} · off: {[...(m.off_days || [])].sort((a, b) => a - b).map(d => WEEKDAYS[d]).join(', ') || 'none'}</div>
              <div className="text-xs text-zinc-500" data-testid={`machine-responsible-${m.id}`}>Responsible: {(m.responsible_users || []).map(id => userName[id]).filter(Boolean).join(', ') || '—'}</div>
            </div>
            <span className="font-mono text-xs text-zinc-700">{m.daily_capacity} m/day · lead {m.lead_time_days ?? 1}d</span>
            {isAdmin && <>
              <Button variant="ghost" size="icon" onClick={() => openEdit(m)} data-testid={`edit-machine-${m.id}`}><Edit2 className="w-4 h-4" /></Button>
              <Button variant="ghost" size="icon" onClick={() => remove(m)} data-testid={`delete-machine-${m.id}`}><Trash2 className="w-4 h-4 text-rose-500" /></Button>
            </>}
          </div>
        ))}
        {machines.length === 0 && <div className="px-3 py-8 text-center text-sm text-zinc-400">No machines yet.</div>}
      </div>
      <Dialog open={!!form} onOpenChange={o => !o && setForm(null)}>
        <DialogContent className="max-w-md rounded-sm" data-testid="machine-dialog">
          <DialogHeader><DialogTitle>{editId ? 'Edit line stage' : 'Add line stage'}</DialogTitle></DialogHeader>
          {form && (
            <form onSubmit={save} className="space-y-3">
              <div><Label>Name</Label><Input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} data-testid="machine-name-input" /></div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2"><Label>Process</Label><Input placeholder="Printing, Steaming…" value={form.process} onChange={e => setForm({ ...form, process: e.target.value })} data-testid="machine-process-input" /></div>
                <div><Label>Order</Label><Input type="number" value={form.order} onChange={e => setForm({ ...form, order: e.target.value })} data-testid="machine-order-input" /></div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div><Label>Speed (m/min)</Label><Input type="number" min="0" value={form.speed_m_min} onChange={e => setForm({ ...form, speed_m_min: e.target.value })} data-testid="machine-speed-input" /></div>
                <div><Label>Ends</Label><Input type="number" min="1" value={form.ends} onChange={e => setForm({ ...form, ends: e.target.value })} data-testid="machine-ends-input" /></div>
                <div><Label>Daily capacity (m)</Label><Input required={!(Number(form.speed_m_min) > 0)} disabled={Number(form.speed_m_min) > 0} type="number" min="1" value={Number(form.speed_m_min) > 0 ? speedCap(form) : form.daily_capacity} onChange={e => setForm({ ...form, daily_capacity: e.target.value })} data-testid="machine-capacity-input" /></div>
              </div>
              <p className="text-[11px] text-zinc-500 -mt-1">With a speed, capacity = speed × 60 × running hours × efficiency × ends (from Print planning → Settings).</p>
              <div className="grid grid-cols-3 gap-2">
                <div><Label>Lead time (days)</Label><Input type="number" min="0" max="60" value={form.lead_time_days} onChange={e => setForm({ ...form, lead_time_days: e.target.value })} data-testid="machine-lead-input" /></div>
                <div><Label>Line role</Label><select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} className="w-full h-9 border border-zinc-200 rounded-md text-sm px-2 bg-white" data-testid="machine-role-select">{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                <div><Label>Share of fabric (0–1)</Label><Input type="number" step="0.05" min="0" max="1" value={form.share} onChange={e => setForm({ ...form, share: e.target.value })} data-testid="machine-share-input" /></div>
              </div>
              <div>
                <Label>Off days</Label>
                <div className="flex gap-1 mt-1">
                  {WEEKDAYS.map((d, i) => (
                    <button key={d} type="button" onClick={() => toggleDay(i)} data-testid={`machine-off-${i}`}
                      className={`flex-1 text-xs py-1.5 border rounded-sm ${form.off_days.includes(i) ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white text-zinc-600 border-zinc-200'}`}>{d}</button>
                  ))}
                </div>
              </div>
              <ResponsiblePicker users={users} value={form.responsible_users || []} onChange={v => setForm({ ...form, responsible_users: v })} />
              <div className="flex items-center gap-2"><Switch checked={form.is_active} onCheckedChange={v => setForm({ ...form, is_active: v })} data-testid="machine-active-switch" /><Label>Active</Label></div>
              <Button type="submit" className="w-full rounded-sm" data-testid="machine-save-btn">Save</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
