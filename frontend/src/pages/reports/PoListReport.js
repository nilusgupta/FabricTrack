import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../lib/api';
import { Input } from '../../components/ui/input';
import { fmtDay } from '../planner/plannerUtils';
import { Button } from '../../components/ui/button';
import { Download } from 'lucide-react';
import { toast } from 'sonner';

const FILTERS = [['open', 'Open'], ['late', 'Late'], ['all', 'All']];
const TD = 'px-3 py-2 border-t border-zinc-100';

const Badge = ({ r }) => {
  if (!r.is_open) return <span className="text-[10px] font-semibold uppercase text-zinc-500">Completed</span>;
  if (r.is_late) return <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded-sm bg-rose-50 text-rose-700 border border-rose-200">Late</span>;
  return <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded-sm bg-emerald-50 text-emerald-700 border border-emerald-200">On time</span>;
};

export default function PoListReport() {
  const [status, setStatus] = useState('open');
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  const [team, setTeam] = useState(() => localStorage.getItem('ppt-team') || '');
  const [teams, setTeams] = useState([]);
  useEffect(() => { api.get('/pp/team-master').then(r => setTeams(r.data.map(t => t.name))).catch(() => {}); }, []);
  const params = { status, team: team || undefined };
  useEffect(() => { setRows(null); api.get('/pp/pos', { params: { status, team: team || undefined } }).then(r => setRows(r.data)).catch(() => setRows([])); }, [status, team]);
  const shown = (rows || []).filter(r => !q || `${r.po_no} ${r.customer_name} ${r.quality} ${r.enquiry_numbers.join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  const late = (rows || []).filter(r => r.is_late).length;
  const download = async () => {
    try {
      const res = await api.get('/pp/pos/export', { params, responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a'); a.href = url; a.download = `po-list-${status}.xlsx`; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(url); document.body.removeChild(a); }, 200);
    } catch { toast.error('Download failed'); }
  };

  return (
    <div className="space-y-3" data-testid="po-list-report">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setStatus(k)} data-testid={`po-list-filter-${k}`}
            className={`text-xs px-2.5 py-1 border rounded-sm transition-colors ${status === k ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'}`}>{l}</button>
        ))}
        <select value={team} onChange={e => setTeam(e.target.value)} className={`h-8 border rounded-sm text-xs px-2 bg-white ${team ? 'border-zinc-900 font-semibold' : 'border-zinc-200'}`} data-testid="po-list-team">
          <option value="">All teams</option>
          {teams.map(t => <option key={t} value={t}>{t}</option>)}
          <option value="__none__">No team</option>
        </select>
        <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search PO, customer, quality, enquiry #" className="h-8 w-72" data-testid="po-list-search" />
        {rows && <span className="text-xs text-zinc-500 ml-auto" data-testid="po-list-count">{shown.length} PO(s){late ? ` · ${late} late` : ''}</span>}
        <Button size="sm" variant="outline" className="rounded-sm h-8" onClick={download} data-testid="po-list-excel-btn"><Download className="w-4 h-4 mr-1" /> Excel</Button>
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-zinc-50 text-zinc-500 uppercase text-[10px] tracking-wide">
            <tr>{['PO', 'Customer', 'Team', 'Quality', 'Enquiries', 'Designs', 'Metres', 'Delivery', 'Overall ETA', 'Line jobs done', 'Status'].map(h => <th key={h} className="text-left px-3 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {!rows ? <tr><td colSpan={10} className={`${TD} text-zinc-400`}>Loading…</td></tr>
              : !shown.length ? <tr><td colSpan={10} className={`${TD} text-zinc-400`} data-testid="po-list-empty">No POs here.</td></tr>
                : shown.map(r => (
                  <tr key={r.po_no} className={r.is_late ? 'bg-rose-50/40' : ''} data-testid={`po-list-row-${r.po_no}`}>
                    <td className={TD}><Link to={`/po/${encodeURIComponent(r.po_no)}`} className="font-semibold underline" data-testid={`po-list-link-${r.po_no}`}>{r.po_no}</Link></td>
                    <td className={TD}>{r.customer_name || '—'}</td>
                    <td className={TD} data-testid={`po-team-${r.po_no}`}>{(r.teams || []).join(', ') || '—'}</td>
                    <td className={TD}>{r.quality || '—'}</td>
                    <td className={TD}>{r.enquiry_numbers.map(n => `#${n}`).join(', ') || '—'}</td>
                    <td className={`${TD} tabular-nums`}>{r.designs}</td>
                    <td className={`${TD} tabular-nums`}>{r.total_meters}</td>
                    <td className={`${TD} tabular-nums`}>{fmtDay(r.delivery_date)}{r.is_open && r.days_left !== null ? <span className="text-zinc-400"> · {r.days_left < 0 ? `${-r.days_left}d ago` : `${r.days_left}d left`}</span> : ''}</td>
                    <td className={`${TD} tabular-nums ${r.is_late ? 'text-rose-600 font-semibold' : ''}`}>{r.eta_date ? fmtDay(r.eta_date) : '—'}</td>
                    <td className={`${TD} tabular-nums`}>{r.jobs_done}/{r.jobs_total}</td>
                    <td className={TD}><Badge r={r} /></td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
