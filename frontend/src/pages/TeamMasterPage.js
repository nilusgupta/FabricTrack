import React, { useCallback, useEffect, useState } from 'react';
import api from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Check, Edit2, Plus, Trash2, UsersRound, X } from 'lucide-react';
import { toast } from 'sonner';

const err = (e) => (typeof e.response?.data?.detail === 'string' ? e.response.data.detail : 'Failed');

const TeamRow = ({ t, onChanged }) => {
  const [edit, setEdit] = useState(null);
  const id = t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const save = async () => {
    try { await api.put(`/pp/team-master/${encodeURIComponent(t.name)}`, { name: edit }); toast.success('Team renamed'); setEdit(null); onChanged(); } catch (e) { toast.error(err(e)); }
  };
  const del = async () => {
    if (!window.confirm(`Delete team "${t.name}"?`)) return;
    try { await api.delete(`/pp/team-master/${encodeURIComponent(t.name)}`); toast.success('Team deleted'); onChanged(); } catch (e) { toast.error(err(e)); }
  };
  return (
    <div className="flex items-center gap-3 px-4 py-3 border-t border-zinc-100 first:border-0" data-testid={`team-row-${id}`}>
      {edit !== null ? (
        <>
          <Input value={edit} onChange={e => setEdit(e.target.value)} onKeyDown={e => e.key === 'Enter' && save()} className="h-8 max-w-xs" autoFocus data-testid={`team-edit-input-${id}`} />
          <Button size="sm" className="h-8 rounded-sm" onClick={save} data-testid={`team-save-${id}`}><Check className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" className="h-8 rounded-sm" onClick={() => setEdit(null)}><X className="w-4 h-4" /></Button>
        </>
      ) : (
        <>
          <span className="font-semibold text-zinc-900 flex-1" data-testid={`team-name-${id}`}>{t.name}</span>
          <span className="text-xs text-zinc-500 tabular-nums w-28">{t.enquiries} enquir{t.enquiries === 1 ? 'y' : 'ies'}</span>
          <Button size="sm" variant="ghost" className="h-8 rounded-sm" onClick={() => setEdit(t.name)} data-testid={`team-edit-${id}`}><Edit2 className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" className="h-8 rounded-sm text-rose-600" onClick={del} data-testid={`team-delete-${id}`}><Trash2 className="w-4 h-4" /></Button>
        </>
      )}
    </div>
  );
};

export default function TeamMasterPage() {
  const [teams, setTeams] = useState(null);
  const [name, setName] = useState('');
  const load = useCallback(() => api.get('/pp/team-master').then(r => setTeams(r.data)).catch(() => setTeams([])), []);
  useEffect(() => { load(); }, [load]);
  const add = async () => {
    if (!name.trim()) return;
    try { await api.post('/pp/team-master', { name }); toast.success('Team added'); setName(''); load(); } catch (e) { toast.error(err(e)); }
  };
  return (
    <div className="space-y-5 max-w-2xl" data-testid="team-master-page">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 flex items-center gap-2"><UsersRound className="w-6 h-6" /> Team Master</h1>
        <p className="text-sm text-zinc-500 mt-1">Each enquiry is marked with a team (one customer can work with several teams). The Team filter on the PPT Planner and PO list uses it. Renaming keeps enquiries in the team; a team still used by enquiries can't be deleted.</p>
      </div>
      <div className="flex gap-2">
        <Input placeholder="New team name" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} className="h-9 max-w-xs" data-testid="team-new-input" />
        <Button className="h-9 rounded-sm" onClick={add} disabled={!name.trim()} data-testid="team-add-btn"><Plus className="w-4 h-4 mr-1" /> Add team</Button>
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white" data-testid="team-list">
        {!teams ? <p className="p-4 text-sm text-zinc-400">Loading…</p> : !teams.length ? <p className="p-4 text-sm text-zinc-400">No teams yet.</p>
          : teams.map(t => <TeamRow key={t.name} t={t} onChanged={load} />)}
      </div>
    </div>
  );
}
