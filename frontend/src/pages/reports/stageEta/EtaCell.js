import React from 'react';
import { CELL_STYLES } from './etaUtils';

const fmt = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—');

export const EtaCell = ({ cell }) => {
  if (!cell) return <span className="text-zinc-300">—</span>;
  const style = CELL_STYLES[cell.status] || CELL_STYLES.upcoming;
  return (
    <div className={`inline-flex flex-col items-start px-1.5 py-0.5 border rounded-sm leading-tight ${style.chip}`}>
      <span className="font-medium tabular-nums">{fmt(cell.eta)}</span>
      {cell.status === 'done_late' && <span className="text-[10px]">+{cell.days_late}d late</span>}
      {cell.status === 'overdue' && <span className="text-[10px]">{cell.days_overdue}d over</span>}
      {cell.status === 'done_on_time' && <span className="text-[10px] opacity-70">done</span>}
      {cell.status === 'due_soon' && <span className="text-[10px]">due soon</span>}
    </div>
  );
};

export const EtaRowDetail = ({ row, stages }) => (
  <div className="p-3 bg-zinc-50 border-t border-zinc-200" data-testid={`eta-row-detail-${row.enquiry_id}`}>
    <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 mb-2">
      Planned vs actual — Enquiry #{row.enquiry_number} · {row.customer_name || '—'}
    </div>
    <table className="text-xs w-full max-w-3xl">
      <thead>
        <tr className="text-zinc-400 text-[10px] uppercase">
          <th className="text-left font-semibold py-1">Stage</th>
          <th className="text-left font-semibold py-1 hidden sm:table-cell">Lead time</th>
          <th className="text-left font-semibold py-1">Planned</th>
          <th className="text-left font-semibold py-1">Actual</th>
          <th className="text-left font-semibold py-1">Var.</th>
          <th className="text-left font-semibold py-1 hidden sm:table-cell">Owner</th>
        </tr>
      </thead>
      <tbody>
        {row.stage_sequence.map(sid => {
          const c = row.cells[sid];
          const name = stages.find(s => s.id === sid)?.name || sid;
          const variance = c.status === 'done_late' ? `+${c.days_late}d` : c.status === 'overdue' ? `+${c.days_overdue}d` : c.actual ? 'on time' : '—';
          return (
            <tr key={sid} className="border-t border-zinc-200">
              <td className="py-1 pr-3 font-medium text-zinc-700">{name}</td>
              <td className="py-1 pr-3 tabular-nums text-zinc-500 hidden sm:table-cell">{c.lead_time_days}d</td>
              <td className="py-1 pr-3 tabular-nums">{fmt(c.eta)}</td>
              <td className="py-1 pr-3 tabular-nums">{c.actual ? fmt(c.actual) : '—'}</td>
              <td className={`py-1 pr-3 tabular-nums ${c.status === 'overdue' || c.status === 'done_late' ? 'text-rose-600' : 'text-zinc-500'}`}>{variance}</td>
              <td className="py-1 text-zinc-500 hidden sm:table-cell">{(c.assigned_users || []).join(', ') || '—'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
