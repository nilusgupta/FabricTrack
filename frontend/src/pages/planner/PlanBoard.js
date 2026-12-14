import React, { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { BoardCell } from './BoardCell';
import { OpDialog } from './OpDialog';
import { addDays, fmtDay, fmtDow, isoWeekday, todayISO } from './plannerUtils';
import { toast } from 'sonner';

export default function PlanBoard({ machines, refreshKey, onChanged, team }) {
  const [start, setStart] = useState(todayISO());
  const [days, setDays] = useState(14);
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);

  const reqId = useRef(0);
  const load = useCallback(async () => {
    const id = ++reqId.current;
    const res = await api.get('/ppt/board', { params: { start, days, team: team || undefined } });
    if (id === reqId.current) setData(res.data);
  }, [start, days, team]);

  useEffect(() => { load(); }, [load, refreshKey]);

  const handleDrop = async ({ job_id, op_id }, machineId, day) => {
    try {
      await api.put(`/ppt/jobs/${job_id}/ops/${op_id}/move`, { date: day, machine_id: machineId, cascade: true });
      toast.success(`Moved to ${fmtDay(day)} — later stages re-planned`);
      load(); onChanged();
    } catch (e) { toast.error(e.response?.data?.detail || 'Move failed'); }
  };

  const today = todayISO();
  return (
    <div className="space-y-3" data-testid="plan-board">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" className="rounded-sm h-9 w-9" onClick={() => setStart(addDays(start, -7))} data-testid="board-prev"><ChevronLeft className="w-4 h-4" /></Button>
        <Input type="date" value={start} onChange={e => e.target.value && setStart(e.target.value)} className="w-40 h-9" data-testid="board-start" />
        <Button variant="outline" size="icon" className="rounded-sm h-9 w-9" onClick={() => setStart(addDays(start, 7))} data-testid="board-next"><ChevronRight className="w-4 h-4" /></Button>
        <Button variant="ghost" size="sm" onClick={() => setStart(today)} data-testid="board-today">Today</Button>
        <select value={days} onChange={e => setDays(Number(e.target.value))} className="h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white" data-testid="board-days">
          {[7, 14, 21, 28].map(n => <option key={n} value={n}>{n} days</option>)}
        </select>
        <Button variant="ghost" size="icon" onClick={load} data-testid="board-refresh"><RefreshCw className="w-4 h-4" /></Button>
        <span className="text-xs text-zinc-500 ml-auto hidden md:block">Drag a job to another day or machine — later stages re-plan automatically.</span>
      </div>
      {!data ? <div className="py-16 text-center text-sm text-zinc-400">Loading board…</div> : data.machines.length === 0 ? (
        <div className="py-16 text-center text-sm text-zinc-500 border border-dashed border-zinc-300 rounded-sm" data-testid="board-empty">Add machines in the Machines tab to start planning.</div>
      ) : (
        <div className="border border-zinc-200 rounded-sm overflow-auto max-h-[72vh] bg-white">
          <table className="text-xs border-collapse min-w-max">
            <thead>
              <tr className="bg-zinc-100">
                <th className="sticky left-0 top-0 z-30 bg-zinc-100 border-b border-r border-zinc-200 px-3 py-2 text-left font-semibold text-zinc-600 min-w-[170px]">Machine</th>
                {data.days.map(d => (
                  <th key={d} className={`sticky top-0 z-20 border-b border-l border-zinc-200 px-2 py-1.5 text-left font-semibold whitespace-nowrap ${d === today ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600'}`}>
                    <span className="block text-[10px] font-normal opacity-70">{fmtDow(d)}</span>{fmtDay(d)}
                    {data.holidays?.[d] && !data.holidays[d].machine_ids.length && <span className="block text-[9px] font-semibold text-rose-500 truncate max-w-[110px]" data-testid={`board-holiday-${d}`}>{data.holidays[d].name}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.machines.map(m => (
                <tr key={m.id} data-testid={`board-row-${m.id}`}>
                  <td className="sticky left-0 z-10 bg-white border-r border-b border-zinc-200 px-3 py-2 align-top">
                    <div className="font-semibold text-zinc-800">{m.name}</div>
                    <div className="text-[10px] text-zinc-500">{m.process || '—'} · {m.daily_capacity} m/day</div>
                  </td>
                  {data.days.map(d => (
                    <BoardCell key={d} machine={m} day={d} cell={data.cells[`${m.id}|${d}`]} off={(m.off_days || []).includes(isoWeekday(d))} holiday={(h => (h && (!h.machine_ids.length || h.machine_ids.includes(m.id)) ? h : null))(data.holidays?.[d])} onOpen={setOpen} onDrop={handleDrop} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <OpDialog item={open} machines={machines} onClose={() => setOpen(null)} onSaved={() => { load(); onChanged(); }} />
    </div>
  );
}
