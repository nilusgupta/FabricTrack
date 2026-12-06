import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { OP_STATUS } from './plannerUtils';
import { ProductionLog } from './ProductionLog';
import { toast } from 'sonner';

// Update status / actual metres / remarks for one stage of a job, or move it to another date.
export const OpDialog = ({ item, machines, onClose, onSaved }) => {
  const today = new Date().toLocaleDateString('en-CA');
  const [form, setForm] = useState({ status: 'planned', remarks: '', done_date: today });
  const [moveDate, setMoveDate] = useState('');
  const [moveMachine, setMoveMachine] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!item) return;
    setForm({ status: item.status, remarks: item.remarks || '', done_date: item.done_date || new Date().toLocaleDateString('en-CA') });
    setMoveDate(item.date || '');
    setMoveMachine(item.machine_id);
  }, [item]);

  if (!item) return null;
  const machine = machines.find(m => m.id === item.machine_id);
  const sameProcess = machines.filter(m => m.is_active && (m.process || '') === (machine?.process || ''));

  const run = async (fn, msg) => {
    setBusy(true);
    try { await fn(); toast.success(msg); onSaved(); onClose(); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };

  const save = () => run(() => api.put(`/ppt/jobs/${item.job_id}/ops/${item.op_id}`, {
    status: form.status, remarks: form.remarks, ...(form.status === 'done' ? { done_date: form.done_date } : {}),
  }), form.status === 'done' ? 'Stage done – next stages re-planned' : 'Stage updated');

  const move = () => run(() => api.put(`/ppt/jobs/${item.job_id}/ops/${item.op_id}/move`, {
    date: moveDate, machine_id: moveMachine, cascade: true,
  }), 'Stage moved, later stages re-planned');

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md rounded-sm" data-testid="op-dialog">
        <DialogHeader>
          <DialogTitle className="text-base">{item.job_no} · {item.design_no}</DialogTitle>
          <p className="text-xs text-zinc-500">Stage {item.seq + 1}/{item.total_ops} on <b>{machine?.name}</b> · {item.metres} m planned this day · job {item.job_metres} m</p>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs uppercase tracking-wide text-zinc-500">Status</Label>
            <div className="grid grid-cols-5 gap-1 mt-1">
              {Object.entries(OP_STATUS).map(([k, v]) => (
                <button key={k} type="button" onClick={() => setForm(f => ({ ...f, status: k }))} data-testid={`op-status-${k}`}
                  className={`text-[10px] font-semibold uppercase py-1.5 border rounded-sm transition-colors ${form.status === k ? v.cls + ' ring-1 ring-zinc-900' : 'bg-white text-zinc-500 border-zinc-200 hover:bg-zinc-50'}`}>
                  {v.label}
                </button>
              ))}
            </div>
          </div>
          {form.status === 'done' && (
            <div>
              <Label className="text-xs text-zinc-500">Done on</Label>
              <Input type="date" max={today} value={form.done_date} onChange={e => setForm(f => ({ ...f, done_date: e.target.value }))} data-testid="op-done-date-input" />
              <p className="text-[11px] text-zinc-500 mt-1">The next stages are re-planned to follow this date.</p>
            </div>
          )}
          <div>
            <Label className="text-xs text-zinc-500">Remarks</Label>
            <Textarea rows={1} value={form.remarks} onChange={e => setForm(f => ({ ...f, remarks: e.target.value }))} data-testid="op-remarks-input" />
          </div>
          <Button className="w-full rounded-sm" disabled={busy} onClick={save} data-testid="op-save-btn">Save status</Button>
          <div className="border-t border-zinc-200 pt-3">
            <ProductionLog jobId={item.job_id} opId={item.op_id} defaultDate={item.date && item.date <= new Date().toISOString().slice(0, 10) ? item.date : undefined} onChanged={onSaved} />
          </div>
          {item.status !== 'done' && (
            <div className="border-t border-zinc-200 pt-3 space-y-2">
              <Label className="text-xs uppercase tracking-wide text-zinc-500">Move stage</Label>
              <div className="grid grid-cols-2 gap-2">
                <Input type="date" value={moveDate} onChange={e => setMoveDate(e.target.value)} data-testid="op-move-date" />
                <select value={moveMachine} onChange={e => setMoveMachine(e.target.value)} data-testid="op-move-machine"
                  className="h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white">
                  {sameProcess.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
              <Button variant="outline" className="w-full rounded-sm" disabled={busy || !moveDate} onClick={move} data-testid="op-move-btn">Move & re-plan later stages</Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
