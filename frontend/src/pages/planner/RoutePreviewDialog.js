import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { fmtDay } from './plannerUtils';

const TH = 'px-2 py-1.5 text-left text-[10px] uppercase tracking-wide text-zinc-500 font-semibold';
const TD = 'px-2 py-1.5 text-xs';

const shift = (m) => (m.old_end && m.new_end ? Math.round((new Date(m.new_end) - new Date(m.old_end)) / 86400000) : 0);

export const RoutePreviewDialog = ({ preview, name, busy, onConfirm, onClose }) => {
  if (!preview) return null;
  const { moves, newly_late: fresh, skipped } = preview;
  const blocked = skipped.filter(x => x.reason !== 'already on these stages');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl" data-testid="route-preview-dialog">
        <DialogHeader><DialogTitle>Save route "{name}"? {moves.length} line job(s) will be re-planned</DialogTitle></DialogHeader>
        {fresh.length > 0 && (
          <div className="flex gap-2 border border-rose-200 bg-rose-50 text-rose-800 rounded-sm px-3 py-2 text-xs" data-testid="route-preview-late-warning">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span><b>{fresh.length} job(s) will now miss their delivery date:</b> {fresh.map(m => `${m.job_no} (${m.days_late}d late)`).join(', ')}</span>
          </div>
        )}
        <div className="max-h-[50vh] overflow-y-auto border border-zinc-200 rounded-sm">
          <table className="w-full">
            <thead className="bg-zinc-50 sticky top-0"><tr>{['Job', 'Design', 'Customer', 'End now', 'New end', 'Delivery', ''].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
            <tbody>
              {moves.map(m => {
                const d = shift(m);
                return (
                  <tr key={m.job_id} className={`border-t border-zinc-100 ${m.late && !m.was_late ? 'bg-rose-50/60' : ''}`} data-testid={`route-preview-row-${m.job_no}`}>
                    <td className={`${TD} font-semibold`}>{m.job_no}</td>
                    <td className={TD}>{m.design_no || '—'}</td>
                    <td className={`${TD} truncate max-w-[140px]`}>{m.customer_name || '—'}</td>
                    <td className={`${TD} tabular-nums`}>{m.old_end ? fmtDay(m.old_end) : '—'}</td>
                    <td className={`${TD} tabular-nums font-semibold`}>{m.new_end ? fmtDay(m.new_end) : '—'}{d !== 0 && <span className={`ml-1 font-normal ${d > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{d > 0 ? `+${d}d` : `${d}d`}</span>}</td>
                    <td className={`${TD} tabular-nums`}>{m.due_date ? fmtDay(m.due_date) : '—'}</td>
                    <td className={TD}>{m.late ? <span className="text-rose-600 font-semibold">{m.was_late ? 'still late' : 'becomes late'}</span> : m.was_late ? <span className="text-emerald-700 font-semibold">back on time</span> : <span className="text-zinc-400">on time</span>}</td>
                  </tr>
                );
              })}
              {!moves.length && <tr><td colSpan={7} className="px-3 py-4 text-xs text-zinc-500 text-center">No open line jobs will move.</td></tr>}
            </tbody>
          </table>
        </div>
        {blocked.length > 0 && <p className="text-xs text-zinc-500">Not changed: {blocked.map(x => `${x.job_no} (${x.reason})`).join('; ')}</p>}
        <p className="text-[11px] text-zinc-400">Finished and running stages stay; the rest are re-planned forward from today.</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" className="rounded-sm" onClick={onClose} data-testid="route-preview-cancel">Cancel</Button>
          <Button className="rounded-sm" disabled={busy} onClick={onConfirm} data-testid="route-preview-confirm">{busy ? 'Saving…' : `Save and re-plan ${moves.length} job(s)`}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
