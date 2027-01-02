import React, { useEffect, useState } from 'react';
import { Download, Send } from 'lucide-react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { toast } from 'sonner';
import { fmtDay } from '../planner/plannerUtils';

const TH = 'px-3 py-2 text-left text-[10px] uppercase tracking-wide text-zinc-500 font-semibold';
const TD = 'px-3 py-2 text-xs';
const iso = (d) => d.toLocaleDateString('en-CA');
const SEL = 'h-8 border border-zinc-200 rounded-sm text-xs px-2 bg-white';

const ByParty = ({ rows, onPick, picked }) => (
  <div className="border border-zinc-200 rounded-sm bg-white overflow-x-auto" data-testid="send-by-party">
    <div className="px-3 py-2 text-sm font-semibold border-b border-zinc-100">By party</div>
    <table className="w-full">
      <thead className="bg-zinc-50"><tr>{['Party', 'WhatsApp', 'Sends', 'Designs', 'Last sent'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map(p => (
          <tr key={p.party} onClick={() => onPick(picked === p.party ? '' : p.party)} className={`border-t border-zinc-100 cursor-pointer hover:bg-zinc-50 ${picked === p.party ? 'bg-amber-50' : ''}`} data-testid={`send-party-${p.party}`}>
            <td className={`${TD} font-semibold`}>{p.party}</td><td className={`${TD} tabular-nums`}>{p.phone}</td>
            <td className={`${TD} tabular-nums`}>{p.sends}</td><td className={`${TD} tabular-nums`}>{p.designs}</td>
            <td className={`${TD} tabular-nums`}>{new Date(p.last).toLocaleString()}</td>
          </tr>
        ))}
        {!rows.length && <tr><td colSpan={5} className="px-3 py-4 text-xs text-zinc-400 text-center">Nothing sent in this period.</td></tr>}
      </tbody>
    </table>
  </div>
);

export default function SendHistoryReport() {
  const [start, setStart] = useState(iso(new Date(Date.now() - 29 * 86400000)));
  const [end, setEnd] = useState(iso(new Date()));
  const [party, setParty] = useState('');
  const [by, setBy] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const params = { start, end, party: party || undefined, by: by || undefined, q: q.trim() || undefined };
  useEffect(() => {
    const t = setTimeout(() => api.get('/label-tool/report', { params }).then(r => setData(r.data)).catch(() => setData({ rows: [], by_party: [], senders: [], total: 0 })), 250);
    return () => clearTimeout(t);
  }, [start, end, party, by, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const download = async () => {
    try {
      const res = await api.get('/label-tool/report/export', { params, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a'); a.href = url; a.download = `design-send-history-${start}-to-${end}.xlsx`; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch { toast.error('Download failed'); }
  };
  return (
    <div className="space-y-4" data-testid="send-history-report">
      <div className="flex flex-wrap items-center gap-2">
        <Send className="w-4 h-4 text-emerald-700" />
        <span className="text-sm font-semibold mr-2">Designs sent (Design Label)</span>
        <Input type="date" value={start} onChange={e => setStart(e.target.value)} className="h-8 w-36 text-xs" data-testid="send-start" />
        <span className="text-xs text-zinc-400">to</span>
        <Input type="date" value={end} onChange={e => setEnd(e.target.value)} className="h-8 w-36 text-xs" data-testid="send-end" />
        <select value={party} onChange={e => setParty(e.target.value)} className={SEL} data-testid="send-party-filter">
          <option value="">All parties</option>
          {(data?.by_party || []).map(p => <option key={p.party} value={p.party}>{p.party}</option>)}
          {party && !(data?.by_party || []).some(p => p.party === party) && <option value={party}>{party}</option>}
        </select>
        <select value={by} onChange={e => setBy(e.target.value)} className={SEL} data-testid="send-by-filter">
          <option value="">All senders</option>
          {(data?.senders || []).concat(by && !(data?.senders || []).includes(by) ? [by] : []).map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <Input placeholder="Search design…" value={q} onChange={e => setQ(e.target.value)} className="h-8 w-44 text-xs" data-testid="send-search" />
        <Button size="sm" variant="outline" className="h-8 rounded-sm ml-auto" onClick={download} data-testid="send-export-btn"><Download className="w-4 h-4 mr-1.5" /> Excel</Button>
      </div>
      {!data ? <p className="text-sm text-zinc-400">Loading…</p> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <ByParty rows={data.by_party} picked={party} onPick={setParty} />
          <div className="border border-zinc-200 rounded-sm bg-white overflow-x-auto" data-testid="send-rows">
            <div className="px-3 py-2 text-sm font-semibold border-b border-zinc-100">Every send <span className="font-normal text-zinc-500" data-testid="send-total">({data.total})</span></div>
            <div className="max-h-[60vh] overflow-y-auto">
              <table className="w-full">
                <thead className="bg-zinc-50 sticky top-0"><tr>{['Date', 'Party', 'Design', 'Sent by'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
                <tbody>
                  {data.rows.map(r => (
                    <tr key={r.id} className="border-t border-zinc-100">
                      <td className={`${TD} tabular-nums whitespace-nowrap`}>{fmtDay(r.date)} {r.time}</td>
                      <td className={TD}>{r.party || r.phone}</td>
                      <td className={`${TD} font-semibold`}>{r.design}</td>
                      <td className={TD}>{r.by || '—'}</td>
                    </tr>
                  ))}
                  {!data.rows.length && <tr><td colSpan={4} className="px-3 py-4 text-xs text-zinc-400 text-center">No sends match.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
