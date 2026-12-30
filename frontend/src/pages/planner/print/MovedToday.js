import React, { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import api from '../../../lib/api';
import { fmtDay } from '../plannerUtils';
import EnquiryThumbnail from '../../enquiries/EnquiryThumbnail';

const TH = 'px-3 py-2 text-left text-[10px] uppercase tracking-wide text-zinc-500 font-semibold';
const TD = 'px-3 py-2 text-xs';

export const MovedToday = ({ team, refreshKey }) => {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get('/ppt/moved-today', { params: { team: team || undefined } }).then(r => setRows(r.data.moved)).catch(() => setRows([])); }, [team, refreshKey]);
  if (!rows) return null;
  return (
    <div className="border border-amber-200 rounded-sm bg-white" data-testid="moved-today">
      <div className="px-4 py-2.5 border-b border-amber-100 flex items-center gap-2 bg-amber-50/60">
        <CalendarClock className="w-4 h-4 text-amber-700" />
        <span className="text-sm font-semibold">Moved today</span>
        <span className="text-xs text-zinc-500" data-testid="moved-today-count">{rows.length} line job(s) pushed overnight – stage not marked done</span>
      </div>
      {!rows.length ? <p className="px-4 py-3 text-xs text-zinc-400" data-testid="moved-today-empty">Nothing was pushed today.</p> : (
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full">
            <thead className="bg-zinc-50 sticky top-0"><tr>{['Job', 'Design', 'Customer', 'Stage', 'Was planned', 'Moved to', 'End: old → new', 'Delivery'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((m, i) => (
                <tr key={`${m.job_id}-${i}`} className="border-t border-zinc-100" data-testid={`moved-row-${m.job_no}`}>
                  <td className={`${TD} font-semibold`}>{m.enquiry_number ? <span className="text-zinc-500 font-normal">#{m.enquiry_number} · </span> : null}{m.job_no}</td>
                  <td className={TD}><div className="flex items-center gap-2">{m.image_path && <EnquiryThumbnail imagePath={m.image_path} />}{m.design_no || '—'}</div></td>
                  <td className={`${TD} truncate max-w-[160px]`}>{m.customer_name || '—'}</td>
                  <td className={TD}>{m.stage}</td>
                  <td className={`${TD} tabular-nums text-zinc-500 line-through`}>{fmtDay(m.from)}</td>
                  <td className={`${TD} tabular-nums font-semibold`}>{fmtDay(m.to)}</td>
                  <td className={`${TD} tabular-nums`}>{m.old_end ? fmtDay(m.old_end) : '—'} → <b>{m.new_end ? fmtDay(m.new_end) : '—'}</b></td>
                  <td className={`${TD} tabular-nums ${m.is_late ? 'text-rose-600 font-semibold' : ''}`}>{m.due_date ? fmtDay(m.due_date) : '—'}{m.is_late ? ' · late' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
