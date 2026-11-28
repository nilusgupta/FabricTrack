import React, { useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Input } from '../../../components/ui/input';
import { TH, TD, Box, Empty, n0, pct } from './ui';

export const TeamsTab = ({ refreshKey }) => {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [d, setD] = useState(null);
  useEffect(() => { api.get('/pp/teams', { params: { month } }).then(r => setD(r.data)); }, [month, refreshKey]);
  if (!d) return null;
  return (
    <div className="space-y-3" data-testid="teams-tab">
      <div className="flex items-center gap-2"><Input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} className="w-44 h-9" data-testid="teams-month" />
        <span className="text-xs text-zinc-500">Team comes from the customer master. Both teams' programmes are clubbed into one print plan.</span></div>
      <Box>
        <table className="w-full text-xs">
          <thead className="bg-zinc-50"><tr>{['Team', 'Ready to print m', 'Waiting m', 'Lots waiting approval', 'Overdue lots', 'Due in 2 days', 'Printed this month m', 'Share of printing', 'Fair share', 'Reprint m', 'Reprint %'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
          <tbody>
            {d.teams.map(t => {
              const behind = t.share < t.fair_share - 0.1 && t.ready_meters > 0;
              return (
                <tr key={t.team} className="border-t border-zinc-100" data-testid={`team-row-${t.team}`}>
                  <td className={`${TD} font-semibold`}>{t.team}</td><td className={`${TD} tabular-nums`}>{n0(t.ready_meters)}</td><td className={`${TD} tabular-nums`}>{n0(t.waiting_meters)}</td>
                  <td className={TD}>{t.lots_waiting_approval}</td><td className={`${TD} ${t.overdue_lots ? 'text-rose-600 font-bold' : ''}`}>{t.overdue_lots}</td><td className={TD}>{t.due_soon}</td>
                  <td className={`${TD} tabular-nums font-semibold`}>{n0(t.printed_month)}</td>
                  <td className={`${TD} tabular-nums ${behind ? 'text-rose-600 font-bold' : ''}`}>{pct(t.share)}</td><td className={`${TD} tabular-nums`}>{pct(t.fair_share)}</td>
                  <td className={`${TD} tabular-nums`}>{n0(t.reprint_month)}</td><td className={`${TD} tabular-nums ${t.reprint_pct > 0.03 ? 'text-rose-600' : ''}`}>{pct(t.reprint_pct)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Box>
      <p className="text-[11px] text-zinc-500">Share far below fair share while that team has ready metres = their work is being pushed back.</p>
    </div>
  );
};

export const PartiesTab = ({ refreshKey }) => {
  const [rows, setRows] = useState([]);
  useEffect(() => { api.get('/pp/parties').then(r => setRows(r.data)); }, [refreshKey]);
  return (
    <Box>
      <table className="w-full text-xs" data-testid="parties-tab">
        <thead className="bg-zinc-50"><tr>{['Party', 'Team', 'Open lots', 'Received m', 'Printed m', 'Balance to print', 'Dispatched m', 'Pending dispatch', 'Waiting approval', 'Overdue lots', 'Reprint m'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(p => (
            <tr key={p.party} className="border-t border-zinc-100" data-testid={`party-row-${p.party}`}>
              <td className={`${TD} font-semibold`}>{p.party}</td><td className={TD}>{p.team || '—'}</td><td className={TD}>{p.open_lots}</td>
              <td className={`${TD} tabular-nums`}>{n0(p.received)}</td><td className={`${TD} tabular-nums`}>{n0(p.printed)}</td><td className={`${TD} tabular-nums font-semibold`}>{n0(p.balance)}</td>
              <td className={`${TD} tabular-nums`}>{n0(p.dispatched)}</td><td className={`${TD} tabular-nums`}>{n0(p.pending_dispatch)}</td>
              <td className={TD}>{p.waiting_approval}</td><td className={`${TD} ${p.overdue ? 'text-rose-600 font-bold' : ''}`}>{p.overdue}</td><td className={`${TD} tabular-nums`}>{n0(p.reprint)}</td>
            </tr>
          ))}
          {!rows.length && <Empty cols={11} text="No lots yet." />}
        </tbody>
      </table>
    </Box>
  );
};
