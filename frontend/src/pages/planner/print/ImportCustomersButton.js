import React, { useState } from 'react';
import api from '../../../lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { toast } from 'sonner';

// Upload an .xlsx with a Customer / Party / Name column (and optional Team), preview, then import.
export const ImportCustomersButton = ({ onDone }) => {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const close = () => { setOpen(false); setFile(null); setRes(null); };
  const send = async (confirm) => {
    const fd = new FormData();
    fd.append('file', file); fd.append('confirm', confirm);
    setBusy(true);
    try {
      const r = await api.post('/pp/import-customers', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      if (confirm) { toast.success(`${r.data.new.length} customers added`); onDone(); close(); } else setRes(r.data);
    } catch (e) { toast.error(e.response?.data?.detail || 'Import failed'); }
    finally { setBusy(false); }
  };
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} className="rounded-sm border-zinc-300" data-testid="import-customers-btn"><FileSpreadsheet className="w-4 h-4 mr-1.5" /> Import Excel</Button>
      <Dialog open={open} onOpenChange={o => !o && close()}>
        <DialogContent className="max-w-lg rounded-sm max-h-[90vh] overflow-y-auto" data-testid="import-customers-dialog">
          <DialogHeader><DialogTitle>Import customers from Excel</DialogTitle></DialogHeader>
          <p className="text-sm text-zinc-500">The workbook needs a column named <b>Customer</b>, <b>Party</b> or <b>Name</b>. An optional <b>Team</b> column sets the order team. Existing names are skipped.</p>
          <label className="flex items-center gap-3 border-2 border-dashed border-zinc-300 rounded-sm px-4 py-4 cursor-pointer hover:border-zinc-500">
            <Upload className="w-5 h-5 text-zinc-500" /><span className="text-sm">{file ? file.name : 'Choose .xlsx file'}</span>
            <input type="file" accept=".xlsx,.xlsm" className="hidden" onChange={e => { setFile(e.target.files?.[0] || null); setRes(null); }} data-testid="import-customers-file" />
          </label>
          {!res ? <Button className="rounded-sm" disabled={!file || busy} onClick={() => send(false)} data-testid="import-customers-preview">{busy ? 'Reading…' : 'Preview'}</Button> : (
            <div className="space-y-2" data-testid="import-customers-result">
              <div className="text-sm"><b data-testid="import-customers-count">{res.new.length}</b> new · {res.skipped.length} skipped</div>
              <div className="border border-zinc-200 rounded-sm max-h-52 overflow-auto divide-y divide-zinc-100 text-xs">
                {res.new.map(c => <div key={c.name} className="px-3 py-1.5 flex justify-between"><span>{c.name}</span><span className="text-zinc-500">{c.team || c.team_note || '—'}</span></div>)}
                {res.skipped.map((c, i) => <div key={`s${i}`} className="px-3 py-1.5 flex justify-between text-zinc-400"><span>{c.name}</span><span>{c.reason}</span></div>)}
              </div>
              <Button className="rounded-sm w-full" disabled={busy || !res.new.length} onClick={() => send(true)} data-testid="import-customers-confirm">Import {res.new.length} customers</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};
