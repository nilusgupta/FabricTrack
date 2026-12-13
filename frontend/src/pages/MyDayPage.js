import React, { useEffect, useState } from 'react';
import api from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { fmtDay } from './planner/plannerUtils';
import { CommitPanel } from './myday/CommitPanel';

export default function MyDayPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [who, setWho] = useState('');
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState(null);
  useEffect(() => { if (isAdmin) api.get('/users').then(r => setUsers(r.data.filter(u => u.is_active !== false))).catch(() => {}); }, [isAdmin]);

  return (
    <div className="space-y-5" data-testid="my-day-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">My Day Plan</h1>
          <p className="text-sm text-zinc-500">{meta ? `${fmtDay(meta.date)} · ${meta.user_name}` : ''} — enquiries waiting on your stage, by customer. Commit how many you'll finish today.</p>
        </div>
        {isAdmin && (
          <select value={who} onChange={e => setWho(e.target.value)} className="h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white" data-testid="myday-user">
            <option value="">My plan</option>
            {users.map(u => <option key={u._id} value={u._id}>{u.name}</option>)}
          </select>
        )}
      </div>
      <CommitPanel who={who} onMeta={setMeta} />
    </div>
  );
}
