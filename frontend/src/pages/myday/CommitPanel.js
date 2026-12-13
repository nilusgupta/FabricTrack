import React, { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/button';
import { toast } from 'sonner';
import { CustomerRow } from './CustomerRow';

const errText = (e) => { const d = e.response?.data?.detail; return Array.isArray(d) ? d.map(x => x.msg).join(', ') : (typeof d === 'string' ? d : 'Failed'); };

export const CommitPanel = ({ who = '', returnTo = '/my-day', onMeta }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [data, setData] = useState(null);
  const [vals, setVals] = useState({});
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get('/reports/stage-eta/my-day', { params: { user_id: who || undefined } })
    .then(r => { setData(r.data); onMeta?.(r.data); setVals(Object.fromEntries(r.data.customers.map(c => [c.customer_name, c.committed ?? '']))); })
    .catch(e => toast.error(errText(e))), [who]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const edits = (data?.customers || []).filter(c => (isAdmin || !c.locked) && vals[c.customer_name] !== '' && Number(vals[c.customer_name]) !== c.committed);
  const commit = async () => {
    const bad = edits.find(c => !Number.isInteger(Number(vals[c.customer_name])) || Number(vals[c.customer_name]) < 0 || Number(vals[c.customer_name]) > 500);
    if (bad) { toast.error(`${bad.customer_name}: enter a whole number from 0 to 500`); return; }
    const total = edits.reduce((n, c) => n + Number(vals[c.customer_name] || 0), 0);
    if (!window.confirm(`Commit ${total} enquiries across ${edits.length} customer(s) for today? Once saved only admin can change it.`)) return;
    setBusy(true);
    try {
      await api.post('/reports/stage-eta/my-day', { user_id: who || undefined, items: edits.map(c => ({ customer_name: c.customer_name, committed: Number(vals[c.customer_name]) })) });
      toast.success('Today\'s commitment saved'); load();
    } catch (e) { toast.error(errText(e)); }
    finally { setBusy(false); }
  };
  const sum = (k) => (data?.customers || []).reduce((n, c) => n + (c[k] || 0), 0);

  return (
    <div className="space-y-4" data-testid="commit-panel">
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl">
          {[['Pending', sum('pending'), 'myday-kpi-pending'], ['Late', sum('late'), 'myday-kpi-late'], ['Today\'s target', sum('target'), 'myday-kpi-target'], ['Done today', sum('done_today'), 'myday-kpi-done']].map(([l, v, t]) => (
            <div key={l} className="border border-zinc-200 bg-white rounded-sm p-3"><div className="text-[10px] uppercase tracking-wide text-zinc-400">{l}</div><div className="text-xl font-bold text-zinc-900" data-testid={t}>{v}</div></div>
          ))}
        </div>
      )}
      <div className="border border-zinc-200 rounded-sm bg-white">
        <div className="hidden sm:flex items-center gap-3 px-3 py-2 bg-zinc-50 text-[10px] uppercase tracking-wide text-zinc-500 font-semibold">
          <span className="flex-1 pl-5">Customer</span><span className="w-20">Pending</span><span className="w-14">Late</span><span className="w-24">Carried</span><span className="w-28">Commit today</span><span className="w-36">Progress</span>
        </div>
        {!data ? <p className="p-4 text-sm text-zinc-400">Loading…</p> : !data.customers.length ? <p className="p-4 text-sm text-zinc-400" data-testid="myday-empty">No enquiries are waiting on your stages.</p>
          : data.customers.map(c => <CustomerRow key={c.customer_name} c={c} canEdit={isAdmin} returnTo={returnTo} value={vals[c.customer_name]} onChange={v => setVals(s => ({ ...s, [c.customer_name]: v }))} />)}
      </div>
      {data?.customers.length > 0 && (
        <div className="flex items-center gap-3">
          <Button disabled={!edits.length || busy} onClick={commit} className="rounded-sm" data-testid="myday-commit-btn">{busy ? 'Saving…' : `Commit for today${edits.length ? ` (${edits.length})` : ''}`}</Button>
          <p className="text-xs text-zinc-500">Done = a stage you complete today for that customer. Shortfall carries into your next commitment.</p>
        </div>
      )}
    </div>
  );
};
