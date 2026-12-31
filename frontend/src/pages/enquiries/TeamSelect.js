import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { Label } from '../../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';

export const TeamSelect = ({ value, onChange, testId }) => {
  const [teams, setTeams] = useState([]);
  useEffect(() => { api.get('/pp/team-master').then(r => setTeams(r.data.map(t => t.name))).catch(() => {}); }, []);
  return (
    <div className="space-y-2">
      <Label className="text-xs uppercase tracking-wide font-semibold text-zinc-500">Team *</Label>
      <Select value={value || ''} onValueChange={onChange}>
        <SelectTrigger data-testid={testId} className="border-zinc-200"><SelectValue placeholder="Select team" /></SelectTrigger>
        <SelectContent>{teams.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
};
