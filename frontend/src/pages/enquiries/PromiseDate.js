import React, { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { toast } from 'sonner';
import { fmtDay } from '../planner/plannerUtils';

// Promised completion date for one stage; blank = planned from lead time. Locked after save except for admin.
export const PromiseDate = ({ enquiryId, stageId, promise, planned, onSaved, compact = false }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [val, setVal] = useState(promise?.date || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setVal(promise?.date || ''); }, [promise?.date]);
  const tid = `promise-${stageId}-${enquiryId}`;

  if (promise?.date && !isAdmin) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-zinc-600" data-testid={`${tid}-locked`} title={`Promised by ${promise.by_name || '—'}`}>
        <Lock className="w-3 h-3" /> Promised {fmtDay(promise.date)}{!compact && promise.by_name ? ` · ${promise.by_name}` : ''}
      </span>
    );
  }
  const changed = val !== (promise?.date || '');
  const save = async () => {
    if (!promise?.date && !window.confirm(`Promise ${fmtDay(val)} for this stage? Once saved only admin can change it.`)) return;
    setBusy(true);
    try { await api.put(`/enquiries/${enquiryId}/stage-promise`, { stage_id: stageId, date: val }); toast.success(val ? `Promised ${fmtDay(val)}` : 'Promise cleared'); onSaved?.(); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };
  return (
    <span className="inline-flex items-center gap-1" data-testid={tid}>
      {!compact && <span className="text-[10px] uppercase tracking-wide text-zinc-400">Promise</span>}
      <input type="date" value={val} onChange={e => setVal(e.target.value)} className="h-7 border border-zinc-200 rounded-sm text-[11px] px-1 bg-white"
        title={planned ? `Blank = planned ${fmtDay(planned)} from lead time` : 'Blank = planned from lead time'} data-testid={`${tid}-input`} />
      {changed && <button type="button" disabled={busy} onClick={save} className="h-7 px-2 text-[11px] rounded-sm bg-zinc-900 text-white hover:bg-zinc-700 transition-colors" data-testid={`${tid}-save`}>Save</button>}
      {!val && planned && <span className="text-[10px] text-zinc-400">planned {fmtDay(planned)}</span>}
    </span>
  );
};
