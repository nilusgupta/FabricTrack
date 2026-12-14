import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../../lib/api';
import { Input } from '../../components/ui/input';
import { Plus, Search } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { JobFormDialog } from './JobFormDialog';
import { StatusPill } from './StatusPill';
import { JobDetailSheet } from './JobDetailSheet';
import { fmtDay } from './plannerUtils';
import EnquiryThumbnail from '../enquiries/EnquiryThumbnail';
import { ApplyDoneDatesButton } from './ApplyDoneDatesButton';

const FILTERS = [['', 'All'], ['planned', 'Planned'], ['in_progress', 'In progress'], ['on_hold', 'On hold'], ['rejected', 'Rejected'], ['late', 'Late'], ['completed', 'Completed']];

const Progress = ({ done, total }) => (
  <div className="flex items-center gap-2">
    <div className="flex gap-0.5">{Array.from({ length: total }).map((_, i) => <span key={i} className={`w-2.5 h-2.5 rounded-[2px] ${i < done ? 'bg-emerald-500' : 'bg-zinc-200'}`} />)}</div>
    <span className="text-[10px] text-zinc-500 tabular-nums">{done}/{total}</span>
  </div>
);

export default function JobsList({ machines, isAdmin, refreshKey, onChanged, team }) {
  const [jobs, setJobs] = useState([]);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [params] = useSearchParams();
  const [openId, setOpenId] = useState(params.get('job'));
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const r = await api.get('/ppt/jobs', { params: { status: status || undefined, search: search || undefined, team: team || undefined } });
    setJobs(r.data);
  }, [status, search, team]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load, refreshKey]);

  const openJob = jobs.find(j => j.id === openId) || null;
  return (
    <div className="space-y-3" data-testid="jobs-list">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-zinc-400" />
          <Input placeholder="Search job, enquiry #, design, lot, customer…" value={search} onChange={e => setSearch(e.target.value)} className="pl-8 h-9" data-testid="jobs-search" />
        </div>
        <div className="flex flex-wrap gap-1">
          {FILTERS.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setStatus(k)} data-testid={`jobs-filter-${k || 'all'}`}
              className={`text-xs px-2.5 py-1 border rounded-sm transition-colors ${status === k ? 'bg-zinc-900 text-white border-zinc-900' : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'}`}>{l}</button>
          ))}
        </div>
        <span className="text-xs text-zinc-500 ml-auto">PO okay creates line jobs automatically.</span>
        {isAdmin && <ApplyDoneDatesButton onDone={() => { load(); onChanged(); }} />}
        <Button size="sm" className="rounded-sm" onClick={() => setCreating(true)} disabled={!machines.length} data-testid="new-job-btn"><Plus className="w-4 h-4 mr-1" /> New line job</Button>
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-zinc-100 text-zinc-600">
            <tr>{['Job', 'Enquiry', 'Design', 'Customer / Fabric', 'Metres', 'Stages', 'Start', 'Due', 'Projected', 'Status'].map(h => <th key={h} className="text-left font-semibold px-3 py-2 whitespace-nowrap">{h}</th>)}</tr>
          </thead>
          <tbody>
            {jobs.map(j => (
              <tr key={j.id} onClick={() => setOpenId(j.id)} className="border-t border-zinc-100 hover:bg-amber-50/40 cursor-pointer" data-testid={`job-row-${j.id}`}>
                <td className="px-3 py-2 font-mono text-zinc-600 whitespace-nowrap">{j.job_no}</td>
                <td className="px-3 py-2 whitespace-nowrap" data-testid={`job-enquiry-${j.id}`}>{j.enquiry_id && j.enquiry_number
                  ? <Link to={`/enquiries/${j.enquiry_id}`} onClick={e => e.stopPropagation()} className="font-semibold underline underline-offset-2 text-zinc-800">#{j.enquiry_number}</Link>
                  : <span className="text-zinc-400">—</span>}</td>
                <td className="px-3 py-2"><div className="flex items-center gap-2">{j.image_path && <EnquiryThumbnail imagePath={j.image_path} />}<div><b className="text-zinc-800">{j.design_no}</b>{j.lot_no && <div className="text-[11px] text-zinc-500" data-testid={`job-lot-${j.id}`}>Lot {j.lot_no}</div>}</div>{j.priority === 'high' && <span className="text-[9px] font-bold text-rose-600 uppercase">High</span>}</div></td>
                <td className="px-3 py-2 text-zinc-600">{j.customer_name || '—'}<span className="block text-[10px] text-zinc-400">{j.fabric_type || '—'}</span></td>
                <td className="px-3 py-2 tabular-nums">{j.metres}</td>
                <td className="px-3 py-2"><Progress done={j.ops_done} total={j.ops.length} /></td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtDay(j.start_date)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtDay(j.due_date)}</td>
                <td className={`px-3 py-2 whitespace-nowrap ${j.is_late ? 'text-rose-600 font-semibold' : ''}`}>{fmtDay(j.projected_end)}</td>
                <td className="px-3 py-2"><StatusPill status={j.status} job testId={`job-status-${j.id}`} /></td>
              </tr>
            ))}
            {jobs.length === 0 && <tr><td colSpan={10} className="px-3 py-10 text-center text-zinc-400">{machines.length ? 'No line jobs yet — do PO okay on an enquiry or create a line job.' : 'Add machines first.'}</td></tr>}
          </tbody>
        </table>
      </div>
      <JobFormDialog open={creating} machines={machines} onClose={() => setCreating(false)} onSaved={() => { load(); onChanged(); }} />
      <JobDetailSheet job={openJob} machines={machines} isAdmin={isAdmin} onClose={() => setOpenId(null)} onChanged={() => { load(); onChanged(); }} />
    </div>
  );
}
