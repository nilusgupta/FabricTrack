import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import PlanBoard from './PlanBoard';
import DailyPlan from './DailyPlan';
import JobsList from './JobsList';
import DesignsTab from './print/DesignsTab';
import OrdersDashboard from './print/OrdersDashboard';

const TABS = [
  ['Orders', [['dashboard', 'Dashboard'], ['designs', 'Order list']]],
  ['Line', [['board', 'Machine board'], ['daily', 'Machine day sheet'], ['jobs', 'Line jobs']]],
];
const MOVED_REPORTS = ['utilisation', 'actual'];
const MOVED_SETUP = ['machines', 'holidays'];
const REMOVED = ['lots', 'groups', 'plan', 'line', 'capacity', 'teams', 'parties', 'reprints', 'settings'];

export default function PlannerPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'dashboard';
  const [machines, setMachines] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [teams, setTeams] = useState([]);
  const [team, setTeam] = useState(() => localStorage.getItem('ppt-team') || '');
  useEffect(() => { localStorage.setItem('ppt-team', team); }, [team]);
  useEffect(() => { api.get('/pp/settings').then(r => setTeams((r.data.teams || []).map(t => t.name))).catch(() => {}); }, []);

  const loadMachines = useCallback(async () => { setMachines((await api.get('/ppt/machines')).data); }, []);
  useEffect(() => { loadMachines(); }, [loadMachines]);
  const bump = () => setRefreshKey(k => k + 1);
  const goTo = (t) => setParams({ tab: t }, { replace: true });
  const tp = { team };
  if (REMOVED.includes(tab)) return <Navigate to="/planner?tab=designs" replace />;
  if (MOVED_REPORTS.includes(tab)) return <Navigate to={`/reports?tab=ppt-${tab}`} replace />;
  if (MOVED_SETUP.includes(tab)) return <Navigate to={`/planner-setup?tab=${tab}`} replace />;

  return (
    <div className="space-y-5" data-testid="planner-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">PPT Planner</h1>
        <p className="text-sm text-zinc-500 mt-1">PO okay on an enquiry adds orders; each order's line job is planned back from delivery and tracked stage by stage.</p>
      </div>
        <label className="flex items-center gap-2 text-xs text-zinc-500">Team
          <select value={team} onChange={e => setTeam(e.target.value)} className={`h-9 border rounded-sm text-sm px-2 bg-white ${team ? 'border-zinc-900 font-semibold text-zinc-900' : 'border-zinc-200'}`} data-testid="planner-team-filter">
            <option value="">All teams</option>
            {teams.map(t => <option key={t} value={t}>{t}</option>)}
            <option value="__none__">No team</option>
          </select>
        </label>
      </div>
      <Tabs value={tab} onValueChange={goTo}>
        <div className="overflow-x-auto -mx-1 px-1">
          <TabsList className="bg-zinc-100 border border-zinc-200 rounded-sm inline-flex min-w-max" data-testid="planner-tabs">
            {TABS.map(([group, items], gi) => (
              <React.Fragment key={group}>
                {gi > 0 && <span className="w-px h-5 bg-zinc-300 mx-1.5" />}
                <span className="text-[9px] uppercase tracking-widest text-zinc-400 px-1.5">{group}</span>
                {items.map(([k, l]) => <TabsTrigger key={k} value={k} className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid={`planner-tab-${k}`}>{l}</TabsTrigger>)}
              </React.Fragment>
            ))}
          </TabsList>
        </div>
        <TabsContent value="dashboard"><OrdersDashboard refreshKey={refreshKey} {...tp} /></TabsContent>
        <TabsContent value="designs"><DesignsTab machines={machines} refreshKey={refreshKey} onChanged={bump} {...tp} /></TabsContent>

        <TabsContent value="board"><PlanBoard machines={machines} refreshKey={refreshKey} onChanged={bump} {...tp} /></TabsContent>
        <TabsContent value="daily"><DailyPlan machines={machines} refreshKey={refreshKey} onChanged={bump} {...tp} /></TabsContent>
        <TabsContent value="jobs"><JobsList machines={machines} isAdmin={isAdmin} refreshKey={refreshKey} onChanged={bump} {...tp} /></TabsContent>
      </Tabs>
    </div>
  );
}
