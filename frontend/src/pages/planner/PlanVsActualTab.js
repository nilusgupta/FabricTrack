import React, { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { addDays, fmtDay, isoWeekday, todayISO } from './plannerUtils';

const monday = (iso) => addDays(iso, -isoWeekday(iso));

const tone = (pct) => {
  if (pct === null) return 'text-zinc-300';
  if (pct >= 95) return 'bg-emerald-100 text-emerald-900';
  if (pct >= 75) return 'bg-amber-100 text-amber-900';
  return 'bg-rose-100 text-rose-900';
};

const Cell = ({ c, testId }) => (
  <div className={`rounded-sm px-2 py-1 text-center tabular-nums ${tone(c.pct)}`} data-testid={testId}
    title={`Planned ${c.planned} m · actual ${c.actual} m · variance ${c.actual - c.planned >= 0 ? '+' : ''}${Math.round((c.actual - c.planned) * 100) / 100} m`}>
    {c.pct === null ? (c.actual ? <span className="text-sky-700 text-[11px]">+{c.actual} m</span> : '—') : (
      <><div className="font-semibold">{c.pct}%</div><div className="text-[10px] opacity-70">{c.actual}/{c.planned}</div></>
    )}
  </div>
);

export default function PlanVsActualTab({ refreshKey }) {
  const [start, setStart] = useState(monday(addDays(todayISO(), -28)));
  const [weeks, setWeeks] = useState(8);
  const [focus, setFocus] = useState('');
  const [data, setData] = useState(null);
  const reqId = useRef(0);

  const load = useCallback(async () => {
    const id = ++reqId.current;
    const r = await api.get('/ppt/plan-vs-actual', { params: { start, weeks } });
    if (id === reqId.current) setData(r.data);
  }, [start, weeks]);
  useEffect(() => { load(); }, [load, refreshKey]);

  if (!data) return <div className="py-16 text-center text-sm text-zinc-400">Loading…</div>;
  const series = focus ? data.machines.find(m => m.id === focus)?.weeks || data.totals : data.totals;
  const chart = data.weeks.map((w, i) => ({ week: fmtDay(w), Planned: series[i].planned, Actual: series[i].actual, 'Achieved %': series[i].pct }));
  const tp = data.totals.reduce((s, t) => s + t.planned, 0);
  const ta = data.totals.reduce((s, t) => s + t.actual, 0);

  return (
    <div className="space-y-4" data-testid="plan-vs-actual-tab">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="rounded-sm" onClick={() => setStart(addDays(start, -7 * weeks))} data-testid="pva-prev">← Earlier</Button>
        <Input type="date" value={start} onChange={e => e.target.value && setStart(monday(e.target.value))} className="w-40 h-9" data-testid="pva-start" />
        <Button variant="outline" size="sm" className="rounded-sm" onClick={() => setStart(addDays(start, 7 * weeks))} data-testid="pva-next">Later →</Button>
        <select value={weeks} onChange={e => setWeeks(Number(e.target.value))} className="h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white" data-testid="pva-weeks">
          {[4, 8, 12].map(n => <option key={n} value={n}>{n} weeks</option>)}
        </select>
        <div className="ml-auto flex gap-4 text-sm" data-testid="pva-summary">
          <span className="text-zinc-500">Planned <b className="text-zinc-900 tabular-nums">{Math.round(tp)} m</b></span>
          <span className="text-zinc-500">Actual <b className="text-zinc-900 tabular-nums">{Math.round(ta)} m</b></span>
          <span className="text-zinc-500">Achieved <b className="text-zinc-900 tabular-nums">{tp ? Math.round(ta / tp * 100) : 0}%</b></span>
        </div>
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white overflow-x-auto">
        <table className="text-xs border-collapse min-w-max w-full">
          <thead>
            <tr className="bg-zinc-100 text-zinc-600">
              <th className="text-left font-semibold px-3 py-2 sticky left-0 bg-zinc-100">Machine</th>
              {data.weeks.map(w => <th key={w} className="px-2 py-2 font-semibold whitespace-nowrap">wk {fmtDay(w)}</th>)}
              <th className="px-3 py-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {data.machines.map(m => (
              <tr key={m.id} onClick={() => setFocus(focus === m.id ? '' : m.id)} data-testid={`pva-row-${m.id}`}
                className={`border-t border-zinc-100 cursor-pointer transition-colors ${focus === m.id ? 'bg-amber-50' : 'hover:bg-zinc-50'}`}>
                <td className={`px-3 py-2 sticky left-0 ${focus === m.id ? 'bg-amber-50' : 'bg-white'}`}><div className="font-semibold text-zinc-800">{m.name}</div><div className="text-[10px] text-zinc-500">{m.process}</div></td>
                {m.weeks.map((c, i) => <td key={i} className="p-1"><Cell c={c} testId={`pva-cell-${m.id}-${i}`} /></td>)}
                <td className="px-3 py-2 text-right tabular-nums"><b>{m.pct ?? '—'}{m.pct !== null ? '%' : ''}</b><div className="text-[10px] text-zinc-500">{m.actual}/{m.planned}</div></td>
              </tr>
            ))}
            <tr className="border-t-2 border-zinc-300 bg-zinc-50 font-semibold" data-testid="pva-totals">
              <td className="px-3 py-2 sticky left-0 bg-zinc-50">All machines</td>
              {data.totals.map((c, i) => <td key={i} className="p-1"><Cell c={c} testId={`pva-total-${i}`} /></td>)}
              <td className="px-3 py-2 text-right tabular-nums">{tp ? Math.round(ta / tp * 100) : 0}%</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white p-4" data-testid="pva-chart">
        <div className="text-sm font-semibold text-zinc-800 mb-2">
          {focus ? data.machines.find(m => m.id === focus)?.name : 'All machines'} — planned vs actual metres
          <span className="text-xs font-normal text-zinc-500 ml-2">{focus ? 'Click the row again to show all' : 'Click a machine row to focus'}</span>
        </div>
        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={chart} margin={{ left: 8, right: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
            <XAxis dataKey="week" tick={{ fontSize: 11 }} />
            <YAxis yAxisId="m" tick={{ fontSize: 11 }} />
            <YAxis yAxisId="p" orientation="right" tick={{ fontSize: 11 }} unit="%" domain={[0, 'auto']} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span className="text-zinc-700">{v}</span>} />
            <Bar yAxisId="m" dataKey="Planned" fill="#a1a1aa" radius={[2, 2, 0, 0]} />
            <Bar yAxisId="m" dataKey="Actual" fill="#18181b" radius={[2, 2, 0, 0]} />
            <Line yAxisId="p" dataKey="Achieved %" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
