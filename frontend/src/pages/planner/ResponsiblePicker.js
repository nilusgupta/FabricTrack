import React from 'react';
import { Label } from '../../components/ui/label';

export const ResponsiblePicker = ({ users, value, onChange }) => {
  const toggle = (id) => onChange(value.includes(id) ? value.filter(v => v !== id) : [...value, id]);
  return (
    <div data-testid="machine-responsible-picker">
      <Label>Responsible people</Label>
      <p className="text-[11px] text-zinc-500">They see this line stage in their report and can be sent it on WhatsApp.</p>
      <div className="flex flex-wrap gap-1 mt-1 max-h-32 overflow-y-auto">
        {users.map(u => (
          <button key={u._id} type="button" title={u.email} onClick={() => toggle(u._id)} data-testid={`responsible-user-${u._id}`}
            className={`text-xs px-2 py-1 border rounded-sm transition-colors ${value.includes(u._id) ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'}`}>
            {u.name}{!u.whatsapp && value.includes(u._id) ? ' · no WhatsApp no.' : ''}
          </button>
        ))}
      </div>
    </div>
  );
};
