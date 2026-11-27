import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import { CalendarRange, ListChecks, Briefcase, Cog } from 'lucide-react';
import PlanBoard from './PlanBoard';
import DailyPlan from './DailyPlan';
import JobsList from './JobsList';
import MachinesTab from './MachinesTab';

const TABS = [['board', 'Board', CalendarRange], ['daily', 'Daily plan', ListChecks], ['jobs', 'Jobs', Briefcase], ['machines', 'Machines', Cog]];

export default function PlannerPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'board';
  const [machines, setMachines] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const loadMachines = useCallback(async () => {
    const r = await api.get('/ppt/machines');
    setMachines(r.data);
  }, []);
  useEffect(() => { loadMachines(); }, [loadMachines]);
  const bump = () => setRefreshKey(k => k + 1);

  return (
    <div className="space-y-6" data-testid="planner-page">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">PPT Planner</h1>
        <p className="text-sm text-zinc-500 mt-1">Production planning & tracking for digital printing — machines, capacity and job stages.</p>
      </div>
      <Tabs value={tab} onValueChange={v => setParams({ tab: v }, { replace: true })}>
        <TabsList className="bg-zinc-100 border border-zinc-200 rounded-sm" data-testid="planner-tabs">
          {TABS.map(([k, l, Icon]) => (
            <TabsTrigger key={k} value={k} className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid={`planner-tab-${k}`}>
              <Icon className="w-3.5 h-3.5 mr-1.5 hidden sm:block" /> {l}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="board"><PlanBoard machines={machines} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="daily"><DailyPlan machines={machines} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="jobs"><JobsList machines={machines} isAdmin={isAdmin} refreshKey={refreshKey} onChanged={bump} /></TabsContent>
        <TabsContent value="machines"><MachinesTab machines={machines} isAdmin={isAdmin} onChanged={() => { loadMachines(); bump(); }} /></TabsContent>
      </Tabs>
    </div>
  );
}
