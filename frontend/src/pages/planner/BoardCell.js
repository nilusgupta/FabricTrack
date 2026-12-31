import EnquiryThumbnail from '../enquiries/EnquiryThumbnail';
import React, { useState } from 'react';
import { loadTone, fmtDay } from './plannerUtils';

const CHIP = {
  planned: 'bg-white border-zinc-300',
  in_progress: 'bg-sky-50 border-sky-400',
  done: 'bg-emerald-50 border-emerald-400 opacity-70',
  on_hold: 'bg-amber-50 border-amber-400',
  rejected: 'bg-rose-50 border-rose-400',
};

const Chip = ({ it, onOpen }) => (
  <div
    draggable={it.status !== 'done'}
    onDragStart={e => e.dataTransfer.setData('text/plain', JSON.stringify({ job_id: it.job_id, op_id: it.op_id }))}
    onClick={() => onOpen(it)}
    title={`${it.job_no} · ${it.design_no}${it.lot_no ? ` · Lot ${it.lot_no}` : ''} · ${it.customer_name}${it.team ? ` · Team ${it.team}` : ''}\nStage ${it.seq + 1}/${it.total_ops} · ${it.metres} m`}
    data-testid={`board-chip-${it.op_id}-${it.date}`}
    className={`border-l-2 border rounded-sm px-1.5 py-1 text-[10px] leading-tight cursor-grab active:cursor-grabbing hover:shadow-sm transition-shadow ${CHIP[it.status] || CHIP.planned}`}
  >
    <div className="flex items-center justify-between gap-1">
      {it.image_path && <div className="shrink-0" data-testid={`board-chip-thumb-${it.op_id}`}><EnquiryThumbnail imagePath={it.image_path} /></div>}
      <span className="font-semibold text-zinc-800 truncate flex-1">{it.design_no}</span>
      {it.priority === 'high' && <span className="text-rose-600 font-bold">!</span>}
    </div>
    <div className="text-zinc-500 tabular-nums">{it.metres} m · {it.seq + 1}/{it.total_ops}</div>
    {it.lot_no && <div className="text-zinc-700 font-medium truncate" data-testid={`board-chip-lot-${it.op_id}`}>Lot {it.lot_no}</div>}
    {it.pushed_from && <div className="text-amber-700 font-semibold truncate text-[9px]" data-testid={`board-chip-pushed-${it.op_id}`}>Pushed from {fmtDay(it.pushed_from)}</div>}
    {it.team && <div className="mt-0.5"><span className="inline-block max-w-full truncate px-1 rounded-sm bg-zinc-900 text-white text-[9px] font-semibold" data-testid={`board-chip-team-${it.op_id}`}>{it.team}</span></div>}
  </div>
);

export const BoardCell = ({ machine, day, cell, off, holiday, onOpen, onDrop }) => {
  const [over, setOver] = useState(false);
  const load = cell?.load || 0;
  const pct = Math.round((load / machine.daily_capacity) * 100);
  return (
    <td
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); onDrop(JSON.parse(e.dataTransfer.getData('text/plain')), machine.id, day); }}
      data-testid={`board-cell-${machine.id}-${day}`}
      className={`align-top border-l border-b border-zinc-100 p-1 w-[120px] min-w-[120px] transition-colors ${holiday ? 'bg-rose-50/60' : ''} ${off || holiday ? 'bg-zinc-50 bg-[repeating-linear-gradient(45deg,transparent,transparent_6px,rgba(0,0,0,0.03)_6px,rgba(0,0,0,0.03)_12px)]' : ''} ${over ? 'bg-amber-50 ring-1 ring-inset ring-amber-400' : ''}`}
    >
      {holiday && <div className="text-[9px] font-semibold uppercase tracking-wide text-rose-500 mb-1 truncate" data-testid={`board-closed-${machine.id}-${day}`}>Closed · {holiday.name}</div>}
      {load > 0 && (
        <div className="mb-1" data-testid={`board-load-${machine.id}-${day}`}>
          <div className="h-1 bg-zinc-100 rounded-full overflow-hidden"><div className={`h-full ${loadTone(pct)}`} style={{ width: `${Math.min(pct, 100)}%` }} /></div>
          <div className={`text-[9px] tabular-nums mt-0.5 ${pct > 100 ? 'text-rose-600 font-semibold' : 'text-zinc-400'}`}>{load} / {machine.daily_capacity} m · {pct}%</div>
        </div>
      )}
      <div className="space-y-1">{(cell?.items || []).map(it => <Chip key={`${it.op_id}-${it.date}`} it={it} onOpen={onOpen} />)}</div>
    </td>
  );
};
