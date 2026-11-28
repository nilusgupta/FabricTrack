import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../../lib/api';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { FileSpreadsheet, Plus, Search } from 'lucide-react';
import { ImportLotsDialog } from './ImportLotsDialog';
import { TH, TD, SEL, Box, Empty, Pill, Alert, n0, dday } from './ui';
import { LotDialog } from './LotDialog';
import { LotSheet } from './LotSheet';
import { toast } from 'sonner';

const FILTERS = [['open', 'Open'], ['alerts', 'Alerts'], ['Waiting', 'Waiting'], ['Ready', 'Ready'], ['Part printed', 'Part printed'], ['Printed', 'Printed'], ['Dispatched', 'Dispatched'], ['', 'All']];

const Check = ({ checked, onChange, testId }) => (
  <input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} onClick={e => e.stopPropagation()} data-testid={testId} className="w-4 h-4 accent-zinc-900 cursor-pointer" />
);

export default function LotsTab({ isAdmin, teams, refreshKey, onChanged }) {
  const [lots, setLots] = useState([]);
  const [status, setStatus] = useState(new URLSearchParams(window.location.search).get('lot') ? '' : 'open');
  const [team, setTeam] = useState('');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState({ open: false, lot: null });
  const [params] = useSearchParams();
  const [openId, setOpenId] = useState(params.get('lot'));
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    setLots((await api.get('/pp/lots', { params: { status: status || undefined, team: team || undefined, search: search || undefined } })).data);
  }, [status, team, search]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load, refreshKey]);

  const patch = async (lot, data) => {
    try { await api.patch(`/pp/lots/${lot.id}`, data); load(); onChanged(); } catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
  };
  const openLot = lots.find(l => l.id === openId) || null;

  return (
    <div className="space-y-3" data-testid="lots-tab">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-60"><Search className="w-4 h-4 absolute left-2.5 top-2.5 text-zinc-400" />
          <Input placeholder="Lot, party, quality…" value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9" data-testid="lots-search" /></div>
        <div className="flex flex-wrap gap-1">{FILTERS.map(([k, l]) => (
          <button key={l} type="button" onClick={() => setStatus(k)} data-testid={`lots-filter-${l.replace(' ', '-').toLowerCase()}`}
            className={`text-xs px-2.5 py-1 border rounded-sm ${status === k ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'}`}>{l}</button>))}</div>
        <select value={team} onChange={e => setTeam(e.target.value)} className={SEL} data-testid="lots-team-filter"><option value="">All teams</option>{teams.map(t => <option key={t}>{t}</option>)}</select>
        <Button size="sm" variant="outline" className="rounded-sm ml-auto" onClick={() => setImporting(true)} data-testid="import-lots-btn"><FileSpreadsheet className="w-4 h-4 mr-1" /> Import from Excel</Button>
        <Button size="sm" className="rounded-sm" onClick={() => setDialog({ open: true, lot: null })} data-testid="new-lot-btn"><Plus className="w-4 h-4 mr-1" /> New lot</Button>
      </div>
      <Box>
        <table className="w-full text-xs">
          <thead className="bg-zinc-50"><tr>{['Lot', 'Inward', 'Party', 'Quality', 'Width', 'Metres', 'Designs', 'Delivery', 'Pri', 'PT', 'Files', 'Approved', 'Ready?', 'Waiting for', 'Printed', 'Balance', 'Status', 'Alert', 'Team'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {lots.map(l => (
              <tr key={l.id} onClick={() => setOpenId(l.id)} className="border-t border-zinc-100 hover:bg-amber-50/40 cursor-pointer" data-testid={`lot-row-${l.id}`}>
                <td className={`${TD} font-mono font-semibold`}>{l.lot_no}</td><td className={TD}>{dday(l.inward_date)}</td>
                <td className={`${TD} max-w-[160px] truncate`}>{l.party}</td><td className={TD}>{l.quality}</td><td className={TD}>{l.width}</td>
                <td className={`${TD} tabular-nums`}>{n0(l.meters_received)}</td><td className={TD}>{l.designs_count}</td>
                <td className={TD}>{dday(l.delivery_date)}</td><td className={TD}>{l.priority === 'High' ? <b className="text-rose-600">High</b> : 'Normal'}</td>
                <td className={TD} onClick={e => e.stopPropagation()}>
                  <select value={l.pt_done} onChange={e => patch(l, { pt_done: e.target.value })} className={SEL} data-testid={`lot-pt-${l.id}`}><option value="N">N</option><option value="Y">Y</option><option value="Online">Online</option></select>
                </td>
                <td className={TD}><Check checked={l.files_ok} onChange={v => patch(l, { files_ok: v })} testId={`lot-files-${l.id}`} /></td>
                <td className={TD}><Check checked={l.sample_approved} onChange={v => patch(l, { sample_approved: v })} testId={`lot-approved-${l.id}`} /></td>
                <td className={`${TD} font-bold ${l.ready ? 'text-emerald-700' : 'text-zinc-400'}`} data-testid={`lot-ready-${l.id}`}>{l.ready ? 'READY' : 'NO'}</td>
                <td className={`${TD} text-amber-700`}>{l.waiting_for}</td>
                <td className={`${TD} tabular-nums`}>{n0(l.printed_meters)}</td><td className={`${TD} tabular-nums font-semibold`}>{n0(l.balance)}</td>
                <td className={TD}><Pill v={l.status} testId={`lot-status-${l.id}`} /></td><td className={TD}><Alert v={l.alert} /></td><td className={TD}>{l.team || '—'}</td>
              </tr>
            ))}
            {!lots.length && <Empty cols={19} text="No lots here. Add a lot when fabric arrives." />}
          </tbody>
        </table>
      </Box>
      <ImportLotsDialog open={importing} onClose={() => setImporting(false)} onDone={() => { load(); onChanged(); }} />
      <LotDialog open={dialog.open} lot={dialog.lot} onClose={() => setDialog({ open: false, lot: null })} onSaved={() => { load(); onChanged(); }} />
      <LotSheet lot={openLot} isAdmin={isAdmin} onClose={() => setOpenId(null)} onEdit={l => setDialog({ open: true, lot: l })} onChanged={() => { load(); onChanged(); }} />
    </div>
  );
}
