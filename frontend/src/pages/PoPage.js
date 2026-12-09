import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '../components/ui/button';
import { ArrowLeft, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { fmtDay } from './planner/plannerUtils';
import EnquiryThumbnail from './enquiries/EnquiryThumbnail';
import { PoDesignRow } from './po/PoDesignRow';
import { PoDeliveryEdit } from './po/PoDeliveryEdit';
import { WhatsAppButton } from './planner/WhatsAppButton';
import { poShareText } from './po/poShareText';

const Stat = ({ label, value, testId, warn }) => (
  <div><div className="text-[10px] uppercase tracking-wide text-zinc-400">{label}</div>
    <div className={`text-sm font-semibold tabular-nums ${warn ? 'text-rose-600' : 'text-zinc-900'}`} data-testid={testId}>{value}</div></div>
);

export default function PoPage() {
  const { poNo } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const [po, setPo] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.get(`/pp/po/${encodeURIComponent(poNo)}`).then(r => setPo(r.data)).catch(e => setErr(e.response?.data?.detail || 'Failed to load PO')), [poNo]);
  useEffect(() => { load(); }, [load]);

  const reverse = async () => {
    if (!window.confirm(`Reverse PO ${po.po_no} for all ${po.enquiries.length} enquiries?\n\nThis deletes all its orders and line jobs, clears the PO and reopens every enquiry.`)) return;
    setBusy(true);
    try { const { data } = await api.post(`/pp/po/${encodeURIComponent(poNo)}/reverse`); toast.success(`PO reversed – enquiries ${data.enquiries.map(n => `#${n}`).join(', ')} reopened`); window.history.length > 1 ? nav(-1) : nav(`/enquiries/${po.enquiries[0].id}`); }
    catch (e) { toast.error(e.response?.data?.detail || 'Failed'); }
    finally { setBusy(false); }
  };

  if (err) return <div className="p-6 text-sm text-rose-600" data-testid="po-error">{err}</div>;
  if (!po) return <div className="p-6 text-sm text-zinc-400">Loading…</div>;
  return (
    <div className="space-y-5" data-testid="po-page">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button type="button" onClick={() => nav(-1)} className="text-xs text-zinc-500 hover:text-zinc-800 flex items-center gap-1 mb-1" data-testid="po-back"><ArrowLeft className="w-3 h-3" /> Back</button>
          <h1 className="text-2xl font-bold text-zinc-900" data-testid="po-title">PO {po.po_no}</h1>
          <p className="text-sm text-zinc-500">{po.customer_name} · {po.quality || '—'}{po.width ? ` · ${po.width}"` : ''}{po.gsm ? ` · ${po.gsm} GSM` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
        <WhatsAppButton phone={po.customer_whatsapp} text={() => poShareText(po)} allowNoNumber label={po.customer_whatsapp ? 'Send status to customer' : 'Send status on WhatsApp'} testId="po-share-wa-btn" />
        {user?.role === 'admin' && po.enquiries.length > 0 && (
          <Button variant="outline" size="sm" disabled={busy} onClick={reverse} className="border-rose-200 text-rose-700 hover:bg-rose-50" data-testid="po-reverse-all-btn">
            <Undo2 className="w-3.5 h-3.5 mr-1" /> Reverse whole PO
          </Button>
        )}
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 border border-zinc-200 bg-white rounded-sm p-4">
        <Stat label="Delivery" value={fmtDay(po.delivery_date)} testId="po-delivery" />
        <Stat label="Overall ETA" value={po.eta_date ? fmtDay(po.eta_date) : '—'} warn={po.is_late} testId="po-eta" />
        <Stat label="Status" value={po.is_late ? 'Late' : 'On time'} warn={po.is_late} testId="po-late" />
        <Stat label="Total" value={`${po.total_meters} m`} testId="po-total-m" />
        <Stat label="Line jobs done" value={`${po.jobs_done}/${po.jobs_total}`} testId="po-jobs-done" />
        <div className="col-span-2 sm:col-span-5 border-t border-zinc-100 pt-3"><PoDeliveryEdit key={po.delivery_date} po={po} onSaved={load} /></div>
      </div>
      <div>
        <h2 className="text-sm font-semibold text-zinc-700 mb-2">Enquiries ({po.enquiries.length})</h2>
        <div className="flex flex-wrap gap-2">
          {po.enquiries.map(e => (
            <Link key={e.id} to={`/enquiries/${e.id}`} className="flex items-center gap-2 border border-zinc-200 bg-white rounded-sm px-2 py-1.5 hover:bg-zinc-50 transition-colors" data-testid={`po-enquiry-${e.enquiry_number}`}>
              {e.image_path && <EnquiryThumbnail imagePath={e.image_path} />}
              <span className="text-xs"><b>#{e.enquiry_number}</b>{e.style_no ? ` · ${e.style_no}` : ''} · {e.po_meters} m</span>
              <span className={`text-[10px] uppercase font-semibold ${e.status === 'closed' ? 'text-zinc-500' : 'text-emerald-700'}`}>{e.status}</span>
            </Link>
          ))}
        </div>
      </div>
      <div className="border border-zinc-200 rounded-sm bg-white overflow-x-auto">
        <table className="w-full text-xs" data-testid="po-designs-table">
          <thead className="bg-zinc-50 text-zinc-500 uppercase text-[10px] tracking-wide">
            <tr>{['', 'Enquiry', 'Design', 'Colourway', 'Metres', 'Lot', 'Line job', 'Stages', 'Now at', 'ETA'].map(h => <th key={h} className="text-left px-3 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>{po.designs.map(d => <PoDesignRow key={d.id} d={d} delivery={po.delivery_date} />)}</tbody>
        </table>
      </div>
    </div>
  );
}
