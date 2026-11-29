import React from 'react';

export const TH = 'text-left font-semibold px-2.5 py-2 whitespace-nowrap text-[11px] uppercase tracking-wide text-zinc-500';
export const TD = 'px-2.5 py-1.5 whitespace-nowrap';
export const SEL = 'h-8 border border-zinc-200 rounded-sm text-xs px-1.5 bg-white';

export const n0 = (v) => (v === null || v === undefined || v === '' ? '—' : Math.round(Number(v)).toLocaleString('en-IN'));
export const pct = (v) => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`);
export const dday = (iso) => (iso ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—');
export const hhmm = (iso) => (iso ? iso.slice(11, 16) : '—');
export const tomorrowISO = () => { const d = new Date(); d.setDate(d.getDate() + 1); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

const STATUS_CLS = {
  Ready: 'bg-emerald-50 text-emerald-800 border-emerald-300', Waiting: 'bg-amber-50 text-amber-800 border-amber-300',
  'Part printed': 'bg-sky-50 text-sky-800 border-sky-300', Printed: 'bg-zinc-900 text-white border-zinc-900',
  Dispatched: 'bg-zinc-100 text-zinc-500 border-zinc-300', 'Awaiting grey': 'bg-orange-50 text-orange-800 border-orange-300',
};
export const Pill = ({ v, testId }) => (
  <span data-testid={testId} className={`inline-flex px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide border rounded-sm ${STATUS_CLS[v] || 'bg-zinc-50 text-zinc-600 border-zinc-200'}`}>{v}</span>
);
const ALERT_CLS = { OVERDUE: 'text-rose-600', 'DUE SOON': 'text-amber-600', 'CHASE APPROVAL': 'text-violet-600' };
export const Alert = ({ v }) => (v ? <span className={`text-[10px] font-bold ${ALERT_CLS[v] || ''}`}>{v}</span> : null);

export const Kpi = ({ label, value, hint, tone = '', testId }) => (
  <div className="border border-zinc-200 bg-white rounded-sm p-4" data-testid={testId}>
    <div className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</div>
    <div className={`mt-1 text-2xl font-bold tabular-nums tracking-tight ${tone || 'text-zinc-900'}`}>{value}</div>
    {hint && <div className="mt-1 text-[11px] text-zinc-500 leading-snug">{hint}</div>}
  </div>
);

export const Box = ({ children, className = '' }) => <div className={`border border-zinc-200 rounded-sm bg-white overflow-x-auto ${className}`}>{children}</div>;
export const Empty = ({ cols, text }) => <tr><td colSpan={cols} className="px-3 py-10 text-center text-sm text-zinc-400">{text}</td></tr>;

export const printHtml = (title, html) => {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<html><head><title>${title}</title><style>body{font-family:Arial,sans-serif;font-size:11px;margin:16px}h1{font-size:16px;margin:0 0 6px}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #999;padding:4px;text-align:left}th{background:#eee}</style></head><body>${html}</body></html>`);
  w.document.close(); w.focus(); w.print();
};
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const LotEta = ({ l, testId }) => (
  <span className={`whitespace-nowrap ${l.eta_late ? 'text-rose-600 font-semibold' : 'text-zinc-800'}`} data-testid={testId}
    title={l.eta_unplanned ? `${l.eta_unplanned} pending design(s) without a line job` : l.eta_late ? 'After delivery date' : 'Last line-job stage end'}>
    {l.eta_date ? dday(l.eta_date) : '—'}{l.eta_unplanned > 0 && <span className="text-amber-600 font-normal"> +{l.eta_unplanned} unplanned</span>}
  </span>
);
