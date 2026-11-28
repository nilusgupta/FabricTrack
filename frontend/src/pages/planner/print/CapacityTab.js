import React, { useEffect, useState } from 'react';
import api from '../../../lib/api';
import { TH, TD, Box, Kpi, n0, pct } from './ui';

const loadTone = (l) => (l === null ? '' : l > 0.95 ? 'bg-rose-100 text-rose-800' : l > 0.85 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-50 text-emerald-800');
const ROLE = { pretreat: 'Pretreatment', printer: 'Printer', steamer: 'Steamer', washer: 'Washing', stenter: 'Stenter' };

export default function CapacityTab({ refreshKey }) {
  const [d, setD] = useState(null);
  useEffect(() => { api.get('/pp/capacity').then(r => setD(r.data)); }, [refreshKey]);
  if (!d) return <div className="py-16 text-center text-sm text-zinc-400">Loading…</div>;
  const limited = d.max_print < d.print_target;
  return (
    <div className="space-y-4" data-testid="capacity-tab">
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi testId="cap-target" label="Daily print target" value={`${n0(d.print_target)} m`} hint="= printer capacity" />
        <Kpi testId="cap-fresh" label="Fresh metres per day" value={`${n0(d.fresh_per_day)} m`} hint={`After ${pct(d.settings.reprint_allowance)} reprint allowance`} />
        <Kpi testId="cap-bottleneck" label="Bottleneck (highest load)" value={d.bottleneck || '—'} />
        <Kpi testId="cap-max" label="Max print the line supports" value={`${n0(d.max_print)} m`} tone={limited ? 'text-rose-600' : 'text-emerald-700'} hint={limited ? 'Preparation is holding the printer back.' : 'Preparation keeps up with the printer.'} />
      </div>
      <Box>
        <table className="w-full text-xs">
          <thead className="bg-zinc-50"><tr>{['Stage', 'Role', 'Speed (m/min)', 'Ends', 'Daily capacity (m)', 'Share of fabric', 'Metres needed for target', 'Load %', 'Print m this stage supports'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {d.rows.map(r => (
              <tr key={r.id} className="border-t border-zinc-100" data-testid={`cap-row-${r.id}`}>
                <td className={`${TD} font-semibold`}>{r.name}<div className="text-[10px] text-zinc-400 font-normal">{r.process}</div></td>
                <td className={TD}>{ROLE[r.role] || '—'}</td><td className={`${TD} tabular-nums`}>{r.speed_m_min || '—'}</td><td className={TD}>{r.speed_m_min ? r.ends : '—'}</td>
                <td className={`${TD} tabular-nums`}>{n0(r.daily_capacity)}</td><td className={`${TD} tabular-nums`}>{pct(r.share)}</td>
                <td className={`${TD} tabular-nums`}>{n0(r.needed)}</td>
                <td className={TD}><span className={`px-1.5 py-0.5 rounded-sm font-semibold tabular-nums ${loadTone(r.load)}`}>{pct(r.load)}</span></td>
                <td className={`${TD} tabular-nums font-semibold`}>{n0(r.supports)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Box>
      <p className="text-[11px] text-zinc-500">Speed-based stages: capacity = speed × 60 × {d.settings.running_hours} hrs × {pct(d.settings.efficiency)} efficiency × ends. Edit stages, speed, ends and share in Machine planning → Machines; hours and efficiency in Settings. Load above 85% = tight, above 95% = bottleneck.</p>
    </div>
  );
}
