import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
import { toast } from 'sonner';
import { fmtDay } from './plannerUtils';

export const DueDateField = ({ job, onSaved }) => {
  const [due, setDue] = useState(job.due_date || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDue(job.due_date || ''); }, [job.id, job.due_date]);
  const changed = due && due !== (job.due_date || '');

  const save = async () => {
    setBusy(true);
    try {
      await api.put(`/ppt/jobs/${job.id}`, { due_date: due });
      const r = await api.post(`/ppt/jobs/${job.id}/replan-backward`);
      if (r.data.plan_mode === 'backward') toast.success(`Due date ${fmtDay(due)} – re-planned, finishes ${fmtDay(r.data.projected_end)}`);
      else toast.warning(`Due date ${fmtDay(due)} saved – can't fit, planned from today, finishes ${fmtDay(r.data.projected_end)} (late)`);
      onSaved();
    } catch (e) { toast.error(e.response?.data?.detail || 'Failed'); onSaved(); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex items-end gap-2" data-testid="job-due-field">
      <div className="flex-1">
        <div className="text-zinc-400 uppercase tracking-wide text-[10px]">Due date</div>
        <Input type="date" value={due} onChange={e => setDue(e.target.value)} className="h-8 text-sm" data-testid="job-detail-due-input" />
      </div>
      <Button size="sm" variant="outline" className="rounded-sm h-8" disabled={!changed || busy} onClick={save} data-testid="job-detail-due-save">Save & re-plan</Button>
    </div>
  );
};
