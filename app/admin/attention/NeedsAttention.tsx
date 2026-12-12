"use client";
import { PT } from "@/lib/pacific";
import { useEffect, useRef, useState } from 'react';
import { T } from '../adminTheme';
import { Button, inputClass, inputStyle, Notice, Panel } from '../invoices/ui';
import { useRememberedView } from '../views/useRememberedView';
import { ATTENTION_GROUPS, type AttentionKind, type AttentionResponse } from '@/lib/attention/items';
const DEFAULT_VIEW = { query: '', kind: 'all' };
const FILTERS = ['all', ...Object.keys(ATTENTION_GROUPS)];

function AttentionGroup({ kind, items }: { kind: AttentionKind; items: AttentionResponse['items'] }) {
  return <Panel>
    <h3 className="text-lg font-semibold" style={{ color: T.ink }}>{ATTENTION_GROUPS[kind]} <span style={{ color: T.inkFaint }}>({items.length})</span></h3>
    {!items.length ? <p className="mt-3 text-sm" style={{ color: T.inkSoft }}>Nothing to review here.</p> : <ul className="mt-3 divide-y" style={{ borderColor: T.border }}>
      {items.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold" style={{ color: T.ink }}>{item.title}</p>
          <p className="mt-1 text-xs" style={{ color: kind === 'invoices' ? T.red : T.inkSoft }}>{item.detail}</p>
          {item.date && <p className="mt-1 text-xs" style={{ color: T.inkFaint }}>{kind === 'contracts' ? 'Sent' : kind === 'galleries' ? 'Expires' : kind === 'invoices' ? 'Due' : 'Date'} {new Date(item.date.length === 10 ? `${item.date}T12:00:00Z` : item.date).toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric', timeZone:'America/Los_Angeles' })}</p>}
        </div>
        <a href={item.href} className="shrink-0 rounded-full border px-4 py-2 text-sm font-semibold" style={{ color: T.amber, borderColor: T.borderStrong }}>{item.action}</a>
      </li>)}
    </ul>}
  </Panel>;
}

export default function NeedsAttention({ showToast }: { showToast: (message: string, ok?: boolean) => void }) {
  const [data, setData] = useState<AttentionResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const toast = useRef(showToast);
  useEffect(() => { toast.current = showToast; }, [showToast]);
  const { view, setView } = useRememberedView('attention', DEFAULT_VIEW, { kind: FILTERS });
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/attention', { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Could not load Needs attention. Please refresh.');
      return response.json() as Promise<AttentionResponse>;
    }).then(result => { if (!controller.signal.aborted) setData(result); }).catch(failure => {
      if (controller.signal.aborted) return;
      console.error('[attention] load failed', failure);
      setError('Could not load Needs attention. Please refresh.');
      toast.current('Could not load Needs attention. Please refresh.', false);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);
  const rows = (data?.items ?? []).filter(item => `${item.title} ${item.detail}`.toLowerCase().includes(view.query.trim().toLowerCase()));
  return <div className="space-y-5" aria-busy={loading}>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h2 className="text-3xl" style={{ color: T.ink, fontFamily: T.display }}>Needs attention</h2><p className="mt-2 text-sm" style={{ color: T.inkSoft }}>Unfinished client work, together. Galleries appear seven days before expiration.</p></div>
      <Button onClick={() => { setLoading(true); setError(''); setReload(value => value + 1); }} disabled={loading}>{loading ? 'Checking…' : 'Refresh'}</Button>
    </div>
    <nav aria-label="Client workflow tools" className="flex flex-wrap gap-4 text-sm underline" style={{ color: T.amber }}>
      <a href="/admin/booking-bundles">Booking bundles</a>
      <a href="/admin/followups">Scheduled follow-ups</a>
    </nav>
    {error && <Notice tone="red">{error} {data && 'Previously loaded results are shown below.'}</Notice>}
    {data?.warnings.map(warning => <Notice key={warning} tone="amber">{warning}</Notice>)}
    <div className="flex flex-wrap gap-2">
      <input type="search" aria-label="Search attention items" placeholder="Search client or document" className={`${inputClass} md:max-w-xs`} style={inputStyle} value={view.query} onChange={event => setView(current => ({ ...current, query: event.target.value }))} />
      <select aria-label="Filter attention items" className={`${inputClass} !w-auto`} style={inputStyle} value={view.kind} onChange={event => setView(current => ({ ...current, kind: event.target.value }))}>
        <option value="all">All work ({data?.items.length ?? 0})</option>
        {Object.entries(ATTENTION_GROUPS).map(([key,label]) => <option key={key} value={key}>{label} ({data?.items.filter(item => item.kind === key).length ?? 0})</option>)}
      </select>
    </div>
    {!data && loading && <p role="status" style={{ color: T.inkSoft }}>Checking invoices, contracts, payments and galleries…</p>}
    {data && <div className="grid items-start gap-4 xl:grid-cols-2">{(Object.keys(ATTENTION_GROUPS) as AttentionKind[]).filter(kind => view.kind === 'all' || view.kind === kind).map(kind => <AttentionGroup key={kind} kind={kind} items={rows.filter(item => item.kind === kind)} />)}</div>}
    {data && <p className="text-xs" style={{ color: T.inkFaint }}>Last checked {new Date(data.checkedAt).toLocaleTimeString('en-US', { timeZone: PT, hour:'numeric', minute:'2-digit' })} · Practice records excluded</p>}
  </div>;
}
