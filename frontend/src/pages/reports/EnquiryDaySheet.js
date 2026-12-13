import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import api from '../../lib/api';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
import { fmtDay } from '../planner/plannerUtils';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { StageCard } from './DaySheetStageCard';

const shift = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
export default function EnquiryDaySheet({ departments, stages = [] }) {
  const [day, setDay] = useState(new Date().toLocaleDateString('en-CA'));
  const [dept, setDept] = useState('');
  const [data, setData] = useState(null);
  const [picked, setPicked] = useState(() => { try { return JSON.parse(localStorage.getItem('eds-stages') || '[]'); } catch { return []; } });
  useEffect(() => { localStorage.setItem('eds-stages', JSON.stringify(picked)); }, [picked]);
  const toggle = (id) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const [tick, setTick] = useState(0);
  useEffect(() => {
    api.get('/reports/stage-eta/day-sheet', { params: { day, departments: dept || undefined } }).then(r => setData(r.data)).catch(() => setData({ stages: [] }));
  }, [day, dept, tick]);
  const { user } = useAuth();
  const isToday = day === new Date().toLocaleDateString('en-CA');
  const [mine, setMine] = useState(null);
  const [vals, setVals] = useState({});
  const [busy, setBusy] = useState(false);
  const loadMine = useCallback(() => api.get('/reports/stage-eta/day-commits').then(r => {
    setMine(r.data); setVals(Object.fromEntries(r.data.items.map(c => [`${c.stage_id}|${c.customer_name}`, c.committed ?? ''])));
  }).catch(() => setMine({ items: [] })), []);
  useEffect(() => { if (isToday) loadMine(); }, [isToday, loadMine, tick]);
  const saved = Object.fromEntries((mine?.items || []).map(c => [`${c.stage_id}|${c.customer_name}`, c]));
  const isAdmin = user?.role === 'admin';
  const commit = isToday && mine ? { isAdmin, vals, canStage: (sid) => (data?.stages || []).find(g => g.stage_id === sid)?.assigned_ids?.includes(user?._id || user?.id), get: (sid, cust) => saved[`${sid}|${cust}`], set: (sid, cust, v) => setVals(x => ({ ...x, [`${sid}|${cust}`]: v })) } : null;
  const edits = Object.entries(vals).filter(([k, v]) => v !== '' && (isAdmin || !saved[k]?.locked) && Number(v) !== saved[k]?.committed);
  const errText = (e) => { const d = e.response?.data?.detail; return Array.isArray(d) ? d.map(x => x.msg).join(', ') : (typeof d === 'string' ? d : 'Failed'); };
  const save = async () => {
    const bad = edits.find(([, v]) => !Number.isInteger(Number(v)) || Number(v) < 0 || Number(v) > 500);
    if (bad) { toast.error(`${bad[0].split('|')[1]}: enter a whole number from 0 to 500`); return; }
    const total = edits.reduce((n, [, v]) => n + Number(v), 0);
    if (!window.confirm(`Commit to complete ${total} enquiries today? Once saved only admin can change it.`)) return;
    setBusy(true);
    try {
      await api.post('/reports/stage-eta/day-commits', { items: edits.map(([k, v]) => { const [stage_id, ...c] = k.split('|'); return { stage_id, customer_name: c.join('|'), committed: Number(v) }; }) });
      toast.success("Today's commitment saved"); loadMine();
    } catch (e) { toast.error(errText(e)); }
    finally { setBusy(false); }
  };
  const mineTot = (k) => (mine?.items || []).reduce((n, c) => n + (c[k] || 0), 0);
  const shown = (data?.stages || []).filter(g => !picked.length || picked.includes(g.stage_id));
  const tot = (k) => shown.reduce((n, g) => n + g[k].length, 0);

  return (
    <div className="space-y-4" data-testid="enquiry-day-sheet">
      <div className="flex flex-wrap items-end gap-2 print:hidden">
        <Button size="sm" variant="outline" className="h-9 rounded-sm" onClick={() => setDay(d => shift(d, -1))} data-testid="eds-prev"><ChevronLeft className="w-4 h-4" /></Button>
        <Input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} className="h-9 w-40" data-testid="eds-date" />
        <Button size="sm" variant="outline" className="h-9 rounded-sm" onClick={() => setDay(d => shift(d, 1))} data-testid="eds-next"><ChevronRight className="w-4 h-4" /></Button>
        <select value={dept} onChange={e => setDept(e.target.value)} className="h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white" data-testid="eds-dept">
          <option value="">All departments</option>
          {departments.map(d => <option key={d.id || d.name} value={d.name}>{d.name}</option>)}
        </select>
        <Button size="sm" variant="outline" className="h-9 rounded-sm" onClick={() => window.print()} data-testid="eds-print"><Printer className="w-4 h-4 mr-1" /> Print</Button>
        {data && <span className="text-xs text-zinc-500 ml-auto" data-testid="eds-summary">{fmtDay(data.date)} · {tot('carried')} carried forward · {tot('due')} due · {tot('done')} done</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1 print:hidden" data-testid="eds-stage-filter">
        <span className="text-[10px] uppercase tracking-wide text-zinc-500 mr-1">Stages</span>
        <button type="button" onClick={() => setPicked([])} data-testid="eds-stage-all"
          className={`text-xs px-2 py-1 border rounded-sm transition-colors ${!picked.length ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'}`}>All</button>
        {[...stages].sort((a, b) => (a.order || 0) - (b.order || 0)).map(st => {
          const n = (data?.stages || []).find(g => g.stage_id === st.id);
          const count = n ? n.carried.length + n.due.length : 0;
          return (
            <button key={st.id} type="button" onClick={() => toggle(st.id)} data-testid={`eds-stage-chip-${st.id}`}
              className={`text-xs px-2 py-1 border rounded-sm transition-colors ${picked.includes(st.id) ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'}`}>
              {st.name}{count ? <span className={`ml-1 px-1 rounded-sm text-[10px] font-semibold ${picked.includes(st.id) ? 'bg-white text-zinc-900' : 'bg-rose-100 text-rose-700'}`}>{count}</span> : ''}
            </button>
          );
        })}
      </div>
      {commit && (
        <div className="flex flex-wrap items-center gap-3 border border-zinc-200 bg-white rounded-sm px-3 py-2 sticky top-0 z-10 print:hidden" data-testid="eds-commit-bar">
          <span className="text-sm font-semibold text-zinc-900">My commitment today</span>
          <span className="text-xs text-zinc-600 tabular-nums" data-testid="eds-commit-summary">Target {mineTot('target')} · Done {mineTot('done_today')}{mineTot('carried_in') ? ` · ${mineTot('carried_in')} carried from earlier` : ''}</span>
          <span className="text-xs text-zinc-500">Enter how many enquiries you will complete today next to each customer.</span>
          <Button size="sm" className="h-8 rounded-sm ml-auto" disabled={!edits.length || busy} onClick={save} data-testid="eds-commit-btn">{busy ? 'Saving…' : `Commit for today${edits.length ? ` (${edits.length})` : ''}`}</Button>
        </div>
      )}
      <p className="text-xs text-zinc-500 print:hidden">Each open enquiry appears at its current stage. Stages not done by their date stay on the sheet every day until done.</p>
      {!data ? <p className="text-sm text-zinc-400">Loading…</p> : !shown.length ? <p className="text-sm text-zinc-400" data-testid="eds-empty">Nothing due or pending for this day.</p> : (
        <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">{shown.map(g => <StageCard key={g.stage_id} g={g} commit={commit} />)}</div>
      )}
    </div>
  );
}
