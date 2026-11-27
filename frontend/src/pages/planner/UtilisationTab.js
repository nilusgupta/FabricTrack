import React, { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { AlertTriangle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { addDays, fmtDay, isoWeekday, todayISO } from './plannerUtils';

const monday = (iso) => addDays(iso, -isoWeekday(iso));

const heat = (pct) => {
  if (pct > 100) return 'bg-rose-500 text-white';
  if (pct >= 85) return 'bg-amber-400 text-zinc-900';
  if (pct >= 50) return 'bg-emerald-400 text-zinc-900';
  if (pct > 0) return 'bg-emerald-100 text-emerald-900';
  return 'bg-zinc-50 text-zinc-400';
};

export default function UtilisationTab({ refreshKey }) {
  const [start, setStart] = useState(monday(todayISO()));
  const [weeks, setWeeks] = useState(8);
  const [data, setData] = useState(null);
  const [week, setWeek] = useState(0);

  const reqId = useRef(0);
  const load = useCallback(async () => {
    const id = ++reqId.current;
    const r = await api.get('/ppt/utilisation', { params: { start, weeks } });
    if (id === reqId.current) setData(r.data);
  }, [start, weeks]);
  useEffect(() => { load(); }, [load, refreshKey]);

  if (!data) return <div className="py-16 text-center text-sm text-zinc-400">Loading…</div>;
  const chart = data.machines.map(m => ({ name: m.name, Load: Math.min(m.weeks[week].load, m.weeks[week].capacity), Idle: m.weeks[week].idle, Overbooked: Math.max(m.weeks[week].load - m.weeks[week].capacity, 0) }));
  const bottleneck = data.machines.find(m => m.id === data.bottleneck_id);

  return (
    <div className="space-y-4" data-testid="utilisation-tab">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="rounded-sm" onClick={() => setStart(addDays(start, -7 * weeks))} data-testid="util-prev">← Earlier</Button>
        <Input type="date" value={start} onChange={e => e.target.value && setStart(monday(e.target.value))} className="w-40 h-9" data-testid="util-start" />
        <Button variant="outline" size="sm" className="rounded-sm" onClick={() => setStart(addDays(start, 7 * weeks))} data-testid="util-next">Later →</Button>
        <select value={weeks} onChange={e => { setWeeks(Number(e.target.value)); setWeek(0); }} className="h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white" data-testid="util-weeks">
          {[4, 8, 12].map(n => <option key={n} value={n}>{n} weeks</option>)}
        </select>
      </div>
      {bottleneck && (
        <div className="flex items-center gap-2 border border-amber-300 bg-amber-50 text-amber-900 rounded-sm px-3 py-2 text-sm" data-testid="util-bottleneck">
          <AlertTriangle className="w-4 h-4" /> Bottleneck: <b>{bottleneck.name}</b> averages {bottleneck.avg_pct}% load over this period.
        </div>
      )}
      <div className="border border-zinc-200 rounded-sm bg-white overflow-x-auto">
        <table className="text-xs border-collapse min-w-max w-full">
          <thead>
            <tr className="bg-zinc-100 text-zinc-600">
              <th className="text-left font-semibold px-3 py-2 sticky left-0 bg-zinc-100">Machine</th>
              {data.weeks.map((w, i) => (
                <th key={w} className="px-1 py-1">
                  <button type="button" onClick={() => setWeek(i)} data-testid={`util-week-${i}`}
                    className={`w-full px-2 py-1 rounded-sm font-semibold transition-colors ${week === i ? 'bg-zinc-900 text-white' : 'hover:bg-zinc-200'}`}>wk {fmtDay(w)}</button>
                </th>
              ))}
              <th className="text-right font-semibold px-3 py-2">Avg</th>
            </tr>
          </thead>
          <tbody>
            {data.machines.map(m => (
              <tr key={m.id} className="border-t border-zinc-100" data-testid={`util-row-${m.id}`}>
                <td className="px-3 py-2 sticky left-0 bg-white"><div className="font-semibold text-zinc-800">{m.name}</div><div className="text-[10px] text-zinc-500">{m.process} · {m.daily_capacity} m/day</div></td>
                {m.weeks.map((c, i) => (
                  <td key={c.week_start} className="p-1">
                    <div title={`Load ${c.load} m / capacity ${c.capacity} m · idle ${c.idle} m${c.overbooked_days ? ` · ${c.overbooked_days} overbooked day(s)` : ''}`}
                      className={`text-center rounded-sm py-1.5 tabular-nums font-semibold ${heat(c.pct)} ${week === i ? 'ring-2 ring-zinc-900' : ''}`} data-testid={`util-cell-${m.id}-${i}`}>
                      {c.pct}%
                    </div>
                  </td>
                ))}
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{m.avg_pct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white p-4" data-testid="util-chart">
        <div className="text-sm font-semibold text-zinc-800 mb-2">Week of {fmtDay(data.weeks[week])} — load vs idle (metres)</div>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={chart} margin={{ left: 8, right: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span className="text-zinc-700">{v}</span>} />
            <Bar dataKey="Load" stackId="a" fill="#18181b" />
            <Bar dataKey="Overbooked" stackId="a" fill="#f43f5e" />
            <Bar dataKey="Idle" stackId="a" fill="#d4d4d8" stroke="#a1a1aa" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
