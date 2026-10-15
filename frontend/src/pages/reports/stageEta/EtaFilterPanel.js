import React from 'react';
import { Input } from '../../../components/ui/input';
import { Button } from '../../../components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import MultiSelect from './MultiSelect';
import { DELAY_STATE_OPTIONS, presetRange } from './etaUtils';

const Field = ({ label, children }) => (
  <div className="space-y-1">
    <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">{label}</div>
    {children}
  </div>
);

export const EtaFilterPanel = ({ filters, setFilter, options }) => {
  const { departments, customers, fabricTypes, constructions, users, stages } = options;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" data-testid="eta-filter-panel">
      <Field label="Department">
        <MultiSelect label="Department" testid="eta-filter-departments" width="w-full" options={departments} selected={filters.departments} onChange={v => setFilter({ departments: v })} />
      </Field>
      <Field label="Customer">
        <MultiSelect label="Customer" testid="eta-filter-customers" width="w-full" options={customers} selected={filters.customers} onChange={v => setFilter({ customers: v })} />
      </Field>
      <Field label="Fabric type">
        <MultiSelect label="Fabric type" testid="eta-filter-fabric-types" width="w-full" options={fabricTypes} selected={filters.fabric_types} onChange={v => setFilter({ fabric_types: v })} />
      </Field>
      <Field label="Quality / construction">
        <MultiSelect label="Construction" testid="eta-filter-constructions" width="w-full" options={constructions} selected={filters.constructions} onChange={v => setFilter({ constructions: v })} />
      </Field>
      <Field label="Assigned user">
        <MultiSelect label="User" testid="eta-filter-users" width="w-full" options={users} selected={filters.assigned_users} onChange={v => setFilter({ assigned_users: v })} />
      </Field>
      <Field label="Current stage">
        <MultiSelect label="Stage" testid="eta-filter-current-stages" width="w-full" options={stages} selected={filters.current_stages} onChange={v => setFilter({ current_stages: v })} />
      </Field>
      <Field label="Enquiry status">
        <MultiSelect label="Status" testid="eta-filter-statuses" width="w-full" options={[{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }]} selected={filters.statuses} onChange={v => setFilter({ statuses: v })} />
      </Field>
      <Field label="Delay state">
        <MultiSelect label="Delay state" testid="eta-filter-delay-states" width="w-full" options={DELAY_STATE_OPTIONS} selected={filters.delay_states} onChange={v => setFilter({ delay_states: v })} />
      </Field>

      <div className="sm:col-span-2">
        <Field label="Enquiry / order numbers (paste many)">
          <Input value={filters.numbers} onChange={e => setFilter({ numbers: e.target.value })} placeholder="e.g. 22, 31 45 PO-110" className="h-8 text-xs" data-testid="eta-filter-numbers" />
        </Field>
      </div>
      <Field label="Added from">
        <Input type="date" value={filters.add_date_from} onChange={e => setFilter({ add_date_from: e.target.value })} className="h-8 text-xs" data-testid="eta-filter-add-from" />
      </Field>
      <Field label="Added to">
        <Input type="date" value={filters.add_date_to} onChange={e => setFilter({ add_date_to: e.target.value })} className="h-8 text-xs" data-testid="eta-filter-add-to" />
      </Field>

      <Field label="ETA from">
        <Input type="date" value={filters.eta_from} onChange={e => setFilter({ eta_from: e.target.value })} className="h-8 text-xs" data-testid="eta-filter-eta-from" />
      </Field>
      <Field label="ETA to">
        <Input type="date" value={filters.eta_to} onChange={e => setFilter({ eta_to: e.target.value })} className="h-8 text-xs" data-testid="eta-filter-eta-to" />
      </Field>
      <Field label="ETA applies to stage">
        <Select value={filters.eta_stage_id || 'any'} onValueChange={v => setFilter({ eta_stage_id: v === 'any' ? '' : v })}>
          <SelectTrigger className="h-8 text-xs" data-testid="eta-filter-eta-stage"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any stage</SelectItem>
            {stages.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Quick ETA range">
        <div className="flex flex-wrap gap-1">
          {[['today', 'Due today'], ['this_week', 'This week'], ['next_week', 'Next week'], ['this_month', 'This month']].map(([k, lbl]) => (
            <button key={k} type="button" onClick={() => setFilter(presetRange(k))} className="px-2 h-7 text-[11px] border border-zinc-200 rounded-sm bg-white hover:border-amber-400 hover:text-amber-700" data-testid={`eta-preset-${k}`}>
              {lbl}
            </button>
          ))}
        </div>
      </Field>

      <Field label="Running delayed">
        <label className="flex items-center gap-2 h-8 px-2 text-xs bg-white border border-zinc-200 rounded-sm cursor-pointer">
          <input type="checkbox" checked={filters.delayed_only} onChange={e => setFilter({ delayed_only: e.target.checked })} data-testid="eta-filter-delayed-only" />
          Only delayed enquiries
        </label>
      </Field>
      <Field label="Delayed at stage">
        <Select value={filters.delayed_stage_id || 'any'} onValueChange={v => setFilter({ delayed_stage_id: v === 'any' ? '' : v })}>
          <SelectTrigger className="h-8 text-xs" data-testid="eta-filter-delayed-stage"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any stage</SelectItem>
            {stages.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Days overdue min">
        <Input type="number" min="0" value={filters.overdue_min} onChange={e => setFilter({ overdue_min: e.target.value })} className="h-8 text-xs" data-testid="eta-filter-overdue-min" />
      </Field>
      <Field label="Days overdue max">
        <Input type="number" min="0" value={filters.overdue_max} onChange={e => setFilter({ overdue_max: e.target.value })} className="h-8 text-xs" data-testid="eta-filter-overdue-max" />
      </Field>
      <div className="sm:col-span-2 lg:col-span-4 flex items-center gap-3 pt-1">
        <label className="flex items-center gap-2 text-xs text-zinc-600 cursor-pointer">
          <input type="checkbox" checked={filters.include_closed} onChange={e => setFilter({ include_closed: e.target.checked })} data-testid="eta-filter-include-closed" />
          Include closed / cancelled enquiries
        </label>
        <Button variant="ghost" size="sm" className="h-7 text-xs ml-auto" onClick={() => setFilter(null)} data-testid="eta-filter-clear-all">Clear all filters</Button>
      </div>
    </div>
  );
};

export default EtaFilterPanel;
