import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import PlanBoard from './PlanBoard';
import DailyPlan from './DailyPlan';
import JobsList from './JobsList';
import PrintDashboard from './print/PrintDashboard';
import LotsTab from './print/LotsTab';
import DesignsTab from './print/DesignsTab';
import GroupsTab from './print/GroupsTab';
import PrintPlanTab from './print/PrintPlanTab';
import LineBalanceTab from './print/LineBalanceTab';

const TABS = [
  ['Plan', [['dashboard', 'Dashboard'], ['lots', 'Lot register'], ['designs', 'Design register'], ['groups', 'Print groups'], ['plan', 'Daily print plan']]],
  ['Line', [['board', 'Machine board'], ['daily', 'Machine day sheet'], ['jobs', 'Line jobs'], ['line', 'Line balance']]],
];
const MOVED_REPORTS = ['capacity', 'utilisation', 'actual', 'teams', 'parties', 'reprints'];
const MOVED_SETUP = ['machines', 'holidays', 'settings'];

export default function PlannerPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'dashboard';
  const [machines, setMachines] = useState([]);
  const [teams, setTeams] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadMachines = useCallback(async () => { setMachines((await api.get('/ppt/machines')).data); }, []);
  const loadTeams = useCallback(async () => { setTeams((await api.get('/pp/settings')).data.teams.map(t => t.name)); }, []);
  useEffect(() => { loadMachines(); loadTeams(); }, [loadMachines, loadTeams]);
  const bump = () => setRefreshKey(k => k + 1);
  const goTo = (t) => setParams({ tab: t }, { replace: true });
  if (MOVED_REPORTS.includes(tab)) return <Navigate to={`/reports?tab=ppt-${tab}`} replace />;
  if (MOVED_SETUP.includes(tab)) return <Navigate to={`/planner-setup?tab=${tab}`} replace />;

  return (
    <div className="space-y-5" data-testid="planner-page">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">PPT Planner</h1>
        <p className="text-sm text-zinc-500 mt-1">Lots → ready checks → print groups → daily print plan. Each print run flows on to steamer, washer and stenter by capacity.</p>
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
        <TabsContent value="dashboard"><PrintDashboard refreshKey={refreshKey} goTo={goTo} /></TabsContent>
        <TabsContent value="lots"><LotsTab isAdmin={isAdmin} teams={teams} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="designs"><DesignsTab machines={machines} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="groups"><GroupsTab refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="plan"><PrintPlanTab refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="line"><LineBalanceTab refreshKey={refreshKey} /></TabsContent>

        <TabsContent value="board"><PlanBoard machines={machines} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="daily"><DailyPlan machines={machines} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="jobs"><JobsList machines={machines} isAdmin={isAdmin} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
      </Tabs>
    </div>
  );
}
