import React from 'react';
import { History } from 'lucide-react';
import { fmtDay } from './plannerUtils';

const show = (field, v) => (v ? (field === 'Delivery date' ? fmtDay(v) : v) : '—');
const when = (at) => new Date(at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export const JobChangeHistory = ({ log }) => (
  <div className="border-t border-zinc-200 pt-3" data-testid="job-change-history">
    <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-zinc-400 mb-2"><History className="w-3 h-3" /> Change history</div>
    {!log?.length ? <p className="text-xs text-zinc-400" data-testid="job-change-history-empty">No design number or delivery date changes yet.</p> : (
      <ul className="space-y-1.5">
        {[...log].reverse().map((c, i) => (
          <li key={`${c.at}-${i}`} className="text-xs text-zinc-700" data-testid={`job-change-${i}`}>
            <span className="font-semibold">{c.field}</span>: <span className="line-through text-zinc-400">{show(c.field, c.old)}</span> → <span className="font-medium">{show(c.field, c.new)}</span>
            <div className="text-[11px] text-zinc-500">{c.by || 'Someone'} · {when(c.at)} · via {c.via}</div>
          </li>
        ))}
      </ul>
    )}
  </div>
);
