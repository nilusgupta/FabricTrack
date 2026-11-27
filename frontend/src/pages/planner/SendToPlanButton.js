import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { CalendarRange } from 'lucide-react';
import { JobFormDialog } from './JobFormDialog';
import { StatusPill } from './StatusPill';
import { fmtDay } from './plannerUtils';

// Creates a PPT print job pre-filled from an enquiry and lists jobs already linked to it.
export const useEnquiryJobs = (enquiryId) => {
  const [jobs, setJobs] = useState([]);
  const reload = useCallback(async () => {
    if (!enquiryId) return;
    try { setJobs((await api.get('/ppt/jobs', { params: { enquiry_id: enquiryId } })).data); } catch { setJobs([]); }
  }, [enquiryId]);
  useEffect(() => { reload(); }, [reload]);
  return { jobs, reload };
};

export const SendToPlanButton = ({ enquiry, jobs, onSaved }) => {
  const [open, setOpen] = useState(false);
  const [machines, setMachines] = useState([]);
  const [templates, setTemplates] = useState([]);

  const openDialog = async () => {
    const [m, t] = await Promise.all([api.get('/ppt/machines'), api.get('/ppt/templates')]);
    setMachines(m.data); setTemplates(t.data); setOpen(true);
  };

  const prefill = useMemo(() => ({
    enquiry_id: enquiry.id, enquiry_number: enquiry.enquiry_number, design_no: enquiry.style_no || `ENQ-${enquiry.enquiry_number}`,
    customer_name: enquiry.customer_name || '', fabric_type: enquiry.fabric_type || '',
    metres: parseFloat(enquiry.quantity) > 0 ? String(parseFloat(enquiry.quantity)) : '', remarks: enquiry.notes ? enquiry.notes.slice(0, 120) : '',
  }), [enquiry]);

  return (
    <>
      {jobs.map(j => (
        <Link key={j.id} to={`/planner?tab=jobs&job=${j.id}`} data-testid={`enquiry-ppt-job-${j.id}`}
          title={`Projected end ${fmtDay(j.projected_end)}`}
          className="inline-flex items-center gap-1.5 border border-zinc-200 rounded-sm px-2 py-1 text-xs hover:bg-zinc-50 transition-colors">
          <span className="font-mono text-zinc-700">{j.job_no}</span><StatusPill status={j.status} job />
        </Link>
      ))}
      <Button variant="outline" size="sm" onClick={openDialog} data-testid="send-to-plan-button" className="border-zinc-300">
        <CalendarRange className="w-3 h-3 mr-1" /> Send to print plan
      </Button>
      <JobFormDialog open={open} machines={machines} templates={templates} prefill={prefill} onClose={() => setOpen(false)} onSaved={onSaved} />
    </>
  );
};
