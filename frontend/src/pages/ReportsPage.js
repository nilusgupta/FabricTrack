import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../lib/api';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Filter, Users, Layers, Building2, ClipboardList, GanttChart, CalendarClock, Send } from 'lucide-react';
import GanttView from './GanttView';
import EnquiryReport from './reports/EnquiryReport';
import StageSummary from './reports/StageSummary';
import UserPerformance from './reports/UserPerformance';
import DepartmentReport from './reports/DepartmentReport';
import UserStagesReport from './reports/UserStagesReport';
import StageETAReport from './reports/StageETAReport';
import UtilisationTab from './planner/UtilisationTab';
import PlanVsActualTab from './planner/PlanVsActualTab';
import LineStageReport from './planner/LineStageReport';
import PoListReport from './reports/PoListReport';
import EnquiryDaySheet from './reports/EnquiryDaySheet';
import OnTimeReport from './reports/OnTimeReport';
import CommitmentsReport from './reports/CommitmentsReport';
import SendHistoryReport from './reports/SendHistoryReport';

const PPT_TABS = [['po-list', 'PO list'], ['line-stages', 'Line stages'], ['utilisation', 'Utilisation'], ['actual', 'Plan vs actual']];

export default function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'enquiries');
  const [stages, setStages] = useState([]);
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);

  useEffect(() => {
    Promise.all([api.get('/stages'), api.get('/users'), api.get('/departments')]).then(([sRes, uRes, dRes]) => {
      setStages(sRes.data);
      setUsers(uRes.data);
      setDepartments(dRes.data);
    });
  }, []);

  const stageMap = {};
  stages.forEach(s => { stageMap[s.id] = s; });
  const userMap = {};
  users.forEach(u => { userMap[u._id] = u; });

  return (
    <div className="space-y-6" data-testid="reports-page">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">Reports</h1>
        <p className="text-sm text-zinc-500 mt-1">Analytics and insights</p>
      </div>
      <Tabs value={activeTab} onValueChange={(v) => { setActiveTab(v); if (v !== 'eta') setSearchParams({ tab: v }, { replace: true }); }}>
        <div className="overflow-x-auto -mx-1 px-1">
          <TabsList className="bg-zinc-100 border border-zinc-200 rounded-sm inline-flex min-w-max" data-testid="report-tabs">
            <TabsTrigger value="enquiries" className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid="tab-enquiries"><Filter className="w-3 h-3 mr-1.5 hidden sm:block" /> Enquiries</TabsTrigger>
            <TabsTrigger value="stages" className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid="tab-stages"><Layers className="w-3 h-3 mr-1.5 hidden sm:block" /> Stages</TabsTrigger>
            <TabsTrigger value="users" className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid="tab-users"><Users className="w-3 h-3 mr-1.5 hidden sm:block" /> Users</TabsTrigger>
            <TabsTrigger value="departments" className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid="tab-departments"><Building2 className="w-3 h-3 mr-1.5 hidden sm:block" /> Dept</TabsTrigger>
            <TabsTrigger value="pending" className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid="tab-pending"><ClipboardList className="w-3 h-3 mr-1.5 hidden sm:block" /> User Stages</TabsTrigger>
            <TabsTrigger value="eta" className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid="tab-eta"><CalendarClock className="w-3 h-3 mr-1.5 hidden sm:block" /> Stage ETA</TabsTrigger>
            <TabsTrigger value="daysheet" className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid="tab-daysheet"><CalendarClock className="w-3 h-3 mr-1.5 hidden sm:block" /> Day sheet</TabsTrigger>
            <TabsTrigger value="ontime" className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid="tab-ontime"><CalendarClock className="w-3 h-3 mr-1.5 hidden sm:block" /> On-time</TabsTrigger>
            <TabsTrigger value="commitments" className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid="tab-commitments"><CalendarClock className="w-3 h-3 mr-1.5 hidden sm:block" /> Commitments</TabsTrigger>
            <TabsTrigger value="sends" className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid="tab-sends"><Send className="w-3 h-3 mr-1.5 hidden sm:block" /> Designs sent</TabsTrigger>
            <TabsTrigger value="gantt" className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid="tab-gantt"><GanttChart className="w-3 h-3 mr-1.5 hidden sm:block" /> Gantt</TabsTrigger>
            <span className="w-px h-5 bg-zinc-300 mx-1.5 self-center" />
            <span className="text-[9px] uppercase tracking-widest text-zinc-400 px-1.5 self-center">PPT</span>
            {PPT_TABS.map(([k, l]) => <TabsTrigger key={k} value={`ppt-${k}`} className="rounded-sm data-[state=active]:bg-white data-[state=active]:shadow-sm text-xs sm:text-sm" data-testid={`tab-ppt-${k}`}>{l}</TabsTrigger>)}
          </TabsList>
        </div>
        <TabsContent value="enquiries"><EnquiryReport stages={stages} users={users} stageMap={stageMap} userMap={userMap} departments={departments} /></TabsContent>
        <TabsContent value="stages"><StageSummary /></TabsContent>
        <TabsContent value="users"><UserPerformance /></TabsContent>
        <TabsContent value="departments"><DepartmentReport /></TabsContent>
        <TabsContent value="pending"><UserStagesReport stages={stages} users={users} departments={departments} /></TabsContent>
        <TabsContent value="eta"><StageETAReport stages={stages} users={users} departments={departments} /></TabsContent>
        <TabsContent value="gantt"><GanttView stages={stages} departments={departments} stageMap={stageMap} /></TabsContent>
        <TabsContent value="commitments"><CommitmentsReport /></TabsContent>
        <TabsContent value="sends"><SendHistoryReport /></TabsContent>
        <TabsContent value="ontime"><OnTimeReport /></TabsContent>
        <TabsContent value="daysheet"><EnquiryDaySheet departments={departments} stages={stages} /></TabsContent>
        <TabsContent value="ppt-po-list"><PoListReport /></TabsContent>
        <TabsContent value="ppt-line-stages"><LineStageReport /></TabsContent>
        <TabsContent value="ppt-utilisation"><UtilisationTab /></TabsContent>
        <TabsContent value="ppt-actual"><PlanVsActualTab /></TabsContent>
      </Tabs>
    </div>
  );
}
