import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../lib/api';
import { n0 } from './ui';

const daysLate = (d) => (d.delivery_date ? Math.max(0, Math.round((Date.now() - new Date(`${d.delivery_date}T00:00:00`)) / 86400000)) : 0);
const slug = (s) => (s || 'none').toLowerCase().replace(/[^a-z0-9]+/g, '-');

const TeamCard = ({ name, open, late }) => {
  const worst = [...late].sort((a, b) => daysLate(b) - daysLate(a));
  return (
    <div className={`border rounded-sm bg-white p-3 ${late.length ? 'border-rose-200' : 'border-zinc-200'}`} data-testid={`team-late-${slug(name)}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold text-sm text-zinc-900 truncate">{name || 'No team'}</span>
        <span className="text-[11px] text-zinc-500 tabular-nums">{open} open</span>
      </div>
      <div className={`text-2xl font-bold tabular-nums ${late.length ? 'text-rose-600' : 'text-emerald-700'}`} data-testid={`team-late-count-${slug(name)}`}>
        {late.length}<span className="text-xs font-medium text-zinc-500 ml-1">late{late.length ? ` · ${n0(late.reduce((t, d) => t + (d.order_meters || 0), 0))} m` : ''}</span>
      </div>
      <ul className="mt-1 space-y-0.5">
        {worst.slice(0, 3).map(d => (
          <li key={d.id} className="text-[11px] flex gap-2 truncate">
            {d.enquiry_id ? <Link to={`/enquiries/${d.enquiry_id}`} className="font-semibold hover:underline truncate">{d.design_no}</Link> : <b className="truncate">{d.design_no}</b>}
            <span className="text-zinc-500 truncate">{d.party}</span>
            <span className="ml-auto text-rose-600 font-semibold shrink-0">{daysLate(d)}d</span>
          </li>
        ))}
        {worst.length > 3 && <li className="text-[11px] text-zinc-400">+{worst.length - 3} more</li>}
      </ul>
    </div>
  );
};

export const TeamLateSummary = ({ rows, team }) => {
  const [teams, setTeams] = useState([]);
  useEffect(() => { api.get('/pp/team-master').then(r => setTeams(r.data.map(t => t.name))).catch(() => {}); }, []);
  const known = new Set(teams);
  const keyOf = (d) => (known.has(d.team) ? d.team : '');
  const names = [...teams, ''].filter(n => !team || (team === '__none__' ? n === '' : n === team));
  const cards = names.map(n => ({ name: n, open: rows.filter(d => keyOf(d) === n), late: rows.filter(d => d.is_late && keyOf(d) === n) }))
    .filter(c => c.name || c.open.length);
  if (!cards.length) return null;
  return (
    <div className="space-y-2" data-testid="team-late-summary">
      <div className="text-sm font-semibold text-zinc-900">Late orders by team</div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.sort((a, b) => b.late.length - a.late.length).map(c => <TeamCard key={c.name || 'none'} name={c.name} open={c.open.length} late={c.late} />)}
      </div>
    </div>
  );
};
