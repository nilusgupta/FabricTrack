export const EMPTY_FILTERS = {
  departments: [], customers: [], fabric_types: [], constructions: [],
  assigned_users: [], current_stages: [], statuses: [], delay_states: [],
  numbers: '', add_date_from: '', add_date_to: '',
  eta_from: '', eta_to: '', eta_stage_id: '',
  delayed_only: false, delayed_stage_id: '', overdue_min: '', overdue_max: '',
  include_closed: false,
};

export const ARRAY_KEYS = ['departments', 'customers', 'fabric_types', 'constructions', 'assigned_users', 'current_stages', 'statuses', 'delay_states'];

export const CELL_STYLES = {
  done_on_time: { chip: 'bg-emerald-50 text-emerald-700 border-emerald-200', label: 'Done on time' },
  done_late: { chip: 'bg-orange-50 text-orange-700 border-orange-200', label: 'Done late' },
  due_soon: { chip: 'bg-amber-50 text-amber-800 border-amber-200', label: 'Due soon' },
  overdue: { chip: 'bg-rose-50 text-rose-700 border-rose-200', label: 'Overdue' },
  upcoming: { chip: 'bg-zinc-50 text-zinc-500 border-zinc-200', label: 'Upcoming' },
};

export const DELAY_STATE_OPTIONS = [
  { value: 'on_track', label: 'On track' },
  { value: 'due_soon', label: 'Due soon' },
  { value: 'running_delayed', label: 'Running delayed' },
  { value: 'completed_late', label: 'Completed late' },
];

const iso = (d) => d.toISOString().split('T')[0];

export function presetRange(preset) {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const day = today.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const weekStart = new Date(today); weekStart.setDate(today.getDate() + mondayOffset);
  const weekEnd = new Date(weekStart); weekEnd.setDate(weekStart.getDate() + 6);
  if (preset === 'today') return { eta_from: iso(today), eta_to: iso(today) };
  if (preset === 'this_week') return { eta_from: iso(weekStart), eta_to: iso(weekEnd) };
  if (preset === 'next_week') {
    const s = new Date(weekStart); s.setDate(weekStart.getDate() + 7);
    const e = new Date(s); e.setDate(s.getDate() + 6);
    return { eta_from: iso(s), eta_to: iso(e) };
  }
  if (preset === 'this_month') {
    const s = new Date(today.getFullYear(), today.getMonth(), 1, 12);
    const e = new Date(today.getFullYear(), today.getMonth() + 1, 0, 12);
    return { eta_from: iso(s), eta_to: iso(e) };
  }
  return { eta_from: '', eta_to: '' };
}

export function toParams(filters) {
  const p = {};
  ARRAY_KEYS.forEach(k => { if (filters[k]?.length) p[k] = filters[k].join(','); });
  ['numbers', 'add_date_from', 'add_date_to', 'eta_from', 'eta_to', 'eta_stage_id', 'delayed_stage_id', 'overdue_min', 'overdue_max']
    .forEach(k => { if (filters[k] !== '' && filters[k] != null) p[k] = filters[k]; });
  if (filters.delayed_only) p.delayed_only = 'true';
  if (filters.include_closed) p.include_closed = 'true';
  return p;
}

export function fromParams(search) {
  const f = { ...EMPTY_FILTERS };
  ARRAY_KEYS.forEach(k => { const v = search.get(k); if (v) f[k] = v.split(',').filter(Boolean); });
  ['numbers', 'add_date_from', 'add_date_to', 'eta_from', 'eta_to', 'eta_stage_id', 'delayed_stage_id', 'overdue_min', 'overdue_max']
    .forEach(k => { const v = search.get(k); if (v) f[k] = v; });
  f.delayed_only = search.get('delayed_only') === 'true';
  f.include_closed = search.get('include_closed') === 'true';
  return f;
}

export function hasAnyFilter(filters) {
  return JSON.stringify(toParams(filters)) !== '{}';
}

export function describeChips(filters, maps) {
  const chips = [];
  const push = (key, label, value) => chips.push({ key, label, value });
  ARRAY_KEYS.forEach(k => {
    (filters[k] || []).forEach(v => push(k, maps[k]?.[v] || v, v));
  });
  if (filters.numbers) push('numbers', `No: ${filters.numbers}`, null);
  if (filters.add_date_from) push('add_date_from', `Added from ${filters.add_date_from}`, null);
  if (filters.add_date_to) push('add_date_to', `Added to ${filters.add_date_to}`, null);
  if (filters.eta_from) push('eta_from', `ETA from ${filters.eta_from}`, null);
  if (filters.eta_to) push('eta_to', `ETA to ${filters.eta_to}`, null);
  if (filters.eta_stage_id) push('eta_stage_id', `ETA stage: ${maps.stages?.[filters.eta_stage_id] || filters.eta_stage_id}`, null);
  if (filters.delayed_only) push('delayed_only', 'Running delayed', null);
  if (filters.delayed_stage_id) push('delayed_stage_id', `Delayed at: ${maps.stages?.[filters.delayed_stage_id] || filters.delayed_stage_id}`, null);
  if (filters.overdue_min !== '') push('overdue_min', `≥ ${filters.overdue_min}d late`, null);
  if (filters.overdue_max !== '') push('overdue_max', `≤ ${filters.overdue_max}d late`, null);
  if (filters.include_closed) push('include_closed', 'Include closed', null);
  return chips;
}
