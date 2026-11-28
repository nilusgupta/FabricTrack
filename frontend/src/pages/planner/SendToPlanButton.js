import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { CalendarRange } from 'lucide-react';
import { LotDialog } from './print/LotDialog';
import { StatusPill } from './StatusPill';
import { Pill } from './print/ui';
import { todayISO } from './plannerUtils';

// Lots (current) and older PPT jobs (read-only) linked to an enquiry.
export const useEnquiryJobs = (enquiryId) => {
  const [jobs, setJobs] = useState([]);
  const [lots, setLots] = useState([]);
  const reload = useCallback(async () => {
    if (!enquiryId) return;
    const [j, l] = await Promise.all([
      api.get('/ppt/jobs', { params: { enquiry_id: enquiryId } }).catch(() => ({ data: [] })),
      api.get('/pp/lots', { params: { enquiry_id: enquiryId } }).catch(() => ({ data: [] })),
    ]);
    setJobs(j.data); setLots(l.data);
  }, [enquiryId]);
  useEffect(() => { reload(); }, [reload]);
  return { jobs, lots, reload };
};

export const SendToPlanButton = ({ enquiry, jobs, lots, onSaved }) => {
  const [open, setOpen] = useState(false);
  const prefill = useMemo(() => ({
    enquiry_id: enquiry.id, enquiry_number: enquiry.enquiry_number, party: enquiry.customer_name || '', quality: enquiry.fabric_type || '',
    meters_received: parseFloat(enquiry.quantity) > 0 ? String(parseFloat(enquiry.quantity)) : '', inward_date: todayISO(),
    remarks: enquiry.notes ? enquiry.notes.slice(0, 120) : '',
  }), [enquiry]);

  return (
    <>
      {lots.map(l => (
        <Link key={l.id} to={`/planner?tab=lots&lot=${l.id}`} data-testid={`enquiry-lot-${l.id}`}
          className="inline-flex items-center gap-1.5 border border-zinc-200 rounded-sm px-2 py-1 text-xs hover:bg-zinc-50 transition-colors">
          <span className="font-mono text-zinc-700">{l.lot_no}</span><Pill v={l.status} />
        </Link>
      ))}
      {jobs.map(j => (
        <Link key={j.id} to={`/planner?tab=jobs&job=${j.id}`} data-testid={`enquiry-ppt-job-${j.id}`}
          className="inline-flex items-center gap-1.5 border border-dashed border-zinc-200 rounded-sm px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-50">
          <span className="font-mono">{j.job_no}</span><StatusPill status={j.status} job />
        </Link>
      ))}
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} data-testid="send-to-plan-button" className="border-zinc-300">
        <CalendarRange className="w-3 h-3 mr-1" /> Send to print plan
      </Button>
      <LotDialog open={open} prefill={prefill} onClose={() => setOpen(false)} onSaved={onSaved} />
    </>
  );
};
