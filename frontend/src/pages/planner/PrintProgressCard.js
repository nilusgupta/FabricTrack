import React from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Printer, Check } from 'lucide-react';
import { StatusPill } from './StatusPill';
import { fmtDay, opRange } from './plannerUtils';

const DOT = {
  planned: 'bg-white border-zinc-300 text-zinc-500',
  in_progress: 'bg-sky-500 border-sky-500 text-white animate-pulse',
  done: 'bg-emerald-500 border-emerald-500 text-white',
  on_hold: 'bg-amber-400 border-amber-400 text-white',
  rejected: 'bg-rose-500 border-rose-500 text-white',
};

const Step = ({ op, last, total }) => (
  <div className="flex-1 min-w-[120px] relative" data-testid={`print-progress-op-${op.id}`}>
    <div className="flex items-center">
      <span className={`w-6 h-6 shrink-0 rounded-full border-2 grid place-items-center text-[10px] font-bold ${DOT[op.status] || DOT.planned}`}>
        {op.status === 'done' ? <Check className="w-3 h-3" /> : op.seq + 1}
      </span>
      {!last && <span className={`h-0.5 flex-1 mx-1 ${op.status === 'done' ? 'bg-emerald-500' : 'bg-zinc-200'}`} />}
    </div>
    <div className="mt-1.5 pr-2">
      <div className="text-xs font-semibold text-zinc-800 truncate">{op.machine_name}</div>
      <div className="text-[10px] text-zinc-500">{opRange(op)}</div>
      {op.actual_metres > 0 && <div className="text-[10px] text-zinc-600 tabular-nums">{op.actual_metres} / {total} m</div>}
      {op.remarks && <div className="text-[10px] text-amber-700 truncate" title={op.remarks}>{op.remarks}</div>}
    </div>
  </div>
);

// Line jobs linked to an enquiry, with each stage's progress.
export const PrintProgressCard = ({ jobs }) => {
  if (!jobs.length) return null;
  return (
    <Card className="bg-white border-zinc-200 rounded-sm" data-testid="print-progress-card">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2"><Printer className="w-4 h-4" /> Stage progress</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {jobs.map(j => (
          <div key={j.id} data-testid={`print-progress-job-${j.id}`}>
            <div className="flex flex-wrap items-center gap-2 mb-3 text-xs">
              <Link to={`/planner?tab=jobs&job=${j.id}`} className="font-mono font-semibold text-zinc-900 underline-offset-2 hover:underline">{j.job_no}</Link>
              <StatusPill status={j.status} job />
              {j.is_late && <span className="text-[10px] font-bold uppercase text-rose-600" data-testid={`print-progress-late-${j.id}`}>Late</span>}
              <span className="text-zinc-500">{j.design_no} · {j.metres} m · {j.ops_done}/{j.ops.length} stages done</span>
              <span className="ml-auto text-zinc-500">Expected <b className={j.is_late ? 'text-rose-600' : 'text-zinc-800'}>{fmtDay(j.projected_end)}</b>{j.due_date ? ` · due ${fmtDay(j.due_date)}` : ''}</span>
            </div>
            <div className="flex overflow-x-auto pb-1">
              {j.ops.map((op, i) => <Step key={op.id} op={op} last={i === j.ops.length - 1} total={j.metres} />)}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
};
