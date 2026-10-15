import React, { useState, useMemo } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '../../../components/ui/popover';
import { Input } from '../../../components/ui/input';
import { ChevronDown, Check } from 'lucide-react';

export const MultiSelect = ({ label, options, selected, onChange, testid, width = 'w-56' }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? options.filter(o => (o.label || '').toLowerCase().includes(t)) : options;
  }, [options, q]);

  const toggle = (value) => {
    onChange(selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value]);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`${width} flex items-center justify-between gap-2 h-8 px-2 text-xs bg-white border rounded-sm transition-colors ${selected.length ? 'border-amber-400 text-zinc-800' : 'border-zinc-200 text-zinc-500 hover:border-zinc-300'}`}
          data-testid={testid}
        >
          <span className="truncate">{selected.length ? `${label}: ${selected.length}` : label}</span>
          <ChevronDown className="w-3 h-3 shrink-0 text-zinc-400" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-2" align="start">
        <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search..." className="h-7 text-xs mb-2" data-testid={`${testid}-search`} />
        <div className="max-h-60 overflow-y-auto space-y-0.5">
          {filtered.length === 0 && <div className="text-xs text-zinc-400 px-1 py-2">No options</div>}
          {filtered.slice(0, 200).map(o => (
            <button
              key={o.value}
              type="button"
              onClick={() => toggle(o.value)}
              className="w-full flex items-center gap-2 px-1.5 py-1 text-xs text-left rounded-sm hover:bg-zinc-100"
              data-testid={`${testid}-option-${o.value}`}
            >
              <span className={`w-3.5 h-3.5 border rounded-[3px] flex items-center justify-center ${selected.includes(o.value) ? 'bg-amber-500 border-amber-500' : 'border-zinc-300'}`}>
                {selected.includes(o.value) && <Check className="w-2.5 h-2.5 text-white" />}
              </span>
              <span className="truncate">{o.label}</span>
            </button>
          ))}
        </div>
        {selected.length > 0 && (
          <button type="button" onClick={() => onChange([])} className="mt-2 w-full text-[11px] text-zinc-500 hover:text-rose-600" data-testid={`${testid}-clear`}>
            Clear {label}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
};

export default MultiSelect;
