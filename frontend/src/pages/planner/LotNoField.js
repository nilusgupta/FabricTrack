import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
import { toast } from 'sonner';

export const LotNoField = ({ job, onSaved }) => {
  const [lot, setLot] = useState(job.lot_no || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setLot(job.lot_no || ''); }, [job.id, job.lot_no]);
  const changed = lot.trim() !== (job.lot_no || '');

  const save = async () => {
    setBusy(true);
    try { await api.put(`/ppt/jobs/${job.id}`, { lot_no: lot.trim() }); toast.success('Lot no. saved'); onSaved(); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex items-end gap-2" data-testid="job-lot-field">
      <div className="flex-1">
        <div className="text-zinc-400 uppercase tracking-wide text-[10px]">Lot no.</div>
        <Input value={lot} onChange={e => setLot(e.target.value)} onKeyDown={e => e.key === 'Enter' && changed && save()} placeholder="Enter lot number" className="h-8 text-sm" data-testid="job-detail-lot-input" />
      </div>
      <Button size="sm" variant="outline" className="rounded-sm h-8" disabled={!changed || busy} onClick={save} data-testid="job-detail-lot-save">Save</Button>
    </div>
  );
};
