import React, { useState } from 'react';
import api from '../../../lib/api';
import { toast } from 'sonner';

// Design waiting for grey fabric: pick the lot once it arrives.
export const SetLotCell = ({ design, onSaved }) => {
  const [lots, setLots] = useState(null);
  const load = () => {
    if (lots) return;
    api.get('/pp/lots', { params: { status: 'open' } }).then(r => {
      const party = (design.party || '').toLowerCase();
      setLots([...r.data].sort((a, b) => ((b.party || '').toLowerCase() === party) - ((a.party || '').toLowerCase() === party)));
    });
  };
  const pick = async (lotId) => {
    if (!lotId) return;
    try { await api.put(`/pp/designs/${design.id}`, { lot_id: lotId }); toast.success('Lot set'); onSaved(); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
  };
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[10px] font-semibold uppercase text-amber-700" data-testid={`design-awaiting-grey-${design.id}`}>Awaiting grey</span>
      <select value="" onFocus={load} onMouseDown={load} onChange={e => pick(e.target.value)} data-testid={`design-set-lot-${design.id}`}
        className="h-7 border border-zinc-200 rounded-sm text-[11px] px-1 bg-white max-w-[140px]">
        <option value="">Set lot…</option>
        {(lots || []).map(l => <option key={l.id} value={l.id}>{l.lot_no} · {l.party} · {l.quality}</option>)}
      </select>
    </div>
  );
};
