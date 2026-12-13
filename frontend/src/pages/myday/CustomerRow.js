import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, Lock } from 'lucide-react';
import { fmtDay } from '../planner/plannerUtils';

export const CustomerRow = ({ c, value, onChange, canEdit, returnTo = '/my-day' }) => {
  const [open, setOpen] = useState(false);
  const id = (c.customer_name || 'none').toLowerCase().replace(/\s+/g, '-');
  const pct = c.target ? Math.min(100, Math.round(100 * c.done_today / c.target)) : 0;
  return (
    <div className="border-t border-zinc-100 first:border-0" data-testid={`myday-cust-${id}`}>
      <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
        <button type="button" onClick={() => setOpen(o => !o)} className="flex items-center gap-1 min-w-[60%] sm:min-w-0 flex-1 text-left" data-testid={`myday-toggle-${id}`}>
          {open ? <ChevronDown className="w-4 h-4 shrink-0 text-zinc-400" /> : <ChevronRight className="w-4 h-4 shrink-0 text-zinc-400" />}
          <span className="font-semibold text-zinc-900 truncate">{c.customer_name || '—'}</span>
        </button>
        <span className="text-xs tabular-nums text-zinc-600 w-20" data-testid={`myday-pending-${id}`}>{c.pending} pending</span>
        <span className={`text-xs tabular-nums w-14 ${c.late ? 'text-rose-600 font-semibold' : 'text-zinc-400'}`}>{c.late} late</span>
        <span className="text-xs tabular-nums w-24 text-amber-700" title="Shortfall from your last commitment">{c.carried_in ? `+${c.carried_in} carried` : ''}</span>
        <div className="w-28">
          {c.locked && !canEdit ? (
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-zinc-800" data-testid={`myday-locked-${id}`}><Lock className="w-3 h-3" /> {c.committed}</span>
          ) : (
            <input type="number" min={0} max={500} value={value ?? ''} onChange={e => onChange(e.target.value)} placeholder="0"
              className="h-8 w-20 border border-zinc-300 rounded-sm px-2 text-sm tabular-nums" data-testid={`myday-input-${id}`} />
          )}
        </div>
        <div className="w-36 text-xs tabular-nums" data-testid={`myday-progress-${id}`}>
          {c.target ? <><div className="h-1.5 bg-zinc-100 rounded-full overflow-hidden"><div className={`h-full ${pct >= 100 ? 'bg-emerald-600' : 'bg-amber-500'}`} style={{ width: `${pct}%` }} /></div>
            <span className="text-zinc-600">{c.done_today} of {c.target} done</span></> : <span className="text-zinc-400">{c.done_today ? `${c.done_today} done` : '—'}</span>}
        </div>
      </div>
      {open && (
        <ul className="px-9 pb-2 space-y-1">
          {c.enquiries.map(e => (
            <li key={e.enquiry_id} className="text-xs flex items-center gap-2">
              <Link to={`/enquiries/${e.enquiry_id}?returnTo=${encodeURIComponent(returnTo)}`} className="font-semibold underline">#{e.enquiry_number}</Link>
              <span className="text-zinc-600 truncate">{e.stage_name} · {e.fabric_type}{e.style_no ? ` · ${e.style_no}` : ''}</span>
              <span className={`ml-auto tabular-nums ${e.late ? 'text-rose-600 font-semibold' : 'text-zinc-500'}`}>due {fmtDay(e.eta)}</span>
            </li>
          ))}
          {!c.enquiries.length && <li className="text-xs text-zinc-400">No pending enquiries left for this customer.</li>}
        </ul>
      )}
    </div>
  );
};
