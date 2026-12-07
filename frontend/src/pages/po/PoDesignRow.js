import React from 'react';
import { Link } from 'react-router-dom';
import { fmtDay } from '../planner/plannerUtils';
import EnquiryThumbnail from '../enquiries/EnquiryThumbnail';

const TD = 'px-3 py-2 border-t border-zinc-100';

export const PoDesignRow = ({ d, delivery }) => {
  const j = d.job;
  const late = j && (j.is_late || (delivery && j.projected_end > delivery));
  return (
    <tr data-testid={`po-design-${d.id}`}>
      <td className={TD}>{d.image_path && <EnquiryThumbnail imagePath={d.image_path} />}</td>
      <td className={TD}>{d.enquiry_id ? <Link to={`/enquiries/${d.enquiry_id}`} className="underline">#{d.enquiry_number}</Link> : '—'}</td>
      <td className={`${TD} font-semibold text-zinc-800`}>{d.design_no}</td>
      <td className={TD}>{d.colourway || '—'}</td>
      <td className={`${TD} tabular-nums`}>{d.order_meters}</td>
      <td className={TD}>{j?.lot_no || '—'}</td>
      <td className={TD}>{j ? <Link to={`/planner?tab=jobs&job=${j.id}`} className="underline" data-testid={`po-job-link-${d.id}`}>{j.job_no}</Link> : <span className="text-zinc-400">No line job</span>}</td>
      <td className={`${TD} tabular-nums`}>{j ? `${j.ops_done}/${j.ops_total}` : '—'}</td>
      <td className={TD}>{j ? (j.status === 'completed' ? 'Completed' : j.current_stage || '—') : '—'}</td>
      <td className={`${TD} tabular-nums ${late ? 'text-rose-600 font-semibold' : ''}`}>{j?.projected_end ? fmtDay(j.projected_end) : '—'}{late ? ' · late' : ''}</td>
    </tr>
  );
};
