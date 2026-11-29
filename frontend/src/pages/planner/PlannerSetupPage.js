import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import MachinesTab from './MachinesTab';
import HolidaysTab from './HolidaysTab';
import SettingsTab from './print/SettingsTab';
import FabricStagesTab from './FabricStagesTab';

const TABS = [['machines', 'Line stages'], ['fabric-stages', 'Fabric line stages'], ['holidays', 'Holidays'], ['settings', 'Settings']];

export default function PlannerSetupPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'machines';
  const [machines, setMachines] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const loadMachines = useCallback(async () => { setMachines((await api.get('/ppt/machines')).data); }, []);
  const loadHolidays = useCallback(async () => { setHolidays((await api.get('/ppt/holidays')).data); }, []);
  useEffect(() => { loadMachines(); loadHolidays(); }, [loadMachines, loadHolidays]);

  if (user && !isAdmin) return <Navigate to="/planner" replace />;
  return (
    <div className="space-y-5" data-testid="planner-setup-page">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">PPT Setup</h1>
        <p className="text-sm text-zinc-500 mt-1">Line stages with capacity and lead time, factory holidays and planner settings.</p>
      </div>
      <Tabs value={tab} onValueChange={(t) => setParams({ tab: t }, { replace: true })}>
        <TabsList className="bg-zinc-100 border border-zinc-200 rounded-sm" data-testid="planner-setup-tabs">
          {TABS.map(([k, l]) => <TabsTrigger key={k} value={k} className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid={`planner-tab-${k}`}>{l}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="machines"><MachinesTab machines={machines} isAdmin={isAdmin} onChanged={loadMachines} /></TabsContent>
        <TabsContent value="fabric-stages"><FabricStagesTab machines={machines} isAdmin={isAdmin} /></TabsContent>
        <TabsContent value="holidays"><HolidaysTab holidays={holidays} machines={machines} isAdmin={isAdmin} onChanged={loadHolidays} /></TabsContent>
        <TabsContent value="settings"><SettingsTab isAdmin={isAdmin} onChanged={loadMachines} /></TabsContent>
      </Tabs>
    </div>
  );
}
