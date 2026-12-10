import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import api from '../../lib/api';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';
import { fmtDay } from '../planner/plannerUtils';
import EnquiryThumbnail from '../enquiries/EnquiryThumbnail';

const shift = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const GROUPS = [['carried', 'Carried forward', 'text-rose-600'], ['due', 'Due this day', 'text-amber-700'], ['done', 'Done this day', 'text-emerald-700']];

const Item = ({ it, kind }) => (
  <li className="flex items-center gap-2 py-1.5 border-t border-zinc-100 first:border-0 text-xs">
    {it.image_path ? <EnquiryThumbnail imagePath={it.image_path} /> : <span className="w-8" />}
    <Link to={`/enquiries/${it.enquiry_id}?returnTo=${encodeURIComponent("/reports?tab=daysheet")}`} className="min-w-0 flex-1 truncate hover:underline" data-testid={`eds-item-${kind}-${it.enquiry_id}`}>
      <b className="text-zinc-900">#{it.enquiry_number}</b> · {it.customer_name} · {it.fabric_type}{it.style_no ? ` · ${it.style_no}` : ''}
    </Link>
    <span className={`shrink-0 tabular-nums ${kind === 'carried' ? 'text-rose-600 font-semibold' : 'text-zinc-500'}`}>
      {kind === 'carried' ? `due ${fmtDay(it.eta)} · ${it.days_overdue}d late` : kind === 'done' ? (it.days_late ? `${it.days_late}d late` : 'on time') : it.department}
    </span>
  </li>
);

const StageCard = ({ g }) => (
  <div className="border border-zinc-200 rounded-sm bg-white p-3 break-inside-avoid" data-testid={`eds-stage-${g.stage_id}`}>
    <div className="flex items-baseline justify-between gap-2">
      <h4 className="font-semibold text-sm text-zinc-900">{g.stage_name}</h4>
      <span className="text-[11px] text-zinc-500">{g.carried.length + g.due.length} to do · {g.done.length} done</span>
    </div>
    {g.assigned_users.length > 0 && <p className="text-[11px] text-zinc-500">{g.assigned_users.join(', ')}</p>}
    {GROUPS.map(([k, l, cls]) => g[k].length > 0 && (
      <div key={k} className="mt-2" data-testid={`eds-${k}-${g.stage_id}`}>
        <div className={`text-[10px] font-semibold uppercase tracking-wide ${cls}`}>{l} ({g[k].length})</div>
        <ul>{g[k].map(it => <Item key={`${k}-${it.enquiry_id}`} it={it} kind={k} />)}</ul>
      </div>
    ))}
  </div>
);

export default function EnquiryDaySheet({ departments }) {
  const [day, setDay] = useState(new Date().toLocaleDateString('en-CA'));
  const [dept, setDept] = useState('');
  const [data, setData] = useState(null);
  useEffect(() => {
    setData(null);
    api.get('/reports/stage-eta/day-sheet', { params: { day, departments: dept || undefined } }).then(r => setData(r.data)).catch(() => setData({ stages: [] }));
  }, [day, dept]);
  const tot = (k) => (data?.stages || []).reduce((n, g) => n + g[k].length, 0);

  return (
    <div className="space-y-4" data-testid="enquiry-day-sheet">
      <div className="flex flex-wrap items-end gap-2 print:hidden">
        <Button size="sm" variant="outline" className="h-9 rounded-sm" onClick={() => setDay(d => shift(d, -1))} data-testid="eds-prev"><ChevronLeft className="w-4 h-4" /></Button>
        <Input type="date" value={day} onChange={e => e.target.value && setDay(e.target.value)} className="h-9 w-40" data-testid="eds-date" />
        <Button size="sm" variant="outline" className="h-9 rounded-sm" onClick={() => setDay(d => shift(d, 1))} data-testid="eds-next"><ChevronRight className="w-4 h-4" /></Button>
        <select value={dept} onChange={e => setDept(e.target.value)} className="h-9 border border-zinc-200 rounded-sm text-sm px-2 bg-white" data-testid="eds-dept">
          <option value="">All departments</option>
          {departments.map(d => <option key={d.id || d.name} value={d.name}>{d.name}</option>)}
        </select>
        <Button size="sm" variant="outline" className="h-9 rounded-sm" onClick={() => window.print()} data-testid="eds-print"><Printer className="w-4 h-4 mr-1" /> Print</Button>
        {data && <span className="text-xs text-zinc-500 ml-auto" data-testid="eds-summary">{fmtDay(data.date)} · {tot('carried')} carried forward · {tot('due')} due · {tot('done')} done</span>}
      </div>
      <p className="text-xs text-zinc-500 print:hidden">Each open enquiry appears at its current stage. Stages not done by their date stay on the sheet every day until done.</p>
      {!data ? <p className="text-sm text-zinc-400">Loading…</p> : !data.stages.length ? <p className="text-sm text-zinc-400" data-testid="eds-empty">Nothing due or pending for this day.</p> : (
        <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">{data.stages.map(g => <StageCard key={g.stage_id} g={g} />)}</div>
      )}
    </div>
  );
}
