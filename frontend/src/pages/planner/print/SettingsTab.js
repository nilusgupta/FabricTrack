import React, { useEffect, useState } from 'react';
import api from '../../../lib/api';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import { toast } from 'sonner';

const FIELDS = [
  ['running_hours', 'Running hours per day', 1], ['efficiency', 'Running efficiency (0–1)', 0.01], ['reprint_allowance', 'Reprint allowance on printer (0–1)', 0.01],
  ['target_ready_days', 'Target days of approved work ready', 0.1], ['steam_wip_alert', 'Alert if waiting-for-steam above (m)', 100],
  ['approval_alert_days', 'Alert if a lot waits for approval more than (days)', 1], ['min_run_meters', 'Minimum metres worth a separate run', 100],
  ['fabric_change_min', 'Fabric change time (min)', 1], ['party_change_min', 'Party change, same fabric (min)', 1],
];

export default function SettingsTab({ isAdmin, onChanged }) {
  const [s, setS] = useState(null);
  useEffect(() => { api.get('/pp/settings').then(r => setS(r.data)); }, []);
  if (!s) return null;
  const save = async (e) => {
    e.preventDefault();
    const body = { ...s, teams: s.teams.map(t => ({ name: t.name, share: Number(t.share) })) };
    FIELDS.forEach(([k]) => { body[k] = Number(body[k]); });
    try { setS((await api.put('/pp/settings', body)).data); toast.success('Settings saved'); onChanged(); }
    catch (err) { toast.error(err.response?.data?.detail?.[0]?.msg || err.response?.data?.detail || 'Failed'); }
  };
  const setTeam = (i, k, v) => setS(p => ({ ...p, teams: p.teams.map((t, j) => (j === i ? { ...t, [k]: v } : k === 'share' ? { ...t, share: Math.round((1 - Number(v)) * 100) / 100 } : t)) }));
  return (
    <form onSubmit={save} className="max-w-3xl space-y-5" data-testid="pp-settings">
      <div className="grid sm:grid-cols-2 gap-3">
        {FIELDS.map(([k, l, step]) => (
          <div key={k}><Label className="text-xs">{l}</Label><Input type="number" step={step} disabled={!isAdmin} value={s[k]} onChange={e => setS({ ...s, [k]: e.target.value })} data-testid={`setting-${k}`} /></div>
        ))}
        <div><Label className="text-xs">Printing day starts at</Label><Input type="time" disabled={!isAdmin} value={s.day_start} onChange={e => setS({ ...s, day_start: e.target.value })} data-testid="setting-day_start" /></div>
      </div>
      <div>
        <div className="text-sm font-semibold mb-2">Order teams</div>
        <div className="grid sm:grid-cols-2 gap-3">
          {s.teams.map((t, i) => (
            <div key={i} className="grid grid-cols-[1fr_110px] gap-2 border border-zinc-200 rounded-sm p-2">
              <div><Label className="text-xs">Team {i + 1} name</Label><Input disabled={!isAdmin} value={t.name} onChange={e => setTeam(i, 'name', e.target.value)} data-testid={`setting-team-${i}-name`} /></div>
              <div><Label className="text-xs">Fair share</Label><Input type="number" step="0.05" min="0" max="1" disabled={!isAdmin} value={t.share} onChange={e => setTeam(i, 'share', e.target.value)} data-testid={`setting-team-${i}-share`} /></div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-zinc-500 mt-1">Set each customer's team in Customers. Renaming a team updates its customers.</p>
      </div>
      {isAdmin && <Button type="submit" className="rounded-sm" data-testid="settings-save">Save settings</Button>}
    </form>
  );
}
