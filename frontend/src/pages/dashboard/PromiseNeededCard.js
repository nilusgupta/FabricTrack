import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus } from 'lucide-react';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { fmtDay } from '../planner/plannerUtils';
import { PromiseDate } from '../enquiries/PromiseDate';

export const PromiseNeededCard = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [who, setWho] = useState('');
  const [users, setUsers] = useState([]);
  const [items, setItems] = useState(null);
  const [all, setAll] = useState(false);
  useEffect(() => { if (isAdmin) api.get('/users').then(r => setUsers(r.data.filter(u => u.is_active !== false))).catch(() => {}); }, [isAdmin]);
  const load = useCallback(() => api.get('/reports/stage-eta/promise-needed', { params: { user_id: who || undefined } }).then(r => setItems(r.data.items)).catch(() => setItems([])), [who]);
  useEffect(() => { load(); }, [load]);
  if (!items || (!items.length && !isAdmin)) return null;
  const shown = all ? items : items.slice(0, 8);

  return (
    <div className="border border-amber-300 bg-amber-50 rounded-sm p-4" data-testid="promise-needed-card">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h2 className="flex items-center gap-2 font-semibold text-amber-900"><CalendarPlus className="w-4 h-4" /> {items.length} stage{items.length === 1 ? '' : 's'} need a promised date</h2>
        {isAdmin && (
          <select value={who} onChange={e => setWho(e.target.value)} className="h-8 border border-amber-300 rounded-sm text-xs px-2 bg-white" data-testid="promise-needed-user">
            <option value="">My stages</option>
            <option value="all">Everyone</option>
            {users.map(u => <option key={u._id} value={u._id}>{u.name}</option>)}
          </select>
        )}
      </div>
      {!items.length ? <p className="text-xs text-amber-800" data-testid="promise-needed-empty">All current stages have a promised date.</p> : (
        <ul className="divide-y divide-amber-200">
          {shown.map(it => (
            <li key={`${it.enquiry_id}-${it.stage_id}`} className="py-1.5 flex flex-wrap items-center gap-2 text-sm" data-testid={`promise-needed-${it.enquiry_id}`}>
              <Link to={`/enquiries/${it.enquiry_id}`} className="font-semibold text-amber-900 underline">#{it.enquiry_number}</Link>
              <span className="text-amber-900 flex-1 min-w-[45%] truncate">{[it.stage_name, it.customer_name, it.fabric_type, who === 'all' ? (it.assigned_users.join(', ') || 'Unassigned') : ''].filter(Boolean).join(' · ')}</span>
              <span className={`text-xs tabular-nums ${it.overdue ? 'text-rose-700 font-semibold' : 'text-amber-800'}`}>planned {fmtDay(it.planned_eta)}</span>
              <PromiseDate compact enquiryId={it.enquiry_id} stageId={it.stage_id} promise={null} planned={null} onSaved={load} />
            </li>
          ))}
        </ul>
      )}
      {items.length > 8 && <button type="button" onClick={() => setAll(a => !a)} className="text-xs text-amber-800 underline mt-1" data-testid="promise-needed-toggle">{all ? 'Show less' : `Show all ${items.length}`}</button>}
    </div>
  );
};
