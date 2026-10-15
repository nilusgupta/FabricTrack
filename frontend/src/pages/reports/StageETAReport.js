import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '../../components/ui/sheet';
import { Download, SlidersHorizontal, X, Link2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import EtaFilterPanel from './stageEta/EtaFilterPanel';
import { EtaGrid, EtaMobileCards } from './stageEta/EtaGrid';
import { EMPTY_FILTERS, ARRAY_KEYS, toParams, fromParams, describeChips, hasAnyFilter } from './stageEta/etaUtils';

const PREF_KEY = 'stage_eta_filters';
const CHUNK = 50;

export default function StageETAReport({ stages = [], users = [], departments = [] }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => fromParams(searchParams));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [visible, setVisible] = useState(CHUNK);
  const [panelOpen, setPanelOpen] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [fabricTypes, setFabricTypes] = useState([]);
  const [facets, setFacets] = useState({ customers: [], fabric_types: [], constructions: [] });
  const [prefsReady, setPrefsReady] = useState(false);
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768);
  const prefsLoaded = useRef(false);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    Promise.all([api.get('/customers'), api.get('/fabric-types')]).then(([c, f]) => {
      setCustomers(c.data || []);
      setFabricTypes(f.data || []);
    }).catch(() => {});
  }, []);

  // Restore the user's last filter set when the URL carries none.
  useEffect(() => {
    if (prefsLoaded.current) return;
    prefsLoaded.current = true;
    if (hasAnyFilter(fromParams(searchParams))) { setPrefsReady(true); return; }
    api.get(`/user-prefs/${PREF_KEY}`).then(res => {
      const saved = res.data?.value;
      if (saved && typeof saved === 'object') setFilters({ ...EMPTY_FILTERS, ...saved });
    }).catch(() => {}).finally(() => setPrefsReady(true));
  }, [searchParams]);

  const setFilter = useCallback((patch) => {
    setFilters(prev => (patch === null ? { ...EMPTY_FILTERS } : { ...prev, ...patch }));
    setVisible(CHUNK);
  }, []);

  const removeChip = (chip) => {
    if (ARRAY_KEYS.includes(chip.key)) {
      setFilter({ [chip.key]: filters[chip.key].filter(v => v !== chip.value) });
    } else if (chip.key === 'delayed_only' || chip.key === 'include_closed') {
      setFilter({ [chip.key]: false });
    } else {
      setFilter({ [chip.key]: '' });
    }
  };

  const params = useMemo(() => toParams(filters), [filters]);

  useEffect(() => {
    if (!prefsReady) return;
    const t = setTimeout(() => {
      setLoading(true);
      api.get('/reports/stage-eta', { params: { ...params, page_size: 500 } })
        .then(res => {
          setData(res.data);
          if (res.data?.facets) setFacets(res.data.facets);
        })
        .catch(() => toast.error('Failed to load Stage ETA report'))
        .finally(() => setLoading(false));
      const next = new URLSearchParams(params);
      next.set('tab', 'eta');
      setSearchParams(next, { replace: true });
      api.put(`/user-prefs/${PREF_KEY}`, { value: filters }).catch(() => {});
    }, 350);
    return () => clearTimeout(t);
  }, [params, filters, prefsReady, setSearchParams]);

  const merged = (masterNames, facetNames) => [...new Set([...(masterNames || []), ...(facetNames || [])])].sort();

  const options = useMemo(() => ({
    departments: departments.map(d => ({ value: d.name, label: d.name })),
    customers: merged(customers.map(c => c.name), facets.customers).map(c => ({ value: c, label: c })),
    fabricTypes: merged(fabricTypes.map(f => f.name), facets.fabric_types).map(f => ({ value: f, label: f })),
    constructions: merged(fabricTypes.map(f => f.construction).filter(Boolean), facets.constructions).map(c => ({ value: c, label: c })),
    users: users.map(u => ({ value: u._id, label: u.name })),
    stages: [...stages].sort((a, b) => (a.order || 0) - (b.order || 0)).map(s => ({ value: s.id, label: s.name })),
  }), [departments, customers, fabricTypes, users, stages, facets]);

  const chipMaps = useMemo(() => ({
    departments: Object.fromEntries(options.departments.map(o => [o.value, o.label])),
    customers: Object.fromEntries(options.customers.map(o => [o.value, o.label])),
    fabric_types: Object.fromEntries(options.fabricTypes.map(o => [o.value, o.label])),
    constructions: Object.fromEntries(options.constructions.map(o => [o.value, o.label])),
    assigned_users: Object.fromEntries(options.users.map(o => [o.value, o.label])),
    current_stages: Object.fromEntries(options.stages.map(o => [o.value, o.label])),
    statuses: { open: 'Open', closed: 'Closed' },
    delay_states: { on_track: 'On track', due_soon: 'Due soon', running_delayed: 'Running delayed', completed_late: 'Completed late' },
    stages: Object.fromEntries(options.stages.map(o => [o.value, o.label])),
  }), [options]);

  const chips = describeChips(filters, chipMaps);
  const rows = data?.rows || [];
  const shown = rows.slice(0, visible);

  const exportCsv = async () => {
    try {
      const res = await api.get('/reports/stage-eta/export-csv', { params, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'stage_eta_report.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Export failed');
    }
  };

  const copyLink = () => {
    navigator.clipboard?.writeText(window.location.href);
    toast.success('View link copied');
  };

  const summary = data?.summary || {};

  return (
    <div className="space-y-3 pt-4" data-testid="stage-eta-report">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[180px]">
          <h2 className="text-base md:text-lg font-semibold text-zinc-900">Stage ETA</h2>
          <p className="text-xs text-zinc-500">Projected date for every stage, counted from the enquiry add date.</p>
        </div>
        <div className="hidden md:flex gap-2">
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setPanelOpen(o => !o)} data-testid="eta-toggle-filters">
            <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" /> Filters
          </Button>
          <Button variant="outline" size="sm" className="h-8 text-xs" onClick={copyLink} data-testid="eta-copy-link"><Link2 className="w-3.5 h-3.5 mr-1.5" /> Share</Button>
          <Button size="sm" className="h-8 text-xs" onClick={exportCsv} data-testid="eta-export-csv"><Download className="w-3.5 h-3.5 mr-1.5" /> CSV</Button>
        </div>
        <div className="md:hidden flex gap-2">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 text-xs" data-testid="eta-mobile-filters"><SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" /> Filters</Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[92vw] sm:w-[420px] overflow-y-auto">
              <SheetHeader><SheetTitle className="text-base">Filters</SheetTitle></SheetHeader>
              <div className="mt-4"><EtaFilterPanel filters={filters} setFilter={setFilter} options={options} /></div>
            </SheetContent>
          </Sheet>
          <Button size="sm" className="h-8 text-xs" onClick={exportCsv} data-testid="eta-export-csv-mobile"><Download className="w-3.5 h-3.5" /></Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-[11px]" data-testid="eta-summary">
        <span className="px-2 py-1 rounded-sm bg-rose-50 text-rose-700 border border-rose-200">Running delayed: <b>{summary.running_delayed || 0}</b></span>
        <span className="px-2 py-1 rounded-sm bg-amber-50 text-amber-800 border border-amber-200">Due soon: <b>{summary.due_soon || 0}</b></span>
        <span className="px-2 py-1 rounded-sm bg-emerald-50 text-emerald-700 border border-emerald-200">On track: <b>{summary.on_track || 0}</b></span>
        <span className="px-2 py-1 rounded-sm bg-orange-50 text-orange-700 border border-orange-200">Completed late: <b>{summary.completed_late || 0}</b></span>
        <span className="px-2 py-1 rounded-sm bg-zinc-50 text-zinc-600 border border-zinc-200">Enquiries: <b>{data?.total || 0}</b></span>
      </div>

      {panelOpen && (
        <div className="hidden md:block border border-zinc-200 rounded-sm bg-white p-3">
          <EtaFilterPanel filters={filters} setFilter={setFilter} options={options} />
        </div>
      )}

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="eta-active-filters">
          {chips.map((c, i) => (
            <button key={`${c.key}-${c.value}-${i}`} type="button" onClick={() => removeChip(c)} className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] bg-amber-50 border border-amber-200 text-amber-800 rounded-full hover:bg-amber-100" data-testid={`eta-chip-${c.key}`}>
              {c.label} <X className="w-3 h-3" />
            </button>
          ))}
          <button type="button" onClick={() => setFilter(null)} className="text-[11px] text-zinc-500 hover:text-rose-600 ml-1" data-testid="eta-chips-clear">clear all</button>
        </div>
      )}

      {loading && !data ? (
        <div className="py-12 text-center text-sm text-zinc-400"><RefreshCw className="w-4 h-4 animate-spin inline mr-2" /> Loading report...</div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-sm text-zinc-400 border border-dashed border-zinc-200 rounded-sm" data-testid="eta-empty">No enquiries match these filters.</div>
      ) : (
        <>
          {isMobile ? (
            <EtaMobileCards rows={shown} stages={data.stages} expanded={expanded} onToggle={id => setExpanded(e => (e === id ? null : id))} />
          ) : (
            <EtaGrid rows={shown} stages={data.stages} expanded={expanded} onToggle={id => setExpanded(e => (e === id ? null : id))} />
          )}
          {visible < rows.length && (
            <div className="text-center">
              <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setVisible(v => v + CHUNK)} data-testid="eta-show-more">
                Show more ({rows.length - visible} left)
              </Button>
            </div>
          )}
          <p className="text-[11px] text-zinc-400">Showing {shown.length} of {data.total} enquiries. Lead times are calendar days from the add date.</p>
        </>
      )}
    </div>
  );
}
