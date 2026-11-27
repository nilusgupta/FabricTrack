import React, { useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Checkbox } from '../../components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Plus, Trash2, CalendarOff } from 'lucide-react';
import { fmtDay, todayISO } from './plannerUtils';
import { toast } from 'sonner';

const EMPTY = { date: todayISO(), end_date: '', name: '', machine_ids: [], replan: true };

export default function HolidaysTab({ holidays, machines, isAdmin, onChanged }) {
  const [form, setForm] = useState(null);
  const byId = Object.fromEntries(machines.map(m => [m.id, m.name]));
  const toggleMachine = (id) => setForm(f => ({ ...f, machine_ids: f.machine_ids.includes(id) ? f.machine_ids.filter(x => x !== id) : [...f.machine_ids, id] }));

  const save = async (e) => {
    e.preventDefault();
    try {
      const r = await api.post('/ppt/holidays', form);
      const n = r.data.replanned_jobs.length;
      toast.success(n ? `Holiday saved — re-planned ${n} job(s): ${r.data.replanned_jobs.join(', ')}` : 'Holiday saved');
      setForm(null); onChanged();
    } catch (err) { toast.error(err.response?.data?.detail || 'Failed to save'); }
  };

  const remove = async (h) => {
    if (!window.confirm(`Remove ${h.name}?`)) return;
    const replan = window.confirm('Re-plan jobs from today so they can use these days again?');
    const r = await api.delete(`/ppt/holidays/${h.id}`, { params: { replan } });
    const n = r.data.replanned_jobs?.length || 0;
    toast.success(n ? `Removed — re-planned ${n} job(s)` : 'Removed'); onChanged();
  };

  const upcoming = holidays.filter(h => (h.end_date || h.date) >= todayISO());
  const past = holidays.filter(h => (h.end_date || h.date) < todayISO());
  const Row = (h) => (
    <div key={h.id} className="flex items-center gap-3 px-3 py-2.5 text-sm" data-testid={`holiday-row-${h.id}`}>
      <CalendarOff className="w-4 h-4 text-zinc-400 shrink-0" />
      <div className="w-36 font-mono text-xs text-zinc-700">{fmtDay(h.date)}{h.end_date && h.end_date !== h.date ? ` → ${fmtDay(h.end_date)}` : ''}</div>
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-zinc-800">{h.name}</div>
        <div className="text-[11px] text-zinc-500 truncate">{h.machine_ids?.length ? `Machines: ${h.machine_ids.map(id => byId[id] || '?').join(', ')}` : 'Whole factory'}</div>
      </div>
      {isAdmin && <Button variant="ghost" size="icon" onClick={() => remove(h)} data-testid={`delete-holiday-${h.id}`}><Trash2 className="w-4 h-4 text-rose-500" /></Button>}
    </div>
  );

  return (
    <div className="space-y-3" data-testid="holidays-tab">
      <div className="flex items-center justify-between">
        <p className="text-sm text-zinc-500">Festival closures and maintenance shutdowns. Planning skips these days.</p>
        {isAdmin && <Button size="sm" className="rounded-sm" onClick={() => setForm({ ...EMPTY })} data-testid="add-holiday-btn"><Plus className="w-4 h-4 mr-1" /> Add holiday</Button>}
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white divide-y divide-zinc-100">
        {upcoming.map(Row)}
        {upcoming.length === 0 && <div className="px-3 py-8 text-center text-sm text-zinc-400">No upcoming holidays.</div>}
      </div>
      {past.length > 0 && <details className="text-sm"><summary className="cursor-pointer text-zinc-500 text-xs">Past ({past.length})</summary><div className="mt-2 border border-zinc-200 rounded-sm bg-white divide-y divide-zinc-100 opacity-70">{past.map(Row)}</div></details>}
      <Dialog open={!!form} onOpenChange={o => !o && setForm(null)}>
        <DialogContent className="max-w-md rounded-sm" data-testid="holiday-dialog">
          <DialogHeader><DialogTitle>Add holiday / shutdown</DialogTitle></DialogHeader>
          {form && (
            <form onSubmit={save} className="space-y-3">
              <div><Label>Name</Label><Input required placeholder="Diwali, Stenter maintenance…" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} data-testid="holiday-name-input" /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>From</Label><Input required type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} data-testid="holiday-date-input" /></div>
                <div><Label>To (optional)</Label><Input type="date" min={form.date} value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} data-testid="holiday-end-input" /></div>
              </div>
              <div>
                <Label>Applies to</Label>
                <p className="text-[11px] text-zinc-500 mb-1">Leave all unticked for a whole-factory closure.</p>
                <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-auto">
                  {machines.map(m => (
                    <label key={m.id} className="flex items-center gap-2 text-xs border border-zinc-200 rounded-sm px-2 py-1.5 cursor-pointer">
                      <Checkbox checked={form.machine_ids.includes(m.id)} onCheckedChange={() => toggleMachine(m.id)} data-testid={`holiday-machine-${m.id}`} />{m.name}
                    </label>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={form.replan} onCheckedChange={v => setForm({ ...form, replan: !!v })} data-testid="holiday-replan-checkbox" />
                Re-plan jobs already booked on these days
              </label>
              <Button type="submit" className="w-full rounded-sm" data-testid="holiday-save-btn">Save</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
