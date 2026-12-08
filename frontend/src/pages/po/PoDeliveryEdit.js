import React, { useState } from 'react';
import api from '../../lib/api';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
import { toast } from 'sonner';
import { fmtDay } from '../planner/plannerUtils';

export const PoDeliveryEdit = ({ po, onSaved }) => {
  const [due, setDue] = useState(po.delivery_date || '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!window.confirm(`Change delivery of PO ${po.po_no} to ${fmtDay(due)} and re-plan all ${po.jobs_total} line job(s) back from it?`)) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/pp/po/${encodeURIComponent(po.po_no)}/delivery`, { delivery_date: due });
      if (data.late.length) toast.warning(`Delivery ${fmtDay(due)} – ${data.jobs.length} line job(s) re-planned; can't make it: ${data.late.join(', ')}`, { duration: 10000 });
      else toast.success(`Delivery ${fmtDay(due)} – ${data.jobs.length} line job(s) re-planned on time`);
      onSaved();
    } catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex items-end gap-2" data-testid="po-delivery-edit">
      <div><div className="text-[10px] uppercase tracking-wide text-zinc-400">Change delivery</div>
        <Input type="date" min={new Date().toLocaleDateString('en-CA')} value={due} onChange={e => setDue(e.target.value)} className="h-8 w-40 text-sm" data-testid="po-delivery-input" /></div>
      <Button size="sm" variant="outline" className="rounded-sm h-8" disabled={busy || !due || due === po.delivery_date} onClick={save} data-testid="po-delivery-save">Save & re-plan all</Button>
    </div>
  );
};
