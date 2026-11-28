import React, { useCallback, useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { TH, TD, Box, n0, pct, dday } from './ui';
import { addDays, todayISO } from '../plannerUtils';

const Cell = ({ row, field, onSave }) => (
  <input key={`${row.date}${field}${row[field]}`} type="number" min="0" defaultValue={row[field] ?? ''} data-testid={`line-${field}-${row.date}`}
    onBlur={e => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== row[field]) onSave(row.date, field, v); }}
    className="w-20 h-7 border border-amber-200 bg-amber-50/40 rounded-sm px-1.5 tabular-nums" />
);

export default function LineBalanceTab({ refreshKey }) {
  const [start, setStart] = useState(addDays(todayISO(), -6));
  const [d, setD] = useState(null);
  const load = useCallback(() => api.get('/pp/line-balance', { params: { start, days: 14 } }).then(r => setD(r.data)), [start]);
  useEffect(() => { load(); }, [load, refreshKey]);
  const save = async (day, field, v) => {
    const row = d.rows.find(r => r.date === day);
    await api.put(`/pp/line-balance/${day}`, { pretreated: row.pretreated, steamed: row.steamed, washed: row.washed, stenter: row.stenter, [field]: v });
    load();
  };
  if (!d) return <div className="py-16 text-center text-sm text-zinc-400">Loading…</div>;
  return (
    <div className="space-y-3" data-testid="line-balance-tab">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" className="rounded-sm" onClick={() => setStart(addDays(start, -14))} data-testid="line-prev">← Earlier</Button>
        <Input type="date" value={start} onChange={e => e.target.value && setStart(e.target.value)} className="w-40 h-9" data-testid="line-start" />
        <Button variant="outline" size="sm" className="rounded-sm" onClick={() => setStart(addDays(start, 14))} data-testid="line-next">Later →</Button>
        <span className="text-xs text-zinc-500 ml-auto">Enter today's pretreated, steamed, washed and stenter metres. Printed comes from actual metres in the print plan.</span>
      </div>
      <Box>
        <table className="w-full text-xs">
          <thead className="bg-zinc-50"><tr>{['Date', 'Pretreated', 'Printed', 'Steamed', 'Washed', 'Stenter', 'Printer util.', 'Steamer load', 'Waiting steam', 'Waiting wash', 'Waiting stenter', 'Flag'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {d.rows.map(r => (
              <tr key={r.date} className={`border-t border-zinc-100 ${r.date === todayISO() ? 'bg-zinc-50' : ''}`} data-testid={`line-row-${r.date}`}>
                <td className={`${TD} font-semibold`}>{dday(r.date)}</td>
                <td className={TD}><Cell row={r} field="pretreated" onSave={save} /></td>
                <td className={`${TD} tabular-nums font-semibold`}>{n0(r.printed)}</td>
                <td className={TD}><Cell row={r} field="steamed" onSave={save} /></td>
                <td className={TD}><Cell row={r} field="washed" onSave={save} /></td>
                <td className={TD}><Cell row={r} field="stenter" onSave={save} /></td>
                <td className={`${TD} tabular-nums`}>{pct(r.printer_util)}</td><td className={`${TD} tabular-nums`}>{pct(r.steamer_load)}</td>
                <td className={`${TD} tabular-nums`} data-testid={`line-wait-steam-${r.date}`}>{n0(r.wait_steam)}</td><td className={`${TD} tabular-nums`}>{n0(r.wait_wash)}</td><td className={`${TD} tabular-nums`}>{n0(r.wait_stenter)}</td>
                <td className={`${TD} text-rose-600 font-semibold`}>{r.flag}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Box>
    </div>
  );
}
