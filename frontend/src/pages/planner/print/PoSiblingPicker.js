import React from 'react';
import { Label } from '../../../components/ui/label';

export const PoSiblingPicker = ({ enquiry, siblings, picked, onToggle }) => (
  <div className="border border-zinc-200 rounded-sm p-2 bg-zinc-50" data-testid="po-sibling-picker">
    <Label className="text-xs">Same PO for other enquiries</Label>
    <p className="text-[11px] text-zinc-500 mb-1">Open enquiries of {enquiry.customer_name || 'this customer'} with fabric {enquiry.fabric_type || '—'}.</p>
    {!siblings.length ? <p className="text-xs text-zinc-400" data-testid="po-sibling-none">No other open enquiries with the same customer and fabric type.</p> : (
      <div className="flex flex-wrap gap-1">
        {siblings.map(s => (
          <button key={s.id} type="button" onClick={() => onToggle(s)} data-testid={`po-sibling-${s.enquiry_number}`}
            className={`text-xs px-2 py-1 border rounded-sm transition-colors ${picked.includes(s.id) ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100'}`}>
            #{s.enquiry_number}{s.style_no ? ` · ${s.style_no}` : ''}
          </button>
        ))}
      </div>
    )}
  </div>
);
