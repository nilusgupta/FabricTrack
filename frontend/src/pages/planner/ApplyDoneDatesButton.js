import React, { useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

export const ApplyDoneDatesButton = ({ onDone }) => {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!window.confirm('Give every stage marked done earlier its done date (last output entry or the day it was marked done) and re-plan the next stages from there?')) return;
    setBusy(true);
    try {
      const { data } = await api.post('/ppt/jobs/apply-done-dates');
      toast.success(data.jobs ? `${data.stages} done stage(s) dated, ${data.jobs} line job(s) re-planned` : 'All done stages already have their done date',
        data.jobs ? { description: data.job_nos.join(', '), duration: 10000 } : undefined);
      onDone();
    } catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };
  return (
    <Button size="sm" variant="outline" className="rounded-sm" disabled={busy} onClick={run} data-testid="apply-done-dates-btn">
      <RefreshCw className={`w-4 h-4 mr-1 ${busy ? 'animate-spin' : ''}`} /> Re-plan old done stages
    </Button>
  );
};
