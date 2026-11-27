export const OP_STATUS = {
  planned: { label: 'Planned', cls: 'bg-zinc-100 text-zinc-700 border-zinc-300' },
  in_progress: { label: 'Printing', cls: 'bg-sky-50 text-sky-800 border-sky-300' },
  done: { label: 'Done', cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  on_hold: { label: 'On hold', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
  rejected: { label: 'Rejected', cls: 'bg-rose-50 text-rose-800 border-rose-300' },
};

export const JOB_STATUS = {
  ...OP_STATUS,
  in_progress: { label: 'In progress', cls: OP_STATUS.in_progress.cls },
  completed: { label: 'Completed', cls: OP_STATUS.done.cls },
};

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const toISO = (d) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
export const todayISO = () => toISO(new Date());
export const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return toISO(d);
};
export const fmtDay = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—');
export const fmtDow = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short' });
export const isoWeekday = (iso) => (new Date(`${iso}T00:00:00`).getDay() + 6) % 7;

export const opRange = (op) => {
  const dates = (op.planned || []).map(p => p.date).sort();
  if (!dates.length) return '—';
  return dates[0] === dates[dates.length - 1] ? fmtDay(dates[0]) : `${fmtDay(dates[0])} → ${fmtDay(dates[dates.length - 1])}`;
};

export const loadTone = (pct) => {
  if (pct > 100) return 'bg-rose-500';
  if (pct >= 85) return 'bg-amber-500';
  return 'bg-emerald-500';
};
