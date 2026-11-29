import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../lib/api';
import { AlertTriangle } from 'lucide-react';
import { TH, TD, n0, dday } from './ui';

const startLabel = (n) => (n < 0 ? `${-n} day(s) overdue` : n === 0 ? 'today' : `in ${n} day(s)`);

export const GreyAlerts = ({ refreshKey }) => {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get('/pp/grey-alerts', { params: { days: 3 } }).then(r => setRows(r.data)); }, [refreshKey]);
  if (!rows) return null;
  return (
    <div className={`border rounded-sm bg-white ${rows.length ? 'border-orange-300' : 'border-zinc-200'}`} data-testid="grey-alerts">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-100">
        <AlertTriangle className={`w-4 h-4 ${rows.length ? 'text-orange-600' : 'text-zinc-300'}`} />
        <span className="text-sm font-semibold">Chase grey fabric</span>
        <span className="text-[11px] text-zinc-500">Awaiting-grey designs whose line job starts within 3 days</span>
        <span className="ml-auto text-xs font-bold tabular-nums" data-testid="grey-alerts-count">{rows.length}</span>
      </div>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-zinc-50"><tr>{['Starts', 'Design', 'Party', 'Quality', 'Metres', 'PO', 'Enquiry', 'Line job', 'Delivery'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.design_id} className="border-t border-zinc-100" data-testid={`grey-alert-${r.design_id}`}>
                  <td className={`${TD} font-semibold whitespace-nowrap ${r.days_to_start <= 0 ? 'text-rose-600' : 'text-orange-700'}`}>{dday(r.start_date)} · {startLabel(r.days_to_start)}</td>
                  <td className={`${TD} font-semibold`}>{r.design_no}{r.colourway ? ` · ${r.colourway}` : ''}</td>
                  <td className={TD}>{r.party || '—'}</td><td className={TD}>{r.quality || '—'}</td>
                  <td className={`${TD} tabular-nums`}>{n0(r.order_meters)}</td><td className={TD}>{r.po_no || '—'}</td>
                  <td className={TD}>{r.enquiry_id ? <Link to={`/enquiries/${r.enquiry_id}`} className="underline">#{r.enquiry_number}</Link> : '—'}</td>
                  <td className={`${TD} font-mono`}><Link to={`/planner?tab=jobs&job=${r.job_id}`} className="hover:underline">{r.job_no}</Link></td>
                  <td className={TD}>{dday(r.delivery_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="px-4 py-3 text-xs text-zinc-500" data-testid="grey-alerts-empty">No grey to chase – every awaiting-grey design starts later than 3 days.</p>}
    </div>
  );
};
