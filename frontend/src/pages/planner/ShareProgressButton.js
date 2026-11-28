import React, { useState } from 'react';
import api from '../../lib/api';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Share2, Copy, RefreshCw, Link2Off, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';

const fmt = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

// Create / copy / disable the buyer's read-only progress link for an enquiry.
export const ShareProgressButton = ({ enquiryId }) => {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const url = link ? `${window.location.origin}/track/${link.token}` : '';

  const openDialog = async () => {
    setOpen(true);
    setLink((await api.get(`/share-links/enquiry/${enquiryId}`)).data.link);
  };
  const run = async (fn) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(e.response?.data?.detail || 'Failed'); } finally { setBusy(false); }
  };
  const create = () => run(async () => { setLink((await api.post(`/share-links/enquiry/${enquiryId}`)).data.link); toast.success('Link ready — valid for 30 days'); });
  const disable = () => run(async () => { await api.delete(`/share-links/enquiry/${enquiryId}`); setLink(null); toast.success('Link turned off'); });
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success('Link copied'); } catch { toast.error('Copy failed — select and copy the link'); }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={openDialog} data-testid="share-progress-button" className="border-zinc-300">
        <Share2 className="w-3 h-3 mr-1" /> Share progress
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md rounded-sm" data-testid="share-progress-dialog">
          <DialogHeader><DialogTitle>Buyer progress link</DialogTitle></DialogHeader>
          <p className="text-sm text-zinc-500">Anyone with the link sees only the reference number, overall status and expected completion date. Links expire after 30 days.</p>
          {link ? (
            <div className="space-y-3">
              <div className="flex gap-2">
                <Input readOnly value={url} onFocus={e => e.target.select()} className="font-mono text-xs" data-testid="share-link-url" />
                <Button size="icon" variant="outline" onClick={copy} data-testid="share-link-copy"><Copy className="w-4 h-4" /></Button>
                <Button size="icon" variant="outline" asChild><a href={url} target="_blank" rel="noreferrer" data-testid="share-link-open"><ExternalLink className="w-4 h-4" /></a></Button>
              </div>
              <p className="text-xs text-zinc-500" data-testid="share-link-expiry">Valid until <b>{fmt(link.expires_at)}</b>{link.created_by ? ` · created by ${link.created_by}` : ''}</p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="flex-1 rounded-sm" disabled={busy} onClick={create} data-testid="share-link-regenerate"><RefreshCw className="w-4 h-4 mr-1.5" /> New link</Button>
                <Button variant="outline" size="sm" className="flex-1 rounded-sm text-rose-600" disabled={busy} onClick={disable} data-testid="share-link-disable"><Link2Off className="w-4 h-4 mr-1.5" /> Turn off</Button>
              </div>
              <p className="text-[11px] text-zinc-400">"New link" stops the old one working.</p>
            </div>
          ) : (
            <Button className="w-full rounded-sm" disabled={busy} onClick={create} data-testid="share-link-create">Create link</Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};
