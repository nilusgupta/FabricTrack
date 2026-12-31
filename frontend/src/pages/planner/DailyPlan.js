import EnquiryThumbnail from '../enquiries/EnquiryThumbnail';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Switch } from '../../components/ui/switch';
import { ChevronLeft, ChevronRight, Download, Printer, Search } from 'lucide-react';
import { StatusPill } from './StatusPill';
import { OpDialog } from './OpDialog';
import { addDays, fmtDay, loadTone, todayISO } from './plannerUtils';
import { printDailyPlan } from './printPlan';
import { toast } from 'sonner';

const MachineBlock = ({ m, onOpen }) => {
  const pct = Math.round((m.load / m.daily_capacity) * 100);
  return (
    <div className="border border-zinc-200 rounded-sm bg-white" data-testid={`daily-machine-${m.id}`}>
      <div className="flex items-center gap-3 px-3 py-2 border-b border-zinc-100">
        <div className="min-w-0">
          <div className="font-semibold text-sm text-zinc-900">{m.name}</div>
          <div className="text-[11px] text-zinc-500">{m.process || '—'}</div>
        </div>
        <div className="ml-auto w-40">
          <div className="h-1.5 bg-zinc-100 rounded-full overflow-hidden"><div className={`h-full ${loadTone(pct)}`} style={{ width: `${Math.min(pct, 100)}%` }} /></div>
          <div className={`text-[10px] tabular-nums text-right mt-0.5 ${pct > 100 ? 'text-rose-600 font-semibold' : 'text-zinc-500'}`}>{m.load} / {m.daily_capacity} m · {pct}%</div>
        </div>
      </div>
      {m.items.length === 0 ? <div className="px-3 py-3 text-xs text-zinc-400">No jobs planned</div> : (
        <div className="divide-y divide-zinc-100">
          {m.items.map(it => (
            <button key={it.op_id} type="button" onClick={() => onOpen(it)} data-testid={`daily-item-${it.op_id}`}
              className={`w-full text-left px-3 py-2 ${it.status === 'done' ? 'opacity-60 bg-emerald-50/40' : ''} grid grid-cols-[1fr_auto] sm:grid-cols-[90px_1fr_110px_80px_90px] gap-x-3 gap-y-0.5 items-center text-xs hover:bg-amber-50/50 transition-colors`}>
              <span className="font-mono text-zinc-500">{it.job_no}</span>
              <span className="min-w-0 flex items-center gap-2">{it.image_path && <span className="shrink-0" data-testid={`daily-item-thumb-${it.op_id}`}><EnquiryThumbnail imagePath={it.image_path} /></span>}<span className="truncate"><b className="text-zinc-800">{it.design_no}</b>{it.lot_no && <span className="ml-1 px-1 border border-zinc-300 rounded-sm text-[10px] font-semibold text-zinc-700" data-testid={`daily-item-lot-${it.op_id}`}>Lot {it.lot_no}</span>}{it.team && <span className="ml-1 px-1 rounded-sm bg-zinc-900 text-white text-[10px] font-semibold" data-testid={`daily-item-team-${it.op_id}`}>{it.team}</span>}{it.pushed_from && <span className={`ml-1 px-1 rounded-sm text-[10px] font-semibold ${it.pushed_count >= 3 ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-800 border border-amber-300'}`} title={`Not done on ${fmtDay(it.pushed_from)} – moved forward${it.pushed_count > 1 ? `, pushed ${it.pushed_count} times` : ''}`} data-testid={`daily-item-pushed-${it.op_id}`}>Pushed from {fmtDay(it.pushed_from)}{it.pushed_count > 1 ? ` ×${it.pushed_count}` : ''}</span>} <span className="text-zinc-500">· {it.customer_name || '—'} · {it.fabric_type || '—'}{it.colourways ? ` · ${it.colourways} cw` : ''}</span></span></span>
              <span className="tabular-nums text-zinc-700">{it.metres} m today{it.actual_metres ? <span className="block text-[10px] text-zinc-400">stage actual {it.actual_metres} m</span> : ''}</span>
              <span className="text-zinc-500">Stage {it.seq + 1}/{it.total_ops}</span>
              <StatusPill status={it.status} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default function DailyPlan({ machines, refreshKey, onChanged, team }) {
  const [day, setDay] = useState(todayISO());
  const [data, setData] = useState([]);
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState('');
  const [showDone, setShowDone] = useState(false);
  const needle = q.trim().toLowerCase().replace(/^#/, '');
  const match = (it) => [it.job_no, it.design_no, it.lot_no, it.customer_name, it.team, it.pushed_from ? 'pushed' : '', it.fabric_type, it.enquiry_number].some(v => String(v ?? '').toLowerCase().includes(needle));
  const shown = needle ? data.map(m => ({ ...m, items: m.items.filter(match) })).filter(m => m.items.length) : data;

  const reqId = useRef(0);
  const load = useCallback(async () => {
    const id = ++reqId.current;
    const res = await api.get('/ppt/daily', { params: { day, team: team || undefined, show_done: showDone || undefined } });
    if (id === reqId.current) setData(res.data);
  }, [day, team, showDone]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const exportXlsx = async () => {
    try {
      const res = await api.get('/ppt/daily/export', { params: { day, team: team || undefined, show_done: showDone || undefined }, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url; a.download = `print-plan-${day}.xlsx`; a.click();
      URL.revokeObjectURL(url);
    } catch { toast.error('Export failed'); }
  };

  return (
    <div className="space-y-3" data-testid="daily-plan">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" className="rounded-sm h-9 w-9" onClick={() => setDay(addDays(day, -1))} data-testid="daily-prev"><ChevronLeft className="w-4 h-4" /></Button>
        <Input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} className="w-40 h-9" data-testid="daily-date" />
        <Button variant="outline" size="icon" className="rounded-sm h-9 w-9" onClick={() => setDay(addDays(day, 1))} data-testid="daily-next"><ChevronRight className="w-4 h-4" /></Button>
        <span className="text-sm font-semibold text-zinc-700 ml-1">{fmtDay(day)}</span>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-zinc-400" />
          <Input placeholder="Search job, enquiry #, design, lot, customer…" value={q} onChange={e => setQ(e.target.value)} className="pl-8 h-9 w-72" data-testid="daily-search" />
        </div>
        <label className="flex items-center gap-2 text-xs text-zinc-600 cursor-pointer select-none">
          <Switch checked={showDone} onCheckedChange={setShowDone} data-testid="daily-show-done" /> Show done
        </label>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" className="rounded-sm" onClick={() => printDailyPlan(day, shown)} data-testid="daily-print-btn"><Printer className="w-4 h-4 mr-1.5" /> Print</Button>
          <Button size="sm" className="rounded-sm" onClick={exportXlsx} data-testid="daily-export-btn"><Download className="w-4 h-4 mr-1.5" /> Excel</Button>
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">{shown.map(m => <MachineBlock key={m.id} m={m} onOpen={setOpen} />)}</div>
      {shown.length === 0 && <div className="py-16 text-center text-sm text-zinc-500 border border-dashed border-zinc-300 rounded-sm" data-testid="daily-empty">{needle ? 'No jobs match your search.' : 'No machines yet.'}</div>}
      <OpDialog item={open} machines={machines} onClose={() => setOpen(null)} onSaved={() => { load(); onChanged(); }} />
    </div>
  );
}
