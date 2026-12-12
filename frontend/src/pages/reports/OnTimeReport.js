import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from 'recharts';
import api from '../../lib/api';
import { Input } from '../../components/ui/input';
import { fmtDay } from '../planner/plannerUtils';

const TD = 'px-3 py-1.5 border-t border-zinc-100 tabular-nums';
const pctCls = (p) => (p == null ? 'text-zinc-400' : p >= 80 ? 'text-emerald-700' : p >= 50 ? 'text-amber-700' : 'text-rose-600');

const ScoreTable = ({ title, rows, labelKey, testId }) => (
  <div className="border border-zinc-200 rounded-sm bg-white overflow-x-auto" data-testid={testId}>
    <div className="px-3 py-2 text-sm font-semibold text-zinc-800">{title}</div>
    <table className="w-full text-xs">
      <thead className="bg-zinc-50 text-zinc-500 uppercase text-[10px] tracking-wide">
        <tr>{['', 'On-time %', 'Done', 'On time', 'Late', 'Avg days late', 'Open overdue', 'With promise'].map(h => <th key={h} className="text-left px-3 py-2 font-semibold">{h}</th>)}</tr>
      </thead>
      <tbody>
        {!rows.length ? <tr><td colSpan={8} className={`${TD} text-zinc-400`}>No stages done or due in this period.</td></tr> : rows.map(r => (
          <tr key={r[labelKey]} data-testid={`${testId}-row-${r[labelKey]}`}>
            <td className={`${TD} font-medium text-zinc-800`}>{r[labelKey]}</td>
            <td className={`${TD} font-bold ${pctCls(r.on_time_pct)}`}>{r.on_time_pct == null ? '—' : `${r.on_time_pct}%`}</td>
            <td className={TD}>{r.done}</td><td className={TD}>{r.on_time}</td><td className={TD}>{r.late}</td>
            <td className={TD}>{r.avg_days_late || '—'}</td>
            <td className={`${TD} ${r.open_overdue ? 'text-rose-600 font-semibold' : ''}`}>{r.open_overdue}</td>
            <td className={TD}>{r.promised}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default function OnTimeReport() {
  const today = new Date().toLocaleDateString('en-CA');
  const start = new Date(Date.now() - 55 * 864e5).toLocaleDateString('en-CA');
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(today);
  const [data, setData] = useState(null);
  useEffect(() => { setData(null); api.get('/reports/stage-eta/on-time', { params: { date_from: from, date_to: to } }).then(r => setData(r.data)).catch(() => setData(null)); }, [from, to]);
  const all = data ? data.by_stage.reduce((a, r) => ({ on: a.on + r.on_time, done: a.done + r.done, open: a.open + r.open_overdue }), { on: 0, done: 0, open: 0 }) : null;
  const weekly = (data?.weekly || []).map(w => ({ ...w, label: fmtDay(w.week) }));

  return (
    <div className="space-y-4" data-testid="on-time-report">
      <div className="flex flex-wrap items-end gap-3">
        <div><div className="text-[10px] uppercase tracking-wide text-zinc-500 mb-1">From</div><Input type="date" value={from} onChange={e => e.target.value && setFrom(e.target.value)} className="h-9 w-40" data-testid="ontime-from" /></div>
        <div><div className="text-[10px] uppercase tracking-wide text-zinc-500 mb-1">To</div><Input type="date" value={to} onChange={e => e.target.value && setTo(e.target.value)} className="h-9 w-40" data-testid="ontime-to" /></div>
        <p className="text-xs text-zinc-500 max-w-xl">Target = promised date, or the planned date from lead time when no promise was given. Done stages count by the day they were done; open stages count when their target is passed.</p>
      </div>
      {!data ? <p className="text-sm text-zinc-400">Loading…</p> : (
        <>
          <div className="grid grid-cols-3 gap-3 max-w-xl">
            {[['On-time %', all.done ? `${Math.round(100 * all.on / all.done)}%` : '—', 'ontime-kpi-pct'], ['Stages done', all.done, 'ontime-kpi-done'], ['Open overdue', all.open, 'ontime-kpi-open']].map(([l, v, t]) => (
              <div key={l} className="border border-zinc-200 bg-white rounded-sm p-3"><div className="text-[10px] uppercase tracking-wide text-zinc-400">{l}</div><div className="text-xl font-bold text-zinc-900" data-testid={t}>{v}</div></div>
            ))}
          </div>
          <div className="border border-zinc-200 rounded-sm bg-white p-3" data-testid="ontime-weekly">
            <div className="text-sm font-semibold text-zinc-800 mb-2">Weekly trend</div>
            {!weekly.length ? <p className="text-xs text-zinc-400">No stages done in this period.</p> : (
              <ResponsiveContainer width="100%" height={240}>
                <ComposedChart data={weekly} barCategoryGap="20%">
                  <CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis yAxisId="n" tick={{ fontSize: 11 }} allowDecimals={false} />
                  <YAxis yAxisId="p" orientation="right" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar yAxisId="n" dataKey="on_time" name="On time" stackId="a" fill="#047857" maxBarSize={48} />
                  <Bar yAxisId="n" dataKey="late" name="Late" stackId="a" fill="#e11d48" maxBarSize={48} />
                  <Line yAxisId="p" dataKey="on_time_pct" name="On-time %" stroke="#18181b" strokeWidth={2} dot />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <ScoreTable title="By person" rows={data.by_person} labelKey="person" testId="ontime-person" />
            <ScoreTable title="By stage" rows={data.by_stage} labelKey="stage_name" testId="ontime-stage" />
          </div>
          <div className="border border-zinc-200 rounded-sm bg-white overflow-x-auto" data-testid="ontime-late-list">
            <div className="px-3 py-2 text-sm font-semibold text-zinc-800">Delays ({data.late.length})</div>
            <table className="w-full text-xs">
              <thead className="bg-zinc-50 text-zinc-500 uppercase text-[10px] tracking-wide">
                <tr>{['Enquiry', 'Customer', 'Stage', 'Person', 'Target', 'Done', 'Days late'].map(h => <th key={h} className="text-left px-3 py-2 font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody>{data.late.map((r, i) => (
                <tr key={`${r.enquiry_id}-${r.stage_name}-${i}`}>
                  <td className={TD}><Link to={`/enquiries/${r.enquiry_id}`} className="underline font-semibold">#{r.enquiry_number}</Link></td>
                  <td className={TD}>{r.customer_name}</td><td className={TD}>{r.stage_name}</td><td className={TD}>{r.person}</td>
                  <td className={TD}>{fmtDay(r.target)}{r.promised ? ' (promised)' : ''}</td>
                  <td className={TD}>{r.open ? <span className="text-rose-600 font-semibold">Not done</span> : fmtDay(r.actual)}</td>
                  <td className={`${TD} text-rose-600 font-semibold`}>{r.days_late}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
