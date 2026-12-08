import React, { useState } from 'react';
import api from '../../lib/api';
import { Label } from '../../components/ui/label';
import { Button } from '../../components/ui/button';
import { toast } from 'sonner';

export const SalesPersonPicker = ({ users, value, onChange }) => {
  const toggle = (id) => onChange(value.includes(id) ? value.filter(v => v !== id) : [...value, id]);
  return (
    <div className="space-y-2" data-testid="customer-sales-picker">
      <Label className="text-xs uppercase tracking-wide font-semibold text-zinc-500">Sales persons</Label>
      <p className="text-[11px] text-zinc-500">Only these sales persons see this customer's enquiries, reports and POs.</p>
      {!users.length ? <p className="text-xs text-zinc-400">No users with the Sales role yet.</p> : (
        <div className="flex flex-wrap gap-1">
          {users.map(u => (
            <button key={u._id} type="button" onClick={() => toggle(u._id)} data-testid={`customer-sales-user-${u._id}`}
              className={`text-xs px-2 py-1 border rounded-sm transition-colors ${value.includes(u._id) ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'}`}>{u.name}</button>
          ))}
        </div>
      )}
    </div>
  );
};

export const SalesAssignBar = ({ users, filter, setFilter, shown, onDone }) => {
  const [who, setWho] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (remove) => {
    const name = users.find(u => u._id === who)?.name;
    if (!window.confirm(`${remove ? 'Remove' : 'Assign'} ${name} ${remove ? 'from' : 'to'} all ${shown.length} customers shown?`)) return;
    setBusy(true);
    try { const { data } = await api.post('/customers/assign-sales', { customer_ids: shown.map(c => c.id), user_id: who, remove }); toast.success(`${data.updated} customer(s) updated`); onDone(); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };
  const sel = 'h-9 border border-zinc-200 rounded-md text-sm px-2 bg-white';
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="customer-sales-bar">
      <select value={filter} onChange={e => setFilter(e.target.value)} className={sel} data-testid="customer-sales-filter">
        <option value="">All sales persons</option>
        <option value="none">No sales person</option>
        {users.map(u => <option key={u._id} value={u._id}>{u.name}</option>)}
      </select>
      <span className="text-xs text-zinc-400">|</span>
      <select value={who} onChange={e => setWho(e.target.value)} className={sel} data-testid="customer-sales-assign-user">
        <option value="">Pick sales person…</option>
        {users.map(u => <option key={u._id} value={u._id}>{u.name}</option>)}
      </select>
      <Button size="sm" variant="outline" className="rounded-sm" disabled={!who || !shown.length || busy} onClick={() => run(false)} data-testid="customer-sales-assign-btn">Assign to shown ({shown.length})</Button>
      <Button size="sm" variant="ghost" className="rounded-sm text-rose-600" disabled={!who || !shown.length || busy} onClick={() => run(true)} data-testid="customer-sales-remove-btn">Remove</Button>
    </div>
  );
};
