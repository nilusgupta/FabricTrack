import React, { useState } from 'react';
import api from '../../../lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { TH, TD, n0, dday } from './ui';
import { toast } from 'sonner';

const ListBox = ({ title, rows, tone, testId }) => (rows.length ? (
  <details className={`text-xs border rounded-sm px-3 py-2 ${tone}`} data-testid={testId}>
    <summary className="cursor-pointer font-semibold">{title} ({rows.length})</summary>
    <ul className="mt-1 space-y-0.5 max-h-32 overflow-auto">{rows.map((r, i) => <li key={i}><b>{r.lot_no}</b> — {r.reason}</li>)}</ul>
  </details>
) : null);

export const ImportLotsDialog = ({ open, onClose, onDone }) => {
  const downloadTemplate = async () => {
    const r = await api.get('/pp/import-template', { responseType: 'blob' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(r.data); a.download = 'FabricTrack_Lot_Import_Template.xlsx'; a.click();
    URL.revokeObjectURL(a.href);
  };
  const [file, setFile] = useState(null);
  const [opts, setOpts] = useState({ skip_examples: true, open_only: true });
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);

  const send = async (confirm) => {
    const fd = new FormData();
    fd.append('file', file); fd.append('confirm', confirm); fd.append('skip_examples', opts.skip_examples); fd.append('open_only', opts.open_only);
    setBusy(true);
    try {
      const r = await api.post('/pp/import', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setRes(r.data);
      if (confirm) { toast.success(`Imported ${r.data.lots} lots and ${r.data.designs} designs`); onDone(); close(); }
    } catch (e) { toast.error(e.response?.data?.detail || 'Import failed'); }
    finally { setBusy(false); }
  };
  const close = () => { setFile(null); setRes(null); onClose(); };
  const toggle = (k) => (v) => { setOpts(o => ({ ...o, [k]: !!v })); setRes(null); };

  return (
    <Dialog open={open} onOpenChange={o => !o && close()}>
      <DialogContent className="max-w-3xl rounded-sm max-h-[90vh] overflow-y-auto" data-testid="import-dialog">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><FileSpreadsheet className="w-5 h-5" /> Import lots from Excel</DialogTitle></DialogHeader>
        <p className="text-sm text-zinc-500">Upload your Digital Print Planning workbook. Lots come from <b>Lot Register</b>, designs from <b>Design Register</b>, and customer teams from <b>Party Pending</b>. Lot numbers already in FabricTrack are skipped, so you can import again safely.</p>
        <button type="button" onClick={downloadTemplate} className="text-xs underline text-zinc-700 self-start" data-testid="import-template-download">Download blank template (.xlsx)</button>
        <label className="flex items-center gap-3 border-2 border-dashed border-zinc-300 rounded-sm px-4 py-5 cursor-pointer hover:border-zinc-500 transition-colors" data-testid="import-drop">
          <Upload className="w-5 h-5 text-zinc-500" />
          <span className="text-sm text-zinc-700">{file ? file.name : 'Choose .xlsx file'}</span>
          <input type="file" accept=".xlsx,.xlsm" className="hidden" onChange={e => { setFile(e.target.files?.[0] || null); setRes(null); }} data-testid="import-file-input" />
        </label>
        <div className="flex flex-wrap gap-5 text-sm">
          <label className="flex items-center gap-2"><Checkbox checked={opts.skip_examples} onCheckedChange={toggle('skip_examples')} data-testid="import-skip-examples" /> Skip "Example Party" rows</label>
          <label className="flex items-center gap-2"><Checkbox checked={opts.open_only} onCheckedChange={toggle('open_only')} data-testid="import-open-only" /> Only open lots (not fully dispatched)</label>
        </div>
        {!res && <Button className="rounded-sm" disabled={!file || busy} onClick={() => send(false)} data-testid="import-preview-btn">{busy ? 'Reading…' : 'Preview'}</Button>}
        {res && (
          <div className="space-y-3" data-testid="import-preview">
            <div className="grid grid-cols-3 gap-2 text-sm">
              {[['Lots to add', res.lots], ['Designs', res.designs], ['Metres received', n0(res.meters)]].map(([k, v]) => (
                <div key={k} className="border border-zinc-200 rounded-sm px-3 py-2"><div className="text-[10px] uppercase text-zinc-400">{k}</div><div className="text-lg font-bold tabular-nums" data-testid={`import-count-${k.split(' ')[0].toLowerCase()}`}>{v}</div></div>
              ))}
            </div>
            {res.new_customers.length > 0 && <p className="text-xs text-zinc-600" data-testid="import-new-customers">New customers to add: <b>{res.new_customers.join(', ')}</b></p>}
            {Object.keys(res.team_updates).length > 0 && <p className="text-xs text-zinc-600" data-testid="import-team-updates">Teams set from the workbook: {Object.entries(res.team_updates).map(([p, t]) => `${p} → ${t}`).join(', ')}</p>}
            <ListBox title="Rows with problems (not imported)" rows={res.errors} tone="border-rose-200 bg-rose-50 text-rose-800" testId="import-errors" />
            <ListBox title="Skipped" rows={res.skipped} tone="border-zinc-200 bg-zinc-50 text-zinc-600" testId="import-skipped" />
            {res.preview.length > 0 && (
              <div className="border border-zinc-200 rounded-sm overflow-x-auto max-h-64">
                <table className="w-full text-xs">
                  <thead className="bg-zinc-50 sticky top-0"><tr>{['Lot', 'Party', 'Quality', 'Width', 'Metres', 'Delivery', 'Pri', 'PT', 'Files', 'Approved', 'Designs'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></thead>
                  <tbody>{res.preview.map(l => (
                    <tr key={l.lot_no} className="border-t border-zinc-100" data-testid={`import-row-${l.lot_no}`}>
                      <td className={`${TD} font-mono`}>{l.lot_no}</td><td className={TD}>{l.party}</td><td className={TD}>{l.quality}</td><td className={TD}>{l.width}</td>
                      <td className={`${TD} tabular-nums`}>{n0(l.meters_received)}</td><td className={TD}>{dday(l.delivery_date)}</td><td className={TD}>{l.priority}</td>
                      <td className={TD}>{l.pt_done}</td><td className={TD}>{l.files_ok ? 'Y' : 'N'}</td><td className={TD}>{l.sample_approved ? 'Y' : 'N'}</td><td className={TD}>{l.designs}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            )}
            <div className="flex gap-2">
              <Button variant="outline" className="rounded-sm" onClick={() => setRes(null)} data-testid="import-back-btn">Back</Button>
              <Button className="rounded-sm flex-1" disabled={busy || !res.lots} onClick={() => send(true)} data-testid="import-confirm-btn">{busy ? 'Importing…' : `Import ${res.lots} lots`}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
