import React, { useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Button } from '../../../components/ui/button';
import { Printer } from 'lucide-react';
import { TH, TD, Box, Empty, n0, dday, printHtml, esc } from './ui';
import { toast } from 'sonner';

export default function JobTicketTab({ groupKey, setGroupKey, refreshKey, onChanged }) {
  const [groups, setGroups] = useState([]);
  const [t, setT] = useState(null);
  useEffect(() => { api.get('/pp/groups').then(r => setGroups(r.data.groups)); }, [refreshKey]);
  const load = () => (groupKey ? api.get('/pp/ticket', { params: { key: groupKey } }).then(r => setT(r.data)) : setT(null));
  useEffect(() => { load(); }, [groupKey, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const printed = async (d, v) => {
    const add = Number(v || 0);
    if (!add) return;
    await api.put(`/pp/designs/${d.id}`, { printed_meters: (d.printed_meters || 0) + add });
    toast.success(`${d.design_no}: +${add} m printed`); load(); onChanged();
  };
  const print = () => printHtml('Job ticket', `<h1>Job Ticket — ${esc(t.group_key)}</h1><p>${t.designs.length} designs · ${n0(t.total_meters)} m · est. ${t.est_hours ?? '—'} hrs</p>
    <table><tr><th>Seq</th><th>Lot</th><th>Party</th><th>Design</th><th>Colourway</th><th>Meters to print</th><th>Delivery</th><th>Priority</th><th>Printed ✓ / m</th></tr>
    ${t.designs.map((d, i) => `<tr><td>${i + 1}</td><td>${esc(d.lot_no)}</td><td>${esc(d.party)}</td><td><b>${esc(d.design_no)}</b></td><td>${esc(d.colourway)}</td><td>${n0(d.balance)}</td><td>${dday(d.delivery_date)}</td><td>${d.priority}</td><td></td></tr>`).join('')}</table>`);

  return (
    <div className="space-y-3" data-testid="job-ticket-tab">
      <div className="flex flex-wrap items-center gap-2">
        <select value={groupKey} onChange={e => setGroupKey(e.target.value)} className="h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white min-w-[320px]" data-testid="ticket-group-select">
          <option value="">Select print group…</option>
          {groupKey && !groups.some(g => g.group_key === groupKey) && <option value={groupKey}>{groupKey}</option>}
          {groups.map(g => <option key={g.group_key} value={g.group_key}>{g.suggested_order}. {g.group_key}</option>)}
        </select>
        {t && <span className="text-sm text-zinc-600" data-testid="ticket-summary">{t.designs.length} designs · <b>{n0(t.total_meters)} m</b> · est. {t.est_hours ?? '—'} hrs</span>}
        {t && <Button variant="outline" size="sm" className="rounded-sm ml-auto" onClick={print} data-testid="ticket-print"><Printer className="w-4 h-4 mr-1" /> Print ticket</Button>}
      </div>
      <p className="text-[11px] text-zinc-500">Order: overdue and earliest delivery first, High priority before Normal. Enter metres printed to update the design register.</p>
      <Box>
        <table className="w-full text-xs">
          <thead className="bg-zinc-50"><tr>{['Seq', 'Lot', 'Party', 'Design', 'Colourway', 'To print m', 'Delivery', 'Priority', 'Add printed m'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {(t?.designs || []).map((d, i) => (
              <tr key={d.id} className="border-t border-zinc-100" data-testid={`ticket-row-${d.id}`}>
                <td className={`${TD} font-bold`}>{i + 1}</td><td className={`${TD} font-mono`}>{d.lot_no}</td><td className={TD}>{d.party}</td>
                <td className={`${TD} font-semibold`}>{d.design_no}</td><td className={TD}>{d.colourway || '—'}</td><td className={`${TD} tabular-nums`}>{n0(d.balance)}</td>
                <td className={TD}>{dday(d.delivery_date)}</td><td className={`${TD} ${d.priority === 'High' ? 'text-rose-600 font-bold' : ''}`}>{d.priority}</td>
                <td className={TD}><input type="number" min="0" placeholder="m" onKeyDown={e => e.key === 'Enter' && e.target.blur()} onBlur={e => { printed(d, e.target.value); e.target.value = ''; }} className="w-20 h-7 border border-zinc-200 rounded-sm px-1.5" data-testid={`ticket-printed-${d.id}`} /></td>
              </tr>
            ))}
            {(!t || !t.designs.length) && <Empty cols={9} text={groupKey ? 'Nothing left to print in this group.' : 'Pick a print group.'} />}
          </tbody>
        </table>
      </Box>
    </div>
  );
}
