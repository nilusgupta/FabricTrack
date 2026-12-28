import React, { useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { FileDown } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { toast } from 'sonner';
import { fmtDay } from './plannerUtils';
import { GROUPS } from './LineStageCard';

const COLORS = { late: [225, 29, 72], today: [180, 83, 9], upcoming: [3, 105, 161] };

export const buildLineStagePdf = (name, day, stages) => {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
  doc.text(`Line stage report – ${fmtDay(day)}`, 40, 44);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  doc.text(`For ${name}`, 40, 60);
  let y = 76;
  stages.forEach(s => {
    const body = [];
    GROUPS.forEach(([k, l]) => {
      if (!s[k].length) return;
      body.push([{ content: `${l} (${s[k].length})`, colSpan: 6, styles: { fontStyle: 'bold', textColor: COLORS[k], fillColor: [244, 244, 245] } }]);
      s[k].forEach(it => body.push([it.enquiry_number ? `#${it.enquiry_number}` : '', it.job_no, it.design_no, it.customer_name || '', `${it.metres} m`, `${fmtDay(it.start)}${it.end && it.end !== it.start ? ` – ${fmtDay(it.end)}` : ''}`]));
    });
    if (!body.length) body.push([{ content: 'Nothing planned around this day.', colSpan: 6 }]);
    autoTable(doc, {
      startY: y, head: [[{ content: s.machine_name, colSpan: 6, styles: { fontSize: 11 } }], ['Enq', 'Job', 'Design', 'Customer', 'Metres', 'Planned']],
      body, theme: 'grid', styles: { fontSize: 8, cellPadding: 3, overflow: 'linebreak' }, headStyles: { fillColor: [24, 24, 27] },
      columnStyles: { 0: { cellWidth: 42 }, 1: { cellWidth: 58 }, 4: { cellWidth: 52, halign: 'right' }, 5: { cellWidth: 78 } }, margin: { left: 40, right: 40 },
    });
    y = doc.lastAutoTable.finalY + 16;
  });
  return doc;
};

export const PdfShareButton = ({ name, day, stages, testId, phone }) => {
  const [busy, setBusy] = useState(false);
  const share = async () => {
    setBusy(true);
    try {
      const fileName = `Line-stages-${name.replace(/[^a-z0-9]+/gi, '-')}-${day}.pdf`;
      const doc = buildLineStagePdf(name, day, stages);
      const file = new File([doc.output('blob')], fileName, { type: 'application/pdf' });
      // Desktop share sheets (Mac/Windows) don't list WhatsApp, so only use them on phones.
      const mobile = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      if (mobile && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: fileName, text: `Line stage report – ${fmtDay(day)} – ${name}` });
      } else {
        doc.save(fileName);
        window.open(`https://web.whatsapp.com/${phone ? `send?phone=${phone}` : ''}`, '_blank', 'noopener');
        toast.success('PDF downloaded – drag it into the WhatsApp chat that just opened', { duration: 8000 });
      }
    } catch (e) {
      if (e?.name !== 'AbortError') toast.error('Could not create the PDF');
    } finally { setBusy(false); }
  };
  return (
    <Button size="sm" variant="outline" className="rounded-sm text-emerald-700 border-emerald-200 hover:bg-emerald-50" disabled={busy} onClick={share} data-testid={testId}
      title="On phone: opens the share sheet – pick WhatsApp. On computer: downloads the PDF and opens WhatsApp Web to attach it.">
      <FileDown className="w-4 h-4 mr-1.5" /> {busy ? 'Preparing…' : 'Share PDF on WhatsApp'}
    </Button>
  );
};
