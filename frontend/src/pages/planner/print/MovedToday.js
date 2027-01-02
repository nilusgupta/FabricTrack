import React, { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import api from '../../../lib/api';
import { useAuth } from '../../../contexts/AuthContext';
import { Button } from '../../../components/ui/button';
import { toast } from 'sonner';
import { fmtDay } from '../plannerUtils';
import EnquiryThumbnail from '../../enquiries/EnquiryThumbnail';

const TH = 'px-3 py-2 text-left text-[10px] uppercase tracking-wide text-zinc-500 font-semibold';
const TD = 'px-3 py-2 text-xs';

export const MovedToday = ({ team, refreshKey }) => {
  const { user } = useAuth();
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => { api.get('/ppt/moved-today', { params: { team: team || undefined } }).then(r => setRows(r.data.moved)).catch(() => setRows([])); }, [team, refreshKey, tick]);
  const runNow = async () => {
    setBusy(true);
    try {
      const { data } = await api.post('/ppt/jobs/roll-forward');
      toast.success(`${data.moved.length} line job(s) re-planned from today`, {
        duration: 10000, description: data.stuck?.length ? `Not moved: ${data.stuck.map(x => `${x.job_no} (${x.reason})`).join('; ')}` : 'Nothing left on earlier days.',
      });
      setTick(t => t + 1);
    } catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };
  if (!rows) return null;
  const stuck = rows.filter(m => m.streak >= 3).length;
  return (
    <div className="border border-amber-200 rounded-sm bg-white" data-testid="moved-today">
      <div className="px-4 py-2.5 border-b border-amber-100 flex items-center gap-2 bg-amber-50/60">
        <CalendarClock className="w-4 h-4 text-amber-700" />
        <span className="text-sm font-semibold">Moved today</span>
        <span className="text-xs text-zinc-500" data-testid="moved-today-count">{rows.length} line job(s) pushed overnight and still not done</span>
        {user?.role === 'admin' && <Button size="sm" variant="outline" className="h-7 rounded-sm text-xs ml-auto" disabled={busy} onClick={runNow} data-testid="moved-today-run">{busy ? 'Re-planning…' : 'Re-plan overdue now'}</Button>}
        {stuck > 0 && <span className=" text-[11px] font-semibold text-white bg-rose-600 rounded-sm px-2 py-0.5" data-testid="moved-today-stuck">{stuck} stuck 3+ days</span>}
      </div>
      {!rows.length ? <p className="px-4 py-3 text-xs text-zinc-400" data-testid="moved-today-empty">Nothing pushed today is still waiting.</p> : (
        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full">
            <thead className="bg-zinc-50 sticky top-0"><tr>{['Job', 'Design', 'Customer', 'Stage', 'Was planned', 'Moved to', 'End: old → new', 'Delivery'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((m, i) => (
                <tr key={`${m.job_id}-${i}`} className={`border-t border-zinc-100 ${m.streak >= 3 ? 'bg-rose-50 border-l-4 border-l-rose-500' : ''}`} data-testid={`moved-row-${m.job_no}`}>
                  <td className={`${TD} font-semibold`}>{m.enquiry_number ? <span className="text-zinc-500 font-normal">#{m.enquiry_number} · </span> : null}{m.job_no}
                    {m.streak >= 2 && <span className={`ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-sm ${m.streak >= 3 ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-800'}`} data-testid={`moved-streak-${m.job_no}`} title="Pushed this many days in a row">{m.streak} days in a row</span>}</td>
                  <td className={TD}><div className="flex items-center gap-2">{m.image_path && <EnquiryThumbnail imagePath={m.image_path} />}{m.design_no || '—'}</div></td>
                  <td className={`${TD} truncate max-w-[160px]`}>{m.customer_name || '—'}</td>
                  <td className={TD}>{m.stage}</td>
                  <td className={`${TD} tabular-nums text-zinc-500 line-through`}>{fmtDay(m.from)}</td>
                  <td className={`${TD} tabular-nums font-semibold`}>{fmtDay(m.to)}</td>
                  <td className={`${TD} tabular-nums`}>{m.old_end ? fmtDay(m.old_end) : '—'} → <b>{m.new_end ? fmtDay(m.new_end) : '—'}</b></td>
                  <td className={`${TD} tabular-nums ${m.is_late ? 'text-rose-600 font-semibold' : ''}`}>{m.due_date ? fmtDay(m.due_date) : '—'}{m.is_late ? ' · late' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
