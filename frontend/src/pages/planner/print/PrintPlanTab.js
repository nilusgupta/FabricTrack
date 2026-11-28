import React, { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../../lib/api';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Plus, Printer, Shuffle, Ticket, Trash2 } from 'lucide-react';
import { TH, TD, Box, Empty, n0, dday, hhmm, tomorrowISO, printHtml, esc } from './ui';
import { AddRunDialog } from './GroupsTab';
import { addDays } from '../plannerUtils';
import { toast } from 'sonner';

const GAP_REASONS = ['', 'No ready work', 'Machine breakdown', 'Power cut', 'Head cleaning', 'Fabric problem', 'File problem', 'Manpower', 'Other'];

export default function PrintPlanTab({ refreshKey, onChanged, openTicket }) {
  const [day, setDay] = useState(tomorrowISO());
  const [d, setD] = useState(null);
  const [groups, setGroups] = useState([]);
  const [adding, setAdding] = useState(null);
  const req = useRef(0);
  const load = useCallback(async () => {
    const id = ++req.current;
    const [r, g] = await Promise.all([api.get('/pp/runs', { params: { day } }), api.get('/pp/groups')]);
    if (id === req.current) { setD(r.data); setGroups(g.data.groups); }
  }, [day]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const upd = async (r, data) => { try { await api.put(`/pp/runs/${r.id}`, data); load(); onChanged(); } catch (e) { const dt = e.response?.data?.detail; toast.error((Array.isArray(dt) ? dt[0]?.msg : dt) || 'Failed'); } };
  const move = async (i, dir) => {
    const ids = d.runs.map(r => r.id); [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    await api.post('/pp/runs/reorder', { date: day, ids }); load();
  };
  const autoSeq = async () => { await api.post('/pp/runs/auto-sequence', null, { params: { day } }); toast.success('Same quality & width runs put together'); load(); };
  const del = async (r) => { await api.delete(`/pp/runs/${r.id}`); load(); onChanged(); };
  const print = () => printHtml(`Print plan ${day}`, `<h1>Daily Print Plan — ${dday(day)} ${day.slice(0, 4)}</h1><p>Planned ${n0(d.planned_total)} m of ${n0(d.fresh_per_day)} m fresh capacity</p>
    <table><tr><th>Seq</th><th>Party</th><th>Quality</th><th>Width</th><th>PT</th><th>Planned m</th><th>Start</th><th>End</th><th>Changeover</th><th>Actual m</th><th>Reason for gap</th><th>Team</th></tr>
    ${d.runs.map(r => `<tr><td>${r.seq}</td><td>${esc(r.party)}</td><td>${esc(r.quality)}</td><td>${esc(r.width)}</td><td>${esc(r.pt_method)}</td><td>${n0(r.planned_meters)}</td><td>${hhmm(r.planned_start)}</td><td>${hhmm(r.planned_end)}</td><td>${r.changeover_min} min</td><td>${r.actual_meters ?? ''}</td><td>${esc(r.gap_reason)}</td><td>${esc(r.team)}</td></tr>`).join('')}</table>`);

  if (!d) return <div className="py-16 text-center text-sm text-zinc-400">Loading…</div>;
  const fill = d.fresh_per_day ? d.planned_total / d.fresh_per_day : 0;
  return (
    <div className="space-y-3" data-testid="print-plan-tab">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" className="h-9 w-9 rounded-sm" onClick={() => setDay(addDays(day, -1))} data-testid="plan-prev"><ChevronLeft className="w-4 h-4" /></Button>
        <Input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} className="w-40 h-9" data-testid="plan-date" />
        <Button variant="outline" size="icon" className="h-9 w-9 rounded-sm" onClick={() => setDay(addDays(day, 1))} data-testid="plan-next"><ChevronRight className="w-4 h-4" /></Button>
        <div className="w-52 ml-2" data-testid="plan-fill">
          <div className="h-1.5 bg-zinc-100 rounded-full overflow-hidden"><div className={`h-full ${fill > 1 ? 'bg-rose-500' : fill >= 0.85 ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(fill, 1) * 100}%` }} /></div>
          <div className="text-[11px] text-zinc-500 tabular-nums mt-0.5">{n0(d.planned_total)} / {n0(d.fresh_per_day)} m planned · actual {n0(d.actual_total)}</div>
        </div>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" className="rounded-sm" onClick={autoSeq} disabled={d.runs.length < 2} data-testid="plan-auto-seq"><Shuffle className="w-4 h-4 mr-1" /> Group same fabric</Button>
          <Button variant="outline" size="sm" className="rounded-sm" onClick={print} data-testid="plan-print"><Printer className="w-4 h-4 mr-1" /> Print</Button>
          <Button size="sm" className="rounded-sm" onClick={() => setAdding({})} data-testid="plan-add-run"><Plus className="w-4 h-4 mr-1" /> Add run</Button>
        </div>
      </div>
      <Box>
        <table className="w-full text-xs">
          <thead className="bg-zinc-50"><tr>{['Seq', 'Party', 'Quality', 'Width', 'PT', 'Planned m', 'Run hrs', 'Changeover', 'Start', 'End', 'Actual m', 'Gap', 'Reason for gap', 'Remarks', 'Team', 'Day check', ''].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {d.runs.map((r, i) => (
              <tr key={r.id} className="border-t border-zinc-100" data-testid={`run-row-${r.id}`}>
                <td className={TD}><div className="flex items-center gap-1 font-bold">{r.seq}
                  <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="text-zinc-400 disabled:opacity-20" data-testid={`run-up-${r.id}`}><ArrowUp className="w-3 h-3" /></button>
                  <button type="button" disabled={i === d.runs.length - 1} onClick={() => move(i, 1)} className="text-zinc-400 disabled:opacity-20" data-testid={`run-down-${r.id}`}><ArrowDown className="w-3 h-3" /></button></div></td>
                <td className={`${TD} font-semibold max-w-[150px] truncate`}>{r.party}</td><td className={TD}>{r.quality}</td><td className={TD}>{r.width}</td><td className={TD}>{r.pt_method}</td>
                <td className={TD}><input key={`p${r.id}${r.planned_meters}`} type="number" min="1" defaultValue={r.planned_meters} onBlur={e => Number(e.target.value) > 0 && Number(e.target.value) !== r.planned_meters && upd(r, { planned_meters: Number(e.target.value) })} className="w-20 h-7 border border-zinc-200 rounded-sm px-1.5 tabular-nums" data-testid={`run-planned-${r.id}`} /></td>
                <td className={`${TD} tabular-nums`}>{r.run_hours}</td><td className={`${TD} tabular-nums ${r.changeover_min ? 'text-amber-700' : 'text-zinc-400'}`}>{r.changeover_min} min</td>
                <td className={`${TD} tabular-nums`}>{hhmm(r.planned_start)}</td><td className={`${TD} tabular-nums`}>{hhmm(r.planned_end)}</td>
                <td className={TD}><input key={`a${r.id}${r.actual_meters}`} type="number" min="0" defaultValue={r.actual_meters ?? ''} placeholder="—" onBlur={e => { const v = e.target.value; if (v === '' && r.actual_meters !== null) upd(r, { clear_actual: true }); else if (v !== '' && Number(v) !== r.actual_meters) upd(r, { actual_meters: Number(v) }); }} className="w-20 h-7 border border-zinc-200 rounded-sm px-1.5 tabular-nums" data-testid={`run-actual-${r.id}`} /></td>
                <td className={`${TD} tabular-nums font-semibold ${r.gap < 0 ? 'text-rose-600' : 'text-emerald-700'}`} data-testid={`run-gap-${r.id}`}>{r.gap === null ? '' : n0(r.gap)}</td>
                <td className={TD}><select value={r.gap_reason || ''} onChange={e => upd(r, { gap_reason: e.target.value })} className="h-7 border border-zinc-200 rounded-sm text-xs px-1 bg-white" data-testid={`run-reason-${r.id}`}>{GAP_REASONS.map(g => <option key={g} value={g}>{g || '—'}</option>)}</select></td>
                <td className={TD}><input key={`r${r.id}${r.remarks}`} defaultValue={r.remarks} onBlur={e => e.target.value !== r.remarks && upd(r, { remarks: e.target.value })} className="w-28 h-7 border border-zinc-200 rounded-sm px-1.5" data-testid={`run-remarks-${r.id}`} /></td>
                <td className={TD}>{r.team || '—'}</td><td className={`${TD} text-rose-600 font-semibold`}>{r.day_check}</td>
                <td className={`${TD} flex gap-1`}>
                  <button type="button" onClick={() => openTicket(r.group_key)} className="text-zinc-400 hover:text-zinc-900" data-testid={`run-ticket-${r.id}`}><Ticket className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => del(r)} className="text-zinc-400 hover:text-rose-600" data-testid={`run-delete-${r.id}`}><Trash2 className="w-3.5 h-3.5" /></button>
                </td>
              </tr>
            ))}
            {!d.runs.length && <Empty cols={17} text="Nothing planned for this day. Add runs from Print groups (earliest delivery first)." />}
          </tbody>
        </table>
      </Box>
      <p className="text-[11px] text-zinc-500">Tip: put different parties' runs of the same quality and width one after another — fabric change costs more time than a party change.</p>
      <AddRunDialog group={adding} groups={groups} defaultDate={day} onClose={() => setAdding(null)} onSaved={() => { load(); onChanged(); }} />
    </div>
  );
}
