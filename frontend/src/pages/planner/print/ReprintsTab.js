import React, { useCallback, useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Trash2 } from 'lucide-react';
import { TH, TD, SEL, Box, Empty, n0, dday } from './ui';
import { todayISO } from '../plannerUtils';
import { toast } from 'sonner';

const STAGES = ['Printing', 'Steaming', 'Washing', 'Stenter', 'Checking', 'Party'];
const RESP = ['Printing', 'Pretreatment', 'Processing', 'Design / file', 'Party', 'Other'];
const REASONS = ['Shade variation', 'Registration', 'Ink bleed', 'Nozzle lines', 'Fabric fault', 'Wrong file', 'Stains', 'Other'];

export default function ReprintsTab({ refreshKey, onChanged }) {
  const [rows, setRows] = useState([]);
  const [lots, setLots] = useState([]);
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [f, setF] = useState({ date: todayISO(), lot_id: '', meters: '', found_at: 'Checking', reason: '', responsibility: 'Printing', remarks: '' });
  const load = useCallback(async () => {
    const [r, l] = await Promise.all([api.get('/pp/reprints', { params: { month } }), api.get('/pp/lots', { params: { status: '' } })]);
    setRows(r.data); setLots(l.data);
  }, [month]);
  useEffect(() => { load(); }, [load, refreshKey]);
  const set = (k) => (e) => setF(p => ({ ...p, [k]: e.target.value }));
  const add = async (e) => {
    e.preventDefault();
    try { await api.post('/pp/reprints', { ...f, meters: Number(f.meters) }); toast.success('Reprint logged'); setF(p => ({ ...p, meters: '', remarks: '' })); load(); onChanged(); }
    catch (err) { toast.error(err.response?.data?.detail?.[0]?.msg || err.response?.data?.detail || 'Failed'); }
  };
  const del = async (r) => { await api.delete(`/pp/reprints/${r.id}`); load(); onChanged(); };
  const total = rows.reduce((s, r) => s + r.meters, 0);
  const byReason = Object.entries(rows.reduce((a, r) => ({ ...a, [r.reason || 'Not given']: (a[r.reason || 'Not given'] || 0) + r.meters }), {})).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-3" data-testid="reprints-tab">
      <form onSubmit={add} className="flex flex-wrap items-end gap-2 border border-zinc-200 bg-white rounded-sm p-3">
        <Input type="date" required value={f.date} onChange={set('date')} className="w-36 h-8" data-testid="reprint-date" />
        <select required value={f.lot_id} onChange={set('lot_id')} className={`${SEL} min-w-[180px]`} data-testid="reprint-lot"><option value="">Lot…</option>{lots.map(l => <option key={l.id} value={l.id}>{l.lot_no} · {l.party}</option>)}</select>
        <Input type="number" min="1" required placeholder="Metres" value={f.meters} onChange={set('meters')} className="w-24 h-8" data-testid="reprint-meters" />
        <select value={f.found_at} onChange={set('found_at')} className={SEL} data-testid="reprint-stage">{STAGES.map(s => <option key={s}>{s}</option>)}</select>
        <select value={f.reason} onChange={set('reason')} className={SEL} data-testid="reprint-reason"><option value="">Reason…</option>{REASONS.map(s => <option key={s}>{s}</option>)}</select>
        <select value={f.responsibility} onChange={set('responsibility')} className={SEL} data-testid="reprint-resp">{RESP.map(s => <option key={s}>{s}</option>)}</select>
        <Input placeholder="Remarks" value={f.remarks} onChange={set('remarks')} className="w-40 h-8" data-testid="reprint-remarks" />
        <Button size="sm" className="rounded-sm h-8" data-testid="reprint-add">Log reprint</Button>
      </form>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <Input type="month" value={month} onChange={e => setMonth(e.target.value)} className="w-40 h-8" data-testid="reprint-month" />
        <span className="text-zinc-600">Total <b className="tabular-nums">{n0(total)} m</b></span>
        {byReason.map(([k, v]) => <span key={k} className="px-2 py-0.5 bg-zinc-100 rounded-sm">{k}: <b className="tabular-nums">{n0(v)}</b></span>)}
      </div>
      <Box>
        <table className="w-full text-xs">
          <thead className="bg-zinc-50"><tr>{['Date', 'Lot', 'Party', 'Metres', 'Found at', 'Reason', 'Responsibility', 'Chargeable to party?', 'Remarks', 'Team', ''].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} className="border-t border-zinc-100" data-testid={`reprint-row-${r.id}`}>
                <td className={TD}>{dday(r.date)}</td><td className={`${TD} font-mono`}>{r.lot_no}</td><td className={TD}>{r.party}</td><td className={`${TD} tabular-nums font-semibold`}>{n0(r.meters)}</td>
                <td className={TD}>{r.found_at}</td><td className={TD}>{r.reason || '—'}</td><td className={TD}>{r.responsibility}</td>
                <td className={`${TD} font-semibold ${r.chargeable ? 'text-emerald-700' : 'text-zinc-500'}`}>{r.chargeable ? 'Yes' : 'No'}</td><td className={TD}>{r.remarks}</td><td className={TD}>{r.team || '—'}</td>
                <td className={TD}><button type="button" onClick={() => del(r)} className="text-zinc-400 hover:text-rose-600" data-testid={`reprint-delete-${r.id}`}><Trash2 className="w-3.5 h-3.5" /></button></td>
              </tr>
            ))}
            {!rows.length && <Empty cols={11} text="No reprints this month." />}
          </tbody>
        </table>
      </Box>
    </div>
  );
}
