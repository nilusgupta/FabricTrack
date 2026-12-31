import { fmtDay } from './plannerUtils';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function printDailyPlan(day, machines) {
  const blocks = machines.map(m => `
    <h2>${esc(m.name)} <small>${esc(m.process)} · ${m.load} / ${m.daily_capacity} m</small></h2>
    <table><thead><tr><th>Job</th><th>Design</th><th>Customer</th><th>Fabric</th><th>CW</th><th>Stage</th><th>Plan m</th><th>Actual m</th><th>Status</th><th>Sign</th></tr></thead>
    <tbody>${m.items.length ? m.items.map(it => `<tr><td>${esc(it.job_no)}</td><td><b>${esc(it.design_no)}</b>${it.pushed_from ? ` <i>(pushed from ${esc(it.pushed_from)})</i>` : ''}</td><td>${esc(it.customer_name)}</td><td>${esc(it.fabric_type)}</td><td>${esc(it.colourways)}</td><td>${it.seq + 1}/${it.total_ops}</td><td>${it.metres}</td><td>${it.actual_metres || ''}</td><td>${esc(it.status.replace('_', ' '))}</td><td></td></tr>`).join('') : '<tr><td colspan="10">No jobs planned</td></tr>'}</tbody></table>`).join('');
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<html><head><title>Print plan ${day}</title><style>
    body{font-family:Arial,sans-serif;font-size:11px;margin:16px} h1{font-size:18px;margin:0 0 8px}
    h2{font-size:13px;margin:16px 0 4px} small{font-weight:normal;color:#555}
    table{width:100%;border-collapse:collapse} th,td{border:1px solid #999;padding:4px;text-align:left} th{background:#eee}
  </style></head><body><h1>Daily Print Plan — ${fmtDay(day)} ${day.slice(0, 4)}</h1>${blocks}</body></html>`);
  w.document.close();
  w.focus();
  w.print();
}
