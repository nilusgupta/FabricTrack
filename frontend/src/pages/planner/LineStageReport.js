import React, { useEffect, useMemo, useState } from 'react';
import api from '../../lib/api';
import { Input } from '../../components/ui/input';
import { fmtDay } from './plannerUtils';
import { LineStageCard } from './LineStageCard';
import { WhatsAppButton, waText, waNumber } from './WhatsAppButton';
import { PdfShareButton } from './LineStagePdf';

export default function LineStageReport() {
  const [day, setDay] = useState(new Date().toLocaleDateString('en-CA'));
  const [data, setData] = useState(null);
  const [users, setUsers] = useState([]);
  const [view, setView] = useState('stage');
  const [userId, setUserId] = useState('');

  useEffect(() => { api.get('/users').then(r => setUsers(r.data)).catch(() => {}); }, []);
  useEffect(() => { setData(null); api.get('/ppt/reports/line-stages', { params: { day } }).then(r => setData(r.data)).catch(() => setData({ machines: [] })); }, [day]);

  const byUser = useMemo(() => users.map(u => ({ user: u, stages: (data?.machines || []).filter(m => m.responsible_users.includes(u._id)) }))
    .filter(x => x.stages.length && (!userId || x.user._id === userId)), [users, data, userId]);
  const names = Object.fromEntries(users.map(u => [u._id, u.name]));

  return (
    <div className="space-y-4" data-testid="line-stage-report">
      <div className="flex flex-wrap items-end gap-3">
        <div><div className="text-[10px] uppercase tracking-wide text-zinc-500 mb-1">Report date</div>
          <Input type="date" value={day} onChange={e => setDay(e.target.value)} className="h-9 w-40" data-testid="line-report-date" /></div>
        <div className="flex border border-zinc-200 rounded-sm overflow-hidden">
          {[['stage', 'By line stage'], ['user', 'By person']].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setView(k)} data-testid={`line-report-view-${k}`}
              className={`text-xs px-3 h-9 transition-colors ${view === k ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-600 hover:bg-zinc-50'}`}>{l}</button>
          ))}
        </div>
        {view === 'user' && (
          <select value={userId} onChange={e => setUserId(e.target.value)} className="h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white" data-testid="line-report-user">
            <option value="">All responsible people</option>
            {users.map(u => <option key={u._id} value={u._id}>{u.name}</option>)}
          </select>
        )}
        <p className="text-xs text-zinc-500">Late = should have finished before {fmtDay(day)} · Upcoming = starts in the next 3 days</p>
      </div>
      {!data ? <p className="text-sm text-zinc-400">Loading…</p> : view === 'stage' ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.machines.map(m => <LineStageCard key={m.machine_id} stage={m} subtitle={`Responsible: ${m.responsible_users.map(id => names[id]).filter(Boolean).join(', ') || '— (set in PPT Setup → Line stages)'}`} />)}
        </div>
      ) : (
        <div className="space-y-5">
          {!byUser.length && <p className="text-sm text-zinc-400" data-testid="line-report-no-users">No responsible people set. Add them in PPT Setup → Line stages.</p>}
          {byUser.map(({ user, stages }) => (
            <div key={user._id} className="space-y-2 max-w-5xl" data-testid={`line-report-person-${user._id}`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-zinc-900">{user.name} <span className="text-xs font-normal text-zinc-500">· {stages.length} line stage(s)</span></h3>
                <div className="flex gap-2">
                  <PdfShareButton phone={waNumber(user.whatsapp)} name={user.name} day={data.date} stages={stages} testId={`line-report-pdf-${user._id}`} />
                  <WhatsAppButton phone={user.whatsapp} text={waText(user.name, data.date, stages)} testId={`line-report-wa-${user._id}`} label="Send as text" />
                </div>
              </div>
              <div className="grid gap-3 lg:grid-cols-2">{stages.map(m => <LineStageCard key={m.machine_id} stage={m} />)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
