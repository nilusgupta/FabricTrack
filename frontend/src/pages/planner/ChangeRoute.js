import React, { useEffect, useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { toast } from 'sonner';
import { RoutePicker } from './RoutePicker';
import { fmtDay } from './plannerUtils';

export const ChangeRoute = ({ job, onSaved }) => {
  const [routes, setRoutes] = useState([]);
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/ppt/templates').then(r => setRoutes(r.data)).catch(() => {}); }, []);
  useEffect(() => { setPick(null); }, [job.id]);
  if (!routes.length) return null;
  const save = async () => {
    if (!window.confirm(`Switch ${job.job_no} to route "${pick.name}"? Done and running stages stay; the rest are replaced and re-planned from today.`)) return;
    setBusy(true);
    try { const { data } = await api.put(`/ppt/jobs/${job.id}/route`, { template_id: pick.id }); toast.success(`Route changed to ${pick.name} – finishes ${fmtDay(data.projected_end)}`); setPick(null); onSaved(); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-1" data-testid="job-route-field">
      <div className="text-zinc-400 uppercase tracking-wide text-[10px]">Route{job.route_name ? `: ${job.route_name}` : ''}</div>
      <div className="flex items-center gap-2">
        <RoutePicker templates={routes} fabric={job.fabric_type} value={pick?.id || ''} onChange={setPick} emptyLabel="Change route…" testId="job-route-select" className="h-8" />
        <Button size="sm" variant="outline" className="rounded-sm h-8" disabled={!pick || busy} onClick={save} data-testid="job-route-save">Apply</Button>
      </div>
    </div>
  );
};
