import React from 'react';

const k = (s) => (s || '').trim().toLowerCase();
export const routeFits = (t, fabric) => !!fabric && (t.fabric_types || []).some(f => k(f) === k(fabric));

// Named line stage routes; the ones tagged for this fabric are listed first.
export const RoutePicker = ({ templates, fabric, value, onChange, required = false, emptyLabel = 'Pick a line stage route…', testId = 'route-select', className = '' }) => {
  const fit = templates.filter(t => routeFits(t, fabric));
  const other = templates.filter(t => !routeFits(t, fabric));
  const label = (t) => `${t.name}${t.fabric_types?.length ? ` — ${t.fabric_types.join(', ')}` : ''}`;
  return (
    <select required={required} value={value} onChange={e => onChange(templates.find(t => t.id === e.target.value) || null)} data-testid={testId}
      className={`w-full h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white ${className}`}>
      <option value="">{emptyLabel}</option>
      {fit.length > 0 && <optgroup label={`For ${fabric}`}>{fit.map(t => <option key={t.id} value={t.id}>{label(t)}</option>)}</optgroup>}
      {other.length > 0 && <optgroup label={fit.length ? 'Other routes' : 'Routes'}>{other.map(t => <option key={t.id} value={t.id}>{label(t)}</option>)}</optgroup>}
    </select>
  );
};
