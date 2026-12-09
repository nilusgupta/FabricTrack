import { fmtDay } from '../planner/plannerUtils';

const stageOf = (d) => {
  const j = d.job;
  if (!j) return 'Planning';
  if (j.status === 'completed') return 'Ready';
  return j.current_stage ? `At ${j.current_stage} (${j.ops_done}/${j.ops_total} stages done)` : 'Planned';
};

export const poShareText = (po) => {
  const onTime = !po.is_late;
  const lines = [
    `Dear ${po.customer_name},`, '',
    `*Order status – PO ${po.po_no}*`,
    `${po.quality || ''}${po.width ? ` · ${po.width}"` : ''}${po.gsm ? ` · ${po.gsm} GSM` : ''} · ${po.total_meters} m`,
    `Delivery date: ${fmtDay(po.delivery_date)}`,
    `Expected ready: ${po.eta_date ? fmtDay(po.eta_date) : 'being planned'}${po.eta_date ? (onTime ? ' ✅ on time' : ' – we are working to bring this forward') : ''}`,
    '',
  ];
  po.designs.forEach(d => lines.push(`• ${d.design_no}${d.colourway ? ` (${d.colourway})` : ''} – ${d.order_meters} m – ${stageOf(d)}`));
  lines.push('', 'Thank you.');
  return lines.join('\n');
};
