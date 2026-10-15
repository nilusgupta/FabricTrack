import React from 'react';
import { EtaCell, EtaRowDetail } from './EtaCell';
import EnquiryThumbnail from '../../enquiries/EnquiryThumbnail';

const fmtDate = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }) : '—');

const Variance = ({ days }) => {
  if (!days) return <span className="text-emerald-600">on plan</span>;
  if (days > 0) return <span className="text-rose-600 tabular-nums">{days}d behind</span>;
  return <span className="text-emerald-600 tabular-nums">{Math.abs(days)}d ahead</span>;
};

export const EtaGrid = ({ rows, stages, expanded, onToggle }) => (
  <div className="hidden md:block border border-zinc-200 rounded-sm overflow-auto max-h-[70vh] bg-white" data-testid="eta-grid">
    <table className="text-xs border-collapse min-w-max">
      <thead>
        <tr className="bg-zinc-100">
          <th className="sticky left-0 top-0 z-30 bg-zinc-100 border-b border-r border-zinc-200 px-2 py-2 text-left font-semibold text-zinc-600 whitespace-nowrap">Enquiry</th>
          {['Added', 'Current stage', 'Projected', 'Variance'].map(h => (
            <th key={h} className="sticky top-0 z-20 bg-zinc-100 border-b border-zinc-200 px-2 py-2 text-left font-semibold text-zinc-600 whitespace-nowrap">{h}</th>
          ))}
          {stages.map(s => (
            <th key={s.id} className="sticky top-0 z-20 bg-zinc-100 border-b border-l border-zinc-200 px-2 py-2 text-left font-semibold text-zinc-600 whitespace-nowrap" title={`Lead time ${s.lead_time_days}d`}>
              {s.name}
              <span className="block text-[10px] font-normal text-zinc-400">{s.lead_time_days}d</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(r => (
          <React.Fragment key={r.enquiry_id}>
            <tr className="hover:bg-amber-50/40 cursor-pointer border-b border-zinc-100" onClick={() => onToggle(r.enquiry_id)} data-testid={`eta-row-${r.enquiry_id}`}>
              <td className="sticky left-0 z-10 bg-white border-r border-zinc-200 px-2 py-1.5 whitespace-nowrap">
                <div className="flex items-center gap-2">
                  <div className="w-8 shrink-0" data-testid={`eta-image-${r.enquiry_id}`}><EnquiryThumbnail imagePath={r.image_path} /></div>
                  <div className="min-w-0">
                    <span className="font-semibold text-zinc-800">#{r.enquiry_number}</span>
                    <span className="block text-[10px] text-zinc-500 truncate max-w-[160px]">{r.customer_name || '—'} · {r.fabric_type || '—'}</span>
                  </div>
                </div>
              </td>
              <td className="px-2 py-1.5 whitespace-nowrap tabular-nums text-zinc-600">{fmtDate(r.add_date)}</td>
              <td className="px-2 py-1.5 whitespace-nowrap text-zinc-700">{r.current_stage_name}</td>
              <td className="px-2 py-1.5 whitespace-nowrap tabular-nums text-zinc-600">{fmtDate(r.projected_completion)}</td>
              <td className="px-2 py-1.5 whitespace-nowrap"><Variance days={r.variance_days} /></td>
              {stages.map(s => (
                <td key={s.id} className="px-2 py-1.5 border-l border-zinc-100 whitespace-nowrap" data-testid={`eta-cell-${r.enquiry_id}-${s.id}`}>
                  <EtaCell cell={r.cells[s.id]} />
                </td>
              ))}
            </tr>
            {expanded === r.enquiry_id && (
              <tr>
                <td colSpan={5 + stages.length} className="p-0"><EtaRowDetail row={r} stages={stages} /></td>
              </tr>
            )}
          </React.Fragment>
        ))}
      </tbody>
    </table>
  </div>
);

export const EtaMobileCards = ({ rows, stages, expanded, onToggle }) => (
  <div className="md:hidden space-y-2" data-testid="eta-mobile-cards">
    {rows.map(r => (
      <div key={r.enquiry_id} className="border border-zinc-200 rounded-sm bg-white" data-testid={`eta-card-${r.enquiry_id}`}>
        <div className="flex items-start gap-2 px-3 py-2">
        {r.image_path && <div className="pt-0.5" data-testid={`eta-card-image-${r.enquiry_id}`}><EnquiryThumbnail imagePath={r.image_path} /></div>}
        <button type="button" onClick={() => onToggle(r.enquiry_id)} className="flex-1 min-w-0 text-left">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-semibold text-sm text-zinc-800">#{r.enquiry_number}</span>
            <Variance days={r.variance_days} />
          </div>
          <div className="text-xs text-zinc-500 truncate">{r.customer_name || '—'} · {r.fabric_type || '—'}</div>
          <div className="text-[11px] text-zinc-500 mt-1">Now at <b className="text-zinc-700">{r.current_stage_name}</b> · projected {fmtDate(r.projected_completion)}</div>
        </button>
        </div>
        {expanded === r.enquiry_id ? (
          <EtaRowDetail row={r} stages={stages} />
        ) : (
          <div className="px-3 pb-2 flex flex-wrap gap-1">
            {r.stage_sequence.slice(0, 6).map(sid => <EtaCell key={sid} cell={r.cells[sid]} />)}
          </div>
        )}
      </div>
    ))}
  </div>
);
