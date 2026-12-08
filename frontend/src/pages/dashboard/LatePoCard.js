import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import api from '../../lib/api';
import { fmtDay } from '../planner/plannerUtils';

export const LatePoCard = () => {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get('/pp/pos', { params: { status: 'late' } }).then(r => setRows(r.data)).catch(() => setRows([])); }, []);
  if (!rows?.length) return null;
  return (
    <div className="border border-rose-300 bg-rose-50 rounded-sm p-4" data-testid="late-po-card">
      <div className="flex items-center justify-between gap-2 mb-2">
        <h2 className="flex items-center gap-2 font-semibold text-rose-800"><AlertTriangle className="w-4 h-4" /> {rows.length} late PO{rows.length > 1 ? 's' : ''}</h2>
        <Link to="/reports?tab=ppt-po-list" className="text-xs text-rose-700 underline" data-testid="late-po-see-all">See PO list</Link>
      </div>
      <ul className="divide-y divide-rose-200">
        {rows.slice(0, 8).map(r => (
          <li key={r.po_no} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-sm" data-testid={`late-po-${r.po_no}`}>
            <Link to={`/po/${encodeURIComponent(r.po_no)}`} className="font-semibold text-rose-900 underline">PO {r.po_no}</Link>
            <span className="text-rose-800 flex-1 min-w-0 truncate">{r.customer_name} · {r.quality} · {r.total_meters} m</span>
            <span className="text-xs tabular-nums text-rose-700">Delivery {fmtDay(r.delivery_date)} · ETA {r.eta_date ? fmtDay(r.eta_date) : '—'} · {r.jobs_done}/{r.jobs_total} done</span>
          </li>
        ))}
      </ul>
      {rows.length > 8 && <p className="text-xs text-rose-700 mt-1">+{rows.length - 8} more</p>}
    </div>
  );
};
