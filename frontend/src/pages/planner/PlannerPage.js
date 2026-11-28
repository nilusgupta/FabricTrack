import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import PlanBoard from './PlanBoard';
import DailyPlan from './DailyPlan';
import JobsList from './JobsList';
import MachinesTab from './MachinesTab';
import UtilisationTab from './UtilisationTab';
import HolidaysTab from './HolidaysTab';
import PlanVsActualTab from './PlanVsActualTab';
import PrintDashboard from './print/PrintDashboard';
import LotsTab from './print/LotsTab';
import DesignsTab from './print/DesignsTab';
import GroupsTab from './print/GroupsTab';
import PrintPlanTab from './print/PrintPlanTab';
import JobTicketTab from './print/JobTicketTab';
import LineBalanceTab from './print/LineBalanceTab';
import CapacityTab from './print/CapacityTab';
import { TeamsTab, PartiesTab } from './print/TeamsPartiesTabs';
import ReprintsTab from './print/ReprintsTab';
import SettingsTab from './print/SettingsTab';

const TABS = [
  ['Plan', [['dashboard', 'Dashboard'], ['lots', 'Lot register'], ['designs', 'Design register'], ['groups', 'Print groups'], ['plan', 'Daily print plan'], ['ticket', 'Job ticket']]],
  ['Line', [['board', 'Machine board'], ['daily', 'Machine day sheet'], ['jobs', 'Line jobs'], ['line', 'Line balance']]],
  ['Reports', [['capacity', 'Capacity'], ['utilisation', 'Utilisation'], ['actual', 'Plan vs actual'], ['teams', 'Teams'], ['parties', 'Party pending'], ['reprints', 'Reprints']]],
  ['Setup', [['machines', 'Machines'], ['holidays', 'Holidays'], ['settings', 'Settings']]],
];

export default function PlannerPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'dashboard';
  const [machines, setMachines] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [teams, setTeams] = useState([]);
  const [ticketKey, setTicketKey] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const loadMachines = useCallback(async () => { setMachines((await api.get('/ppt/machines')).data); }, []);
  const loadHolidays = useCallback(async () => { setHolidays((await api.get('/ppt/holidays')).data); }, []);
  const loadTeams = useCallback(async () => { setTeams((await api.get('/pp/settings')).data.teams.map(t => t.name)); }, []);
  useEffect(() => { loadMachines(); loadHolidays(); loadTeams(); }, [loadMachines, loadHolidays, loadTeams]);
  const bump = () => setRefreshKey(k => k + 1);
  const goTo = (t) => setParams({ tab: t }, { replace: true });
  const openTicket = (key) => { setTicketKey(key); goTo('ticket'); };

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
        <TabsContent value="designs"><DesignsTab refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="groups"><GroupsTab refreshKey={refreshKey} onChanged={bump} openTicket={openTicket} /></TabsContent>
        <TabsContent value="plan"><PrintPlanTab refreshKey={refreshKey} onChanged={bump} openTicket={openTicket} /></TabsContent>
        <TabsContent value="ticket"><JobTicketTab groupKey={ticketKey} setGroupKey={setTicketKey} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="line"><LineBalanceTab refreshKey={refreshKey} /></TabsContent>
        <TabsContent value="capacity"><CapacityTab refreshKey={refreshKey} /></TabsContent>
        <TabsContent value="teams"><TeamsTab refreshKey={refreshKey} /></TabsContent>
        <TabsContent value="parties"><PartiesTab refreshKey={refreshKey} /></TabsContent>
        <TabsContent value="reprints"><ReprintsTab refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="settings"><SettingsTab isAdmin={isAdmin} onChanged={() => { loadTeams(); loadMachines(); bump(); }} /></TabsContent>

        <TabsContent value="board"><PlanBoard machines={machines} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="daily"><DailyPlan machines={machines} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="jobs"><JobsList machines={machines} isAdmin={isAdmin} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="utilisation"><UtilisationTab refreshKey={refreshKey} /></TabsContent>
        <TabsContent value="actual"><PlanVsActualTab refreshKey={refreshKey} /></TabsContent>
        <TabsContent value="holidays"><HolidaysTab holidays={holidays} machines={machines} isAdmin={isAdmin} onChanged={() => { loadHolidays(); bump(); }} /></TabsContent>
        <TabsContent value="machines"><MachinesTab machines={machines} isAdmin={isAdmin} onChanged={() => { loadMachines(); bump(); }} /></TabsContent>
      </Tabs>
    </div>
  );
}
