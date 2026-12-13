import React, { useEffect, useState } from 'react';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from 'recharts';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Input } from '../../components/ui/input';
import { fmtDay } from '../planner/plannerUtils';

const TD = 'px-3 py-1.5 border-t border-zinc-100 tabular-nums';
const pctCls = (p) => (p == null ? 'text-zinc-400' : p >= 90 ? 'text-emerald-700' : p >= 60 ? 'text-amber-700' : 'text-rose-600');
const Pct = ({ p }) => <span className={`font-bold ${pctCls(p)}`}>{p == null ? '—' : `${p}%`}</span>;

const AggTable = ({ title, rows, labelKey, testId }) => (
  <div className="border border-zinc-200 rounded-sm bg-white overflow-x-auto" data-testid={testId}>
    <div className="px-3 py-2 text-sm font-semibold text-zinc-800">{title}</div>
    <table className="w-full text-xs">
      <thead className="bg-zinc-50 text-zinc-500 uppercase text-[10px] tracking-wide"><tr>{['', 'Fulfilled %', 'Days', 'Committed', 'Carried', 'Target', 'Done', 'Short'].map(h => <th key={h} className="text-left px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
      <tbody>
        {!rows.length ? <tr><td colSpan={8} className={`${TD} text-zinc-400`}>No commitments in this period.</td></tr> : rows.map(r => (
          <tr key={r[labelKey]}><td className={`${TD} font-medium text-zinc-800`}>{r[labelKey]}</td><td className={TD}><Pct p={r.pct} /></td>
            <td className={TD}>{r.days}</td><td className={TD}>{r.committed}</td><td className={TD}>{r.carried_in}</td><td className={TD}>{r.target}</td><td className={TD}>{r.done}</td><td className={`${TD} ${r.short ? 'text-rose-600 font-semibold' : ''}`}>{r.short}</td></tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default function CommitmentsReport() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [from, setFrom] = useState(new Date(Date.now() - 27 * 864e5).toLocaleDateString('en-CA'));
  const [to, setTo] = useState(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }));
  const [who, setWho] = useState('');
  const [users, setUsers] = useState([]);
  const [data, setData] = useState(null);
  useEffect(() => { if (isAdmin) api.get('/users').then(r => setUsers(r.data)).catch(() => {}); }, [isAdmin]);
  useEffect(() => { setData(null); api.get('/reports/stage-eta/commitments', { params: { date_from: from, date_to: to, user_id: who || undefined } }).then(r => setData(r.data)).catch(() => setData(null)); }, [from, to, who]);
  const tot = data ? data.rows.filter(r => !r.today).reduce((a, r) => ({ t: a.t + r.target, f: a.f + r.fulfilled, s: a.s + r.short }), { t: 0, f: 0, s: 0 }) : null;
  const weekly = (data?.weekly || []).map(w => ({ ...w, label: fmtDay(w.week), short: w.target - w.fulfilled }));

  return (
    <div className="space-y-4" data-testid="commitments-report">
      <div className="flex flex-wrap items-end gap-3">
        <div><div className="text-[10px] uppercase tracking-wide text-zinc-500 mb-1">From</div><Input type="date" value={from} onChange={e => e.target.value && setFrom(e.target.value)} className="h-9 w-40" data-testid="commit-from" /></div>
        <div><div className="text-[10px] uppercase tracking-wide text-zinc-500 mb-1">To</div><Input type="date" value={to} onChange={e => e.target.value && setTo(e.target.value)} className="h-9 w-40" data-testid="commit-to" /></div>
        {isAdmin && <select value={who} onChange={e => setWho(e.target.value)} className="h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white" data-testid="commit-user">
          <option value="">Everyone</option>{users.map(u => <option key={u._id} value={u._id}>{u.name}</option>)}</select>}
        <p className="text-xs text-zinc-500 max-w-md">Target = committed + carried shortfall. Done = stages the person completed for that customer that day. Today is shown as in progress and scored from tomorrow.</p>
      </div>
      {!data ? <p className="text-sm text-zinc-400">Loading…</p> : (
        <>
          <div className="grid grid-cols-3 gap-3 max-w-xl">
            {[['Fulfilled', tot.t ? `${Math.round(100 * tot.f / tot.t)}%` : '—', 'commit-kpi-pct'], ['Target', tot.t, 'commit-kpi-target'], ['Short', tot.s, 'commit-kpi-short']].map(([l, v, t]) => (
              <div key={l} className="border border-zinc-200 bg-white rounded-sm p-3"><div className="text-[10px] uppercase tracking-wide text-zinc-400">{l}</div><div className="text-xl font-bold text-zinc-900" data-testid={t}>{v}</div></div>
            ))}
          </div>
          <div className="border border-zinc-200 rounded-sm bg-white p-3" data-testid="commit-weekly">
            <div className="text-sm font-semibold text-zinc-800 mb-2">Weekly trend</div>
            {!weekly.length ? <p className="text-xs text-zinc-400">No commitments yet.</p> : (
              <ResponsiveContainer width="100%" height={220}>
                <ComposedChart data={weekly}><CartesianGrid strokeDasharray="3 3" stroke="#f4f4f5" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} /><YAxis yAxisId="n" tick={{ fontSize: 11 }} allowDecimals={false} /><YAxis yAxisId="p" orientation="right" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                  <Tooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar yAxisId="n" dataKey="fulfilled" name="Fulfilled" stackId="a" fill="#047857" maxBarSize={48} />
                  <Bar yAxisId="n" dataKey="short" name="Short" stackId="a" fill="#e11d48" maxBarSize={48} />
                  <Line yAxisId="p" dataKey="pct" name="Fulfilled %" stroke="#18181b" strokeWidth={2} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <AggTable title="By person" rows={data.by_person} labelKey="person" testId="commit-person" />
            <AggTable title="By customer" rows={data.by_customer} labelKey="customer_name" testId="commit-customer" />
            <AggTable title="By stage" rows={data.by_stage || []} labelKey="stage_name" testId="commit-stage" />
          </div>
          <div className="border border-zinc-200 rounded-sm bg-white overflow-x-auto" data-testid="commit-days">
            <div className="px-3 py-2 text-sm font-semibold text-zinc-800">Day by day</div>
            <table className="w-full text-xs">
              <thead className="bg-zinc-50 text-zinc-500 uppercase text-[10px] tracking-wide"><tr>{['Date', 'Person', 'Stage', 'Customer', 'Committed', 'Carried', 'Target', 'Done', 'Fulfilled %'].map(h => <th key={h} className="text-left px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
              <tbody>{data.rows.map(r => (
                <tr key={`${r.date}-${r.user_id}-${r.stage_id}-${r.customer_name}`}><td className={TD}>{fmtDay(r.date)}</td><td className={TD}>{r.user_name}</td><td className={TD}>{r.stage_name || '—'}</td><td className={TD}>{r.customer_name}</td>
                  <td className={TD}>{r.committed}</td><td className={TD}>{r.carried_in}</td><td className={TD}>{r.target}</td><td className={TD}>{r.done}</td><td className={TD}>{r.today ? <span className="text-zinc-500">in progress</span> : <Pct p={r.pct} />}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
