import React from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Printer, Check } from 'lucide-react';
import { StatusPill } from './StatusPill';
import { fmtDay, opRange } from './plannerUtils';
import { Pill, Alert, n0, LotEta } from './print/ui';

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

const CHECKS = [['PT', l => l.pt_done !== 'N'], ['Files', l => l.files_ok], ['Approval', l => l.sample_approved]];

const LotProgress = ({ l }) => {
  const done = l.meters_received ? Math.min(l.printed_meters / l.meters_received, 1) : 0;
  return (
    <div data-testid={`print-progress-lot-${l.id}`}>
      <div className="flex flex-wrap items-center gap-2 mb-2 text-xs">
        <Link to={`/planner?tab=lots&lot=${l.id}`} className="font-mono font-semibold text-zinc-900 hover:underline">{l.lot_no}</Link>
        <Pill v={l.status} /> <Alert v={l.alert} />
        <span className="text-zinc-500">{l.quality} · {l.width}in · {l.designs_count} designs</span>
        <span className="ml-auto text-zinc-500">{l.next_run_date ? <>Next print run <b className="text-zinc-800">{fmtDay(l.next_run_date)}</b> · </> : ''}Delivery <b className="text-zinc-800">{fmtDay(l.delivery_date)}</b> · ETA <b><LotEta l={l} testId={`print-progress-lot-eta-${l.id}`} /></b></span>
      </div>
      <div className="flex items-center gap-3">
        <div className="flex gap-1.5">
          {CHECKS.map(([k, ok]) => (
            <span key={k} className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-sm border ${ok(l) ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-zinc-50 border-zinc-200 text-zinc-400'}`}>
              {ok(l) && <Check className="w-3 h-3" />}{k}
            </span>
          ))}
        </div>
        <div className="flex-1">
          <div className="h-1.5 bg-zinc-100 rounded-full overflow-hidden"><div className="h-full bg-zinc-900" style={{ width: `${done * 100}%` }} /></div>
          <div className="text-[10px] text-zinc-500 tabular-nums mt-0.5">{n0(l.printed_meters)} / {n0(l.meters_received)} m printed · {n0(l.meters_dispatched)} m dispatched</div>
        </div>
      </div>
      {l.designs?.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          {l.designs.map(d => <span key={d.id} className="text-[10px] px-1.5 py-0.5 bg-zinc-50 border border-zinc-200 rounded-sm" title={`${d.printed_meters || 0} / ${d.order_meters} m`}>{d.design_no}{d.colourway ? ` · ${d.colourway}` : ''} <b>{d.status === 'Printed' ? '✓' : `${n0(d.balance)} m left`}</b></span>)}
        </div>
      )}
    </div>
  );
};

// Lots (current) and older PPT jobs (read-only) linked to an enquiry.
export const PrintProgressCard = ({ jobs, lots = [] }) => {
  if (!jobs.length && !lots.length) return null;
  return (
    <Card className="bg-white border-zinc-200 rounded-sm" data-testid="print-progress-card">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold flex items-center gap-2"><Printer className="w-4 h-4" /> Print progress</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {lots.map(l => <LotProgress key={l.id} l={l} />)}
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
