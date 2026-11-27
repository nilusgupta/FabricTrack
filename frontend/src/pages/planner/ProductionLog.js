import React, { useCallback, useEffect, useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Plus, X } from 'lucide-react';
import { fmtDay, todayISO } from './plannerUtils';
import { toast } from 'sonner';

// Day-wise actual output entries for one stage; total = stage actual metres.
export const ProductionLog = ({ jobId, opId, defaultDate, onChanged }) => {
  const [log, setLog] = useState([]);
  const [day, setDay] = useState(defaultDate || todayISO());
  const [metres, setMetres] = useState('');

  const load = useCallback(async () => {
    const r = await api.get(`/ppt/jobs/${jobId}`);
    setLog(r.data.ops.find(o => o.id === opId)?.actual_log || []);
  }, [jobId, opId]);
  useEffect(() => { load(); }, [load]);

  const add = async () => {
    if (!(Number(metres) > 0)) return;
    try {
      await api.put(`/ppt/jobs/${jobId}/ops/${opId}`, { log_date: day, log_metres: Number(metres) });
      setMetres(''); toast.success('Output logged'); load(); onChanged();
    } catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
  };
  const remove = async (entryId) => {
    try { await api.delete(`/ppt/jobs/${jobId}/ops/${opId}/log/${entryId}`); load(); onChanged(); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed to remove'); load(); }
  };
  const total = log.reduce((s, e) => s + e.metres, 0);

  return (
    <div className="space-y-2" data-testid="production-log">
      <div className="flex items-baseline justify-between">
        <Label className="text-xs uppercase tracking-wide text-zinc-500">Actual output</Label>
        <span className="text-xs tabular-nums text-zinc-700" data-testid="production-log-total">Total {Math.round(total * 100) / 100} m</span>
      </div>
      {log.length > 0 && (
        <div className="border border-zinc-200 rounded-sm divide-y divide-zinc-100 max-h-28 overflow-auto">
          {log.map((e, i) => (
            <div key={`${e.date}-${i}`} className="flex items-center gap-2 px-2 py-1 text-xs" data-testid={`production-log-entry-${i}`}>
              <span className="w-14 text-zinc-600">{fmtDay(e.date)}</span>
              <span className="flex-1 tabular-nums font-semibold text-zinc-800">{e.metres} m</span>
              <span className="text-[10px] text-zinc-400">{e.by}</span>
              <button type="button" onClick={() => remove(e.id)} className="text-zinc-400 hover:text-rose-600" data-testid={`production-log-delete-${i}`}><X className="w-3 h-3" /></button>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Input type="date" max={todayISO()} value={day} onChange={e => setDay(e.target.value)} className="h-9 w-36" data-testid="production-log-date" />
        <Input type="number" min="1" placeholder="Metres" value={metres} onChange={e => setMetres(e.target.value)} className="h-9" data-testid="production-log-metres" />
        <Button type="button" variant="outline" size="sm" className="h-9 rounded-sm" onClick={add} data-testid="production-log-add"><Plus className="w-4 h-4" /></Button>
      </div>
    </div>
  );
};
