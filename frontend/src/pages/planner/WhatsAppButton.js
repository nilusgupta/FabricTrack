import React from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { fmtDay } from './plannerUtils';
import { GROUPS } from './LineStageCard';

export const waNumber = (p) => {
  const d = (p || '').replace(/\D/g, '').replace(/^0+/, '');
  return d.length === 10 ? `91${d}` : d;
};

export const waText = (name, day, stages) => {
  const lines = [`*Line stage report – ${fmtDay(day)}*`, `For ${name}`];
  stages.forEach(s => {
    lines.push('', `*${s.machine_name}*`);
    GROUPS.forEach(([k, l]) => {
      if (!s[k].length) return;
      lines.push(`${l} (${s[k].length}):`);
      s[k].forEach(it => lines.push(`• ${it.enquiry_number ? `#${it.enquiry_number} ` : ''}${it.job_no} ${it.design_no} – ${it.customer_name || ''} – ${it.metres} m${it.done_date ? '' : ` – ${fmtDay(it.start)}`}`));
    });
    if (!GROUPS.some(([k]) => s[k].length)) lines.push('Nothing planned.');
  });
  return lines.join('\n');
};

export const WhatsAppButton = ({ phone, text, testId, label = 'Send on WhatsApp', allowNoNumber = false }) => {
  const num = waNumber(phone);
  const ok = num || allowNoNumber;
  return (
    <Button size="sm" variant="outline" className="rounded-sm text-emerald-700 border-emerald-200 hover:bg-emerald-50" disabled={!ok} data-testid={testId}
      title={num ? 'Opens WhatsApp with the message typed in' : allowNoNumber ? 'No number saved – pick the chat in WhatsApp' : 'Add a WhatsApp number for this user in Users'}
      onClick={() => window.open(`https://wa.me/${num}?text=${encodeURIComponent(typeof text === 'function' ? text() : text)}`, '_blank', 'noopener')}>
      <MessageCircle className="w-4 h-4 mr-1.5" /> {ok ? label : 'No WhatsApp number'}
    </Button>
  );
};
