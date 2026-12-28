import React from 'react';
import { fmtDay } from './plannerUtils';
import EnquiryThumbnail from '../enquiries/EnquiryThumbnail';

export const GROUPS = [['late', 'Late', 'text-rose-600'], ['today', 'Running today', 'text-amber-700'], ['upcoming', 'Upcoming', 'text-sky-700']];

const Row = ({ it }) => (
  <li className="flex items-center justify-between gap-2 text-xs py-1 border-t border-zinc-100 first:border-0">
    <span className="min-w-0 truncate flex items-center gap-2">{it.image_path && <span className="shrink-0" data-testid={`line-report-thumb-${it.job_id}`}><EnquiryThumbnail imagePath={it.image_path} /></span>}<span className="truncate">{it.enquiry_number ? <b className="text-zinc-900">#{it.enquiry_number} · </b> : ''}<b>{it.job_no}</b> · {it.design_no} · {it.customer_name || '—'}</span></span>
    <span className="shrink-0 text-zinc-500 tabular-nums">{it.metres} m · {it.done_date ? `done ${fmtDay(it.done_date)}` : `${fmtDay(it.start)}${it.end !== it.start ? `–${fmtDay(it.end)}` : ''}`}</span>
  </li>
);

export const LineStageCard = ({ stage, subtitle }) => {
  const total = GROUPS.reduce((n, [k]) => n + stage[k].length, 0);
  return (
    <div className="border border-zinc-200 rounded-sm bg-white p-3" data-testid={`line-report-stage-${stage.machine_id}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="font-semibold text-sm text-zinc-900">{stage.machine_name}</h4>
        <span className="text-[11px] text-zinc-500">{GROUPS.map(([k, l]) => `${stage[k].length} ${l.toLowerCase()}`).join(' · ')}</span>
      </div>
      {subtitle && <p className="text-[11px] text-zinc-500">{subtitle}</p>}
      {!total ? <p className="text-xs text-zinc-400 mt-2">Nothing planned around this day.</p> : GROUPS.map(([k, l, cls]) => stage[k].length > 0 && (
        <div key={k} className="mt-2" data-testid={`line-report-${k}-${stage.machine_id}`}>
          <div className={`text-[10px] font-semibold uppercase tracking-wide ${cls}`}>{l} ({stage[k].length})</div>
          <ul>{stage[k].map(it => <Row key={`${k}-${it.job_id}`} it={it} />)}</ul>
        </div>
      ))}
    </div>
  );
};
