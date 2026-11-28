import React, { useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import { CalendarPlus, Ticket } from 'lucide-react';
import { TH, TD, Box, Empty, n0, dday, tomorrowISO } from './ui';
import { toast } from 'sonner';

const ADVICE = { 'Print first – delivery due': 'text-rose-600', 'Small run – hold for more meters': 'text-amber-600', 'OK to plan': 'text-emerald-700' };

export const AddRunDialog = ({ group, groups, onClose, onSaved, defaultDate }) => {
  const [key, setKey] = useState('');
  const [day, setDay] = useState(tomorrowISO());
  const [m, setM] = useState('');
  useEffect(() => {
    if (!group) return;
    setKey(group.group_key || ''); setDay(defaultDate || tomorrowISO());
    setM(group.unplanned_meters ? String(Math.round(group.unplanned_meters)) : '');
  }, [group, defaultDate]);
  const pick = (k) => { setKey(k); const g = groups.find(x => x.group_key === k); if (g) setM(String(Math.round(g.unplanned_meters || g.ready_meters))); };
  const save = async () => {
    try { await api.post('/pp/runs', { date: day, group_key: key, planned_meters: Number(m) }); toast.success('Added to print plan'); onSaved(); onClose(); }
    catch (e) { toast.error(e.response?.data?.detail?.[0]?.msg || e.response?.data?.detail || 'Failed'); }
  };
  return (
    <Dialog open={!!group} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-lg rounded-sm" data-testid="add-run-dialog">
        <DialogHeader><DialogTitle>Add run to print plan</DialogTitle></DialogHeader>
        <select value={key} onChange={e => pick(e.target.value)} className="w-full h-9 border border-zinc-200 rounded-md text-sm px-2 bg-white" data-testid="add-run-group">
          <option value="">Pick a print group…</option>
          {groups.map(g => <option key={g.group_key} value={g.group_key}>{g.suggested_order}. {g.group_key} — {n0(g.unplanned_meters)} m unplanned</option>)}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <Input type="date" value={day} onChange={e => setDay(e.target.value)} data-testid="add-run-date" />
          <Input type="number" min="1" placeholder="Planned metres" value={m} onChange={e => setM(e.target.value)} data-testid="add-run-meters" />
        </div>
        <Button className="rounded-sm" disabled={!key || !(Number(m) > 0)} onClick={save} data-testid="add-run-save">Add run</Button>
      </DialogContent>
    </Dialog>
  );
};

export default function GroupsTab({ refreshKey, onChanged, openTicket }) {
  const [d, setD] = useState(null);
  const [adding, setAdding] = useState(null);
  const load = () => api.get('/pp/groups').then(r => setD(r.data));
  useEffect(() => { load(); }, [refreshKey]);
  if (!d) return <div className="py-16 text-center text-sm text-zinc-400">Loading…</div>;
  return (
    <div className="space-y-3" data-testid="groups-tab">
      <div className="flex flex-wrap gap-6 text-sm">
        <span className="text-zinc-500">Total ready <b className="text-zinc-900 tabular-nums" data-testid="groups-total-ready">{n0(d.total_ready)} m</b></span>
        <span className="text-zinc-500">Days of printing ready <b className="text-zinc-900 tabular-nums" data-testid="groups-days-ready">{d.days_ready}</b></span>
        {!d.printer && <span className="text-rose-600 text-xs">Mark one machine as the printer (Machine planning → Machines) to get printer hours.</span>}
        <span className="text-xs text-zinc-500 ml-auto">Ready designs grouped by party · quality · width · PT method. Take groups in suggested order.</span>
      </div>
      <Box>
        <table className="w-full text-xs">
          <thead className="bg-zinc-50"><tr>{['#', 'Print group', 'Designs', 'Lots', 'Ready m', 'Planned m', 'Earliest delivery', 'Overdue', 'High', 'Printer hrs', 'Waiting m', 'Run advice', 'Team', ''].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {d.groups.map(g => (
              <tr key={g.group_key} className="border-t border-zinc-100" data-testid={`group-row-${g.suggested_order}`}>
                <td className={`${TD} font-bold`}>{g.suggested_order}</td><td className={`${TD} font-semibold`}>{g.group_key}</td>
                <td className={TD}>{g.designs_ready}</td><td className={`${TD} text-zinc-500`}>{g.lots.join(', ')}</td>
                <td className={`${TD} tabular-nums font-semibold`}>{n0(g.ready_meters)}</td><td className={`${TD} tabular-nums text-zinc-500`}>{n0(g.planned_meters)}</td>
                <td className={TD}>{dday(g.earliest_delivery)}</td><td className={`${TD} ${g.overdue_designs ? 'text-rose-600 font-bold' : ''}`}>{g.overdue_designs}</td>
                <td className={TD}>{g.high_designs}</td><td className={`${TD} tabular-nums`}>{g.printer_hours ?? '—'}</td><td className={`${TD} tabular-nums text-zinc-500`}>{n0(g.waiting_meters)}</td>
                <td className={`${TD} font-semibold ${ADVICE[g.advice] || ''}`}>{g.advice}</td><td className={TD}>{g.team || '—'}</td>
                <td className={`${TD} flex gap-1`}>
                  <Button size="sm" variant="outline" className="h-7 rounded-sm" onClick={() => setAdding(g)} data-testid={`group-plan-${g.suggested_order}`}><CalendarPlus className="w-3.5 h-3.5 mr-1" /> Plan</Button>
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => openTicket(g.group_key)} data-testid={`group-ticket-${g.suggested_order}`}><Ticket className="w-3.5 h-3.5" /></Button>
                </td>
              </tr>
            ))}
            {!d.groups.length && <Empty cols={14} text="No ready designs. A lot is ready once PT, files and sample approval are all done." />}
          </tbody>
        </table>
      </Box>
      <AddRunDialog group={adding} groups={d.groups} onClose={() => setAdding(null)} onSaved={() => { load(); onChanged(); }} />
    </div>
  );
}
