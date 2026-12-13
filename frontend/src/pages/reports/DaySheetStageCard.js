import React from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { fmtDay } from '../planner/plannerUtils';
import EnquiryThumbnail from '../enquiries/EnquiryThumbnail';

export const slug = (s) => (s || 'none').toLowerCase().replace(/[^a-z0-9]+/g, '-');
const byCustomer = (items) => {
  const m = {};
  items.forEach(it => { (m[it.customer_name || ''] = m[it.customer_name || ''] || []).push(it); });
  return Object.entries(m).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
};

const Item = ({ it, done }) => (
  <li className="flex flex-wrap items-center gap-2 py-1.5 border-t border-zinc-100 first:border-0 text-xs">
    {it.image_path ? <EnquiryThumbnail imagePath={it.image_path} /> : <span className="w-8" />}
    <Link to={`/enquiries/${it.enquiry_id}?returnTo=${encodeURIComponent('/reports?tab=daysheet')}`} className="min-w-[55%] flex-1 truncate hover:underline" data-testid={`eds-item-${done ? 'done' : 'todo'}-${it.enquiry_id}`}>
      <b className="text-zinc-900">#{it.enquiry_number}</b> · {it.fabric_type}{it.style_no ? ` · ${it.style_no}` : ''}
    </Link>
    <span className={`shrink-0 tabular-nums ${it.days_overdue && !done ? 'text-rose-600 font-semibold' : 'text-zinc-500'}`}>
      {done ? (it.days_late ? `${it.days_late}d late` : 'on time') : it.days_overdue ? `due ${fmtDay(it.eta)} · ${it.days_overdue}d late` : 'due today'}
    </span>
  </li>
);

const CommitBox = ({ c, value, onChange, canEdit, id }) => {
  if (c?.locked && !canEdit) return <span className="inline-flex items-center gap-1 font-semibold text-zinc-800" data-testid={`eds-locked-${id}`}><Lock className="w-3 h-3" />{c.committed}</span>;
  return <input type="number" min={0} max={500} value={value ?? ''} onChange={e => onChange(e.target.value)} placeholder="0" title="How many will you complete today?"
    className="h-7 w-14 border border-zinc-300 rounded-sm px-1.5 text-xs tabular-nums bg-white" data-testid={`eds-commit-${id}`} />;
};

const CustomerHead = ({ cust, items, sid, commit }) => {
  const id = `${sid}-${slug(cust)}`;
  const c = commit?.get(sid, cust);
  const late = items.filter(i => i.days_overdue).length;
  return (
    <div className="flex flex-wrap items-center gap-2 bg-zinc-50 px-2 py-1 text-[11px]" data-testid={`eds-cust-${id}`}>
      <span className="font-semibold text-zinc-800 truncate flex-1 min-w-[40%]">{cust || '—'}</span>
      <span className="tabular-nums text-zinc-600">{items.length} pending{late ? <b className="text-rose-600"> · {late} late</b> : ''}</span>
      {commit && (commit.isAdmin || commit.canStage(sid)) && <>
        {c?.carried_in > 0 && <span className="text-amber-700 tabular-nums" title="Shortfall from your last commitment">+{c.carried_in} carried</span>}
        <span className="text-zinc-500">Today:</span>
        <CommitBox c={c} id={id} canEdit={commit.isAdmin} value={commit.vals[`${sid}|${cust}`]} onChange={v => commit.set(sid, cust, v)} />
        {c?.target > 0 && <span className={`tabular-nums font-semibold ${c.done_today >= c.target ? 'text-emerald-700' : 'text-zinc-600'}`} data-testid={`eds-progress-${id}`}>{c.done_today}/{c.target} done</span>}
      </>}
    </div>
  );
};

export const StageCard = ({ g, commit }) => {
  const todo = [...g.carried, ...g.due];
  return (
    <div className="border border-zinc-200 rounded-sm bg-white p-3 break-inside-avoid" data-testid={`eds-stage-${g.stage_id}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="font-semibold text-sm text-zinc-900">{g.stage_name}</h4>
        <span className="text-[11px] text-zinc-500">{todo.length} to do · {g.done.length} done</span>
      </div>
      {g.assigned_users.length > 0 && <p className="text-[11px] text-zinc-500">{g.assigned_users.join(', ')}</p>}
      {byCustomer(todo).map(([cust, items]) => (
        <div key={cust} className="mt-2">
          <CustomerHead cust={cust} items={items} sid={g.stage_id} commit={commit} />
          <ul className="pl-2">{items.map(it => <Item key={it.enquiry_id} it={it} />)}</ul>
        </div>
      ))}
      {g.done.length > 0 && (
        <div className="mt-3" data-testid={`eds-done-${g.stage_id}`}>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Done this day ({g.done.length})</div>
          <ul>{g.done.map(it => <Item key={`d-${it.enquiry_id}`} it={{ ...it, fabric_type: `${it.customer_name} · ${it.fabric_type}` }} done />)}</ul>
        </div>
      )}
    </div>
  );
};
