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
import TemplatesTab from './TemplatesTab';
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

const PRINT_TABS = [['dashboard', 'Dashboard'], ['lots', 'Lot register'], ['designs', 'Design register'], ['groups', 'Print groups'], ['plan', 'Daily print plan'],
  ['ticket', 'Job ticket'], ['line', 'Line balance'], ['capacity', 'Capacity'], ['teams', 'Teams'], ['parties', 'Party pending'], ['reprints', 'Reprints'], ['settings', 'Settings']];
const MACHINE_TABS = [['board', 'Board'], ['daily', 'Daily plan'], ['jobs', 'Jobs'], ['utilisation', 'Utilisation'], ['actual', 'Plan vs actual'], ['machines', 'Machines'], ['routes', 'Routes'], ['holidays', 'Holidays']];

export default function PlannerPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'dashboard';
  const mode = MACHINE_TABS.some(([k]) => k === tab) ? 'machine' : 'print';
  const [machines, setMachines] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [teams, setTeams] = useState([]);
  const [ticketKey, setTicketKey] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const loadMachines = useCallback(async () => { setMachines((await api.get('/ppt/machines')).data); }, []);
  const loadTemplates = useCallback(async () => { setTemplates((await api.get('/ppt/templates')).data); }, []);
  const loadHolidays = useCallback(async () => { setHolidays((await api.get('/ppt/holidays')).data); }, []);
  const loadTeams = useCallback(async () => { setTeams((await api.get('/pp/settings')).data.teams.map(t => t.name)); }, []);
  useEffect(() => { loadMachines(); loadTemplates(); loadHolidays(); loadTeams(); }, [loadMachines, loadTemplates, loadHolidays, loadTeams]);
  const bump = () => setRefreshKey(k => k + 1);
  const goTo = (t) => setParams({ tab: t }, { replace: true });
  const openTicket = (key) => { setTicketKey(key); goTo('ticket'); };
  const tabs = mode === 'print' ? PRINT_TABS : MACHINE_TABS;

  return (
    <div className="space-y-5" data-testid="planner-page">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">PPT Planner</h1>
          <p className="text-sm text-zinc-500 mt-1">{mode === 'print' ? 'Printer-centred planning: lots → ready checks → print groups → daily print plan.' : 'Job stages across every machine with capacity, holidays and routes.'}</p>
        </div>
        <div className="ml-auto inline-flex border border-zinc-300 rounded-sm overflow-hidden text-sm" data-testid="planner-mode">
          {[['print', 'Print planning', 'dashboard'], ['machine', 'Machine planning', 'board']].map(([m, l, t]) => (
            <button key={m} type="button" onClick={() => goTo(t)} data-testid={`planner-mode-${m}`}
              className={`px-3 py-1.5 transition-colors ${mode === m ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-600 hover:bg-zinc-50'}`}>{l}</button>
          ))}
        </div>
      </div>
      <Tabs value={tab} onValueChange={goTo}>
        <div className="overflow-x-auto -mx-1 px-1">
          <TabsList className="bg-zinc-100 border border-zinc-200 rounded-sm inline-flex min-w-max" data-testid="planner-tabs">
            {tabs.map(([k, l]) => <TabsTrigger key={k} value={k} className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid={`planner-tab-${k}`}>{l}</TabsTrigger>)}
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
        <TabsContent value="jobs"><JobsList machines={machines} templates={templates} isAdmin={isAdmin} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="utilisation"><UtilisationTab refreshKey={refreshKey} /></TabsContent>
        <TabsContent value="actual"><PlanVsActualTab refreshKey={refreshKey} /></TabsContent>
        <TabsContent value="routes"><TemplatesTab templates={templates} machines={machines} isAdmin={isAdmin} onChanged={loadTemplates} /></TabsContent>
        <TabsContent value="holidays"><HolidaysTab holidays={holidays} machines={machines} isAdmin={isAdmin} onChanged={() => { loadHolidays(); bump(); }} /></TabsContent>
        <TabsContent value="machines"><MachinesTab machines={machines} isAdmin={isAdmin} onChanged={() => { loadMachines(); bump(); }} /></TabsContent>
      </Tabs>
    </div>
  );
}
