import React, { useState } from 'react';
import api from '../../lib/api';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../../components/ui/sheet';
import { Button } from '../../components/ui/button';
import { RefreshCw, Trash2 } from 'lucide-react';
import { StatusPill } from './StatusPill';
import { OpDialog } from './OpDialog';
import { fmtDay, opRange } from './plannerUtils';
import EnquiryThumbnail from '../enquiries/EnquiryThumbnail';
import { toast } from 'sonner';
import { JobChangeHistory } from './JobChangeHistory';
import { LotNoField } from './LotNoField';
import { DueDateField } from './DueDateField';
import { ChangeRoute } from './ChangeRoute';

export const JobDetailSheet = ({ job, machines, isAdmin, onClose, onChanged }) => {
  const [open, setOpen] = useState(null);
  if (!job) return null;
  const byId = Object.fromEntries(machines.map(m => [m.id, m]));
  const isRun = job.source === 'print_run';

  const reschedule = async () => {
    try { const r = await api.post(`/ppt/jobs/${job.id}/reschedule`); toast.success(`Re-planned — finishes ${fmtDay(r.data.projected_end)}`); onChanged(); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
  };
  const replanBack = async () => {
    try {
      const r = await api.post(`/ppt/jobs/${job.id}/replan-backward`);
      if (r.data.plan_mode === 'backward') toast.success(`Re-planned back from delivery — finishes ${fmtDay(r.data.projected_end)}`);
      else toast.warning(`Can't fit before delivery — planned from today, finishes ${fmtDay(r.data.projected_end)} (late)`);
      onChanged();
    } catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
  };
  const remove = async () => {
    if (!window.confirm(`Delete ${job.job_no}?`)) return;
    await api.delete(`/ppt/jobs/${job.id}`); toast.success('Job deleted'); onClose(); onChanged();
  };
  const opItem = (op) => ({
    job_id: job.id, job_no: job.job_no, design_no: job.design_no, op_id: op.id, seq: op.seq, total_ops: job.ops.length,
    machine_id: op.machine_id, date: op.planned?.[0]?.date || '', metres: job.metres, job_metres: job.metres,
    status: op.status, actual_metres: op.actual_metres, remarks: op.remarks, done_date: op.done_date,
  });

  return (
    <Sheet open={!!job} onOpenChange={o => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto" data-testid="job-detail-sheet">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            {job.image_path && <EnquiryThumbnail imagePath={job.image_path} />}
            <span>{job.job_no} · {job.design_no}</span>
          </SheetTitle>
        </SheetHeader>
        <div className="mt-4 space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[['Customer', job.customer_name], ['Fabric', job.fabric_type], ['Metres', job.metres], ['Colourways', job.colourways],
              ['Start', fmtDay(job.start_date)], ['Due', fmtDay(job.due_date)], ['Projected end', fmtDay(job.projected_end)],
              ['Enquiry', job.enquiry_number ? `#${job.enquiry_number}` : '—']].map(([k, v]) => (
              <div key={k}><div className="text-zinc-400 uppercase tracking-wide text-[10px]">{k}</div><div className="text-zinc-800 font-medium">{v || '—'}</div></div>
            ))}
          </div>
          <LotNoField job={job} onSaved={onChanged} />
          {!isRun && job.status !== 'completed' && <DueDateField job={job} onSaved={onChanged} />}
          {!isRun && job.status !== 'completed' && <ChangeRoute job={job} onSaved={onChanged} />}
          <div className="flex items-center gap-2">
            <StatusPill status={job.status} job testId="job-detail-status" />
            {job.plan_mode === 'backward' && <span className="text-[10px] font-semibold text-sky-700 uppercase" data-testid="job-detail-backward">Planned back from delivery</span>}
            {job.plan_mode === 'backward_failed' && <span className="text-[10px] font-semibold text-amber-700 uppercase" data-testid="job-detail-backward-failed">Didn't fit before delivery – planned from today</span>}
            {job.is_late && <span className="text-[10px] font-semibold text-rose-600 uppercase" data-testid="job-detail-late">Late vs due date</span>}
          </div>
          <div className="space-y-1.5">
            {job.ops.map(op => (
              <button key={op.id} type="button" disabled={isRun && op.seq === 0} title={isRun && op.seq === 0 ? 'Enter printer actuals in the Daily print plan' : ''} onClick={() => setOpen(opItem(op))} data-testid={`job-op-${op.id}`}
                className="w-full flex items-center gap-3 border border-zinc-200 rounded-sm px-3 py-2 text-left hover:bg-zinc-50 transition-colors disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-zinc-50">
                <span className="w-5 h-5 grid place-items-center bg-zinc-900 text-white text-[10px] rounded-sm">{op.seq + 1}</span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-zinc-800 text-xs">{byId[op.machine_id]?.name || 'Machine'}</div>
                  <div className="text-[11px] text-zinc-500">{opRange(op)}{op.actual_metres ? ` · actual ${op.actual_metres} m` : ''}{op.remarks ? ` · ${op.remarks}` : ''}</div>
                </div>
                <StatusPill status={op.status} />
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="flex-1 rounded-sm" onClick={reschedule} data-testid="job-reschedule-btn"><RefreshCw className="w-4 h-4 mr-1.5" /> Re-plan {isRun ? 'later stages' : 'from today'}</Button>
            {!isRun && job.due_date && job.status !== 'completed' && (
              <Button variant="outline" className="flex-1 rounded-sm" onClick={replanBack} data-testid="job-replan-backward-btn"><RefreshCw className="w-4 h-4 mr-1.5 -scale-x-100" /> Re-plan back from delivery</Button>
            )}
            {isAdmin && !isRun && <Button variant="outline" className="rounded-sm text-rose-600" onClick={remove} data-testid="job-delete-btn"><Trash2 className="w-4 h-4" /></Button>}
          </div>
          <JobChangeHistory log={job.change_log} />
        </div>
        <OpDialog item={open} machines={machines} onClose={() => setOpen(null)} onSaved={onChanged} />
      </SheetContent>
    </Sheet>
  );
};
