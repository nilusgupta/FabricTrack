import React from 'react';
import { ArrowUp, ArrowDown, X } from 'lucide-react';

// Ordered list of machine ids the job passes through.
export const RouteBuilder = ({ machines, route, onChange }) => {
  const active = machines.filter(m => m.is_active);
  const byId = Object.fromEntries(machines.map(m => [m.id, m]));
  const move = (i, dir) => {
    const r = [...route];
    [r[i], r[i + dir]] = [r[i + dir], r[i]];
    onChange(r);
  };
  return (
    <div className="space-y-2" data-testid="route-builder">
      <div className="space-y-1">
        {route.map((id, i) => (
          <div key={`${id}-${i}`} className="flex items-center gap-2 border border-zinc-200 rounded-sm px-2 py-1.5 text-sm bg-white" data-testid={`route-step-${i}`}>
            <span className="w-5 h-5 grid place-items-center bg-zinc-900 text-white text-[10px] rounded-sm">{i + 1}</span>
            <span className="flex-1 truncate">{byId[id]?.name || 'Unknown'} <span className="text-xs text-zinc-400">· {byId[id]?.process} · {byId[id]?.daily_capacity} m/day</span></span>
            <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="text-zinc-400 hover:text-zinc-800 disabled:opacity-30"><ArrowUp className="w-3.5 h-3.5" /></button>
            <button type="button" disabled={i === route.length - 1} onClick={() => move(i, 1)} className="text-zinc-400 hover:text-zinc-800 disabled:opacity-30"><ArrowDown className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => onChange(route.filter((_, j) => j !== i))} data-testid={`route-remove-${i}`} className="text-zinc-400 hover:text-rose-600"><X className="w-3.5 h-3.5" /></button>
          </div>
        ))}
        {route.length === 0 && <div className="text-xs text-rose-600">Add at least one machine.</div>}
      </div>
      <select value="" onChange={e => e.target.value && onChange([...route, e.target.value])} data-testid="route-add-select"
        className="w-full h-9 border border-dashed border-zinc-300 rounded-sm text-sm px-2 bg-white text-zinc-600">
        <option value="">+ Add machine stage…</option>
        {active.map(m => <option key={m.id} value={m.id}>{m.name} ({m.process || '—'})</option>)}
      </select>
    </div>
  );
};
