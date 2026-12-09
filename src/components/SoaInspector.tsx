import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Database,
  Layers,
  Play,
  RefreshCw,
  RotateCcw,
  Terminal,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

interface SoaInspectorProps {
  adminToken: string;
  onRefreshGlobal: () => void;
}

const POSTGREST_PRESETS = [
  {
    label: 'Live In-Transit Parcels',
    path: '/api/postgrest/live_shipments?current_status=eq.OUT_FOR_DELIVERY&order=updated_at.desc',
  },
  {
    label: 'All Shipments (SLA View)',
    path: '/api/postgrest/live_shipments?order=updated_at.desc&limit=10',
  },
  {
    label: 'Scan Timeline (Offline Flag)',
    path: '/api/postgrest/scan_timeline?order=occurred_at.desc&limit=10',
  },
  {
    label: 'SOA Table Ownership Map',
    path: '/api/postgrest/soa_table_ownership',
  },
  {
    label: 'SQL RPC: ops_kpi_summary()',
    path: '/api/postgrest/rpc/ops_kpi_summary',
  },
];

export const SoaInspector: React.FC<SoaInspectorProps> = ({
  adminToken,
  onRefreshGlobal,
}) => {
  const [infra, setInfra] = useState<any>(null);
  const [vendorStatus, setVendorStatus] = useState<any>(null);
  const [postgrestPath, setPostgrestPath] = useState(POSTGREST_PRESETS[0].path);
  const [postgrestResponse, setPostgrestResponse] = useState<any>(null);
  const [postgrestSql, setPostgrestSql] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refreshAll() {
    const [infRes, vsRes] = await Promise.all([
      apiFetch('/api/ops/infrastructure', { token: adminToken }),
      apiFetch('/api/vendor-sync/status', { token: adminToken }),
    ]);
    if (infRes.ok) setInfra(infRes.data);
    if (vsRes.ok) setVendorStatus(vsRes.data);
  }

  async function runPostgrestQuery(pathOverride?: string) {
    const target = pathOverride ?? postgrestPath;
    setPostgrestPath(target);
    const res = await apiFetch(target, { token: adminToken });
    setPostgrestResponse(res.data);
    setPostgrestSql(res.sqlHeader || res.data?.sql || null);
  }

  useEffect(() => {
    void refreshAll();
    void runPostgrestQuery(POSTGREST_PRESETS[0].path);
    const id = setInterval(() => {
      void refreshAll();
    }, 4000);
    return () => clearInterval(id);
  }, [adminToken]);

  async function triggerVendorBatch() {
    setBusy(true);
    const res = await apiFetch<any>('/api/vendor-sync/run', {
      method: 'POST',
      token: adminToken,
    });
    setBusy(false);
    setActionMsg(
      `Batch ${res.data.syncStatus}: accepted ${res.data.acceptedCount}/${res.data.recordCount}` +
        (res.data.splitRetryCount ? ` (${res.data.splitRetryCount} 429 splits)` : '') +
        (res.data.errorDetail ? ` — ${res.data.errorDetail}` : '')
    );
    await refreshAll();
    onRefreshGlobal();
  }

  async function changeVendorMode(mode: string) {
    await apiFetch('/api/vendor-sync/mode', {
      method: 'POST',
      token: adminToken,
      body: { mode, resumeSync: true },
    });
    setActionMsg(`External Vendor Simulator switched to ${mode}`);
    await refreshAll();
  }

  async function injectPoison() {
    const res = await apiFetch<any>('/api/vendor-sync/inject-poison', {
      method: 'POST',
      token: adminToken,
    });
    setActionMsg(res.data?.message || 'Poison record enqueued');
    await refreshAll();
    onRefreshGlobal();
  }

  async function replayDlq(dlqId: string) {
    const res = await apiFetch<any>(`/api/vendor-sync/dlq/${dlqId}/replay`, {
      method: 'POST',
      token: adminToken,
    });
    setActionMsg(res.data?.message || 'DLQ record repaired and re-queued');
    await refreshAll();
    onRefreshGlobal();
  }

  async function toggleSqsHealth() {
    const nextHealthy = !infra?.sqs?.healthy;
    const res = await apiFetch<any>('/api/ops/sqs-health', {
      method: 'POST',
      token: adminToken,
      body: { healthy: nextHealthy },
    });
    setActionMsg(res.data?.message);
    await refreshAll();
  }

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#f8f9fa] py-10">
      <div className="mx-auto max-w-7xl space-y-8 px-4 sm:px-6">
        {/* Banner */}
        <div className="wb-card flex flex-wrap items-center justify-between gap-4 rounded border-l-4 border-[#1089ff] p-6">
          <div>
            <span className="font-serif-accent text-xl text-[#1089ff]">
              Cloud, SQS &amp; PostgreSQL/PostgREST
            </span>
            <h1 className="font-display text-2xl font-bold text-black uppercase sm:text-3xl">
              SQS Queues, 2-Hour Vendor Sync &amp; PostgREST SQL Explorer
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              Engine: <span className="font-mono font-semibold text-[#1089ff]">{infra?.database?.mode}</span> ·
              Region: <span className="font-mono font-semibold text-black">{infra?.region}</span>
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={toggleSqsHealth}
              className={`rounded px-4 py-2 text-xs font-bold text-white transition ${
                infra?.sqs?.healthy
                  ? 'bg-rose-600 hover:bg-rose-500'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {infra?.sqs?.healthy ? 'Simulate SQS Outage (503)' : 'Restore SQS Health'}
            </button>
            <button
              onClick={() => void refreshAll()}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#1089ff] hover:text-[#1089ff]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {actionMsg && (
          <div className="rounded border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-blue-900">
            {actionMsg}
          </div>
        )}

        {/* SQS Queue Depth Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          {(infra?.sqs?.queues || []).map((q: any) => (
            <div key={q.name} className="wb-card rounded p-5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#1089ff]">{q.name}</span>
                <Layers className="h-4 w-4 text-slate-400" />
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="font-display text-4xl font-bold text-black">{q.depth}</span>
                <span className="text-xs text-slate-500">queued message(s)</span>
              </div>
              <div className="mt-2 flex gap-4 text-[11px] text-slate-500">
                <span>Enqueued: {q.stats.totalEnqueued}</span>
                <span>Processed: {q.stats.totalProcessed}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Contract 2: 2-Hour Vendor Sync Simulator & DLQ */}
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="wb-card space-y-4 rounded p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-[#1089ff] uppercase">
                  <Activity className="h-4 w-4" />
                  Service 3 · Vendor Sync Service (Contract 2)
                </div>
                <h2 className="font-display mt-1 text-xl font-bold text-black uppercase">
                  2-Hour Batch &amp; Failure Simulator
                </h2>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={injectPoison}
                  className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Inject Poison Record
                </button>
                <button
                  disabled={busy}
                  onClick={triggerVendorBatch}
                  className="inline-flex items-center gap-1.5 rounded bg-[#1089ff] px-4 py-2 text-xs font-bold text-white hover:bg-[#0070e0]"
                >
                  <Play className="h-3.5 w-3.5" />
                  Trigger 2H Batch Now
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">External Vendor Mode:</span>
              {['HEALTHY', 'RATE_LIMITED', 'AUTH_ERROR', 'TIMEOUT'].map((mode) => (
                <button
                  key={mode}
                  onClick={() => void changeVendorMode(mode)}
                  className={`rounded px-2.5 py-1 font-mono text-[11px] font-bold ${
                    vendorStatus?.mode === mode
                      ? 'bg-[#1089ff] text-white'
                      : 'bg-[#f8f9fa] text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase">
                    <th className="py-2 pr-2">Status</th>
                    <th className="py-2 pr-2">Accepted / Total</th>
                    <th className="py-2 pr-2">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(vendorStatus?.logs || []).slice(0, 5).map((log: any) => (
                    <tr key={log.batch_id}>
                      <td className="py-2.5 pr-2 font-mono font-bold text-black">
                        {log.sync_status}
                      </td>
                      <td className="py-2.5 pr-2 font-mono">
                        {log.accepted_count} / {log.record_count}
                      </td>
                      <td className="py-2.5 text-slate-600">
                        {log.error_detail || 'Synced cleanly (HTTP 200)'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="wb-card space-y-4 rounded p-6 lg:col-span-5">
            <h3 className="font-display heading-wb flex items-center gap-2 text-lg font-bold uppercase">
              <AlertTriangle className="h-5 w-5 text-rose-600" />
              vendor-sync-dlq &amp; Alerts
            </h3>

            {(vendorStatus?.dlqItems || []).map((item: any) => (
              <div
                key={item.dlq_item_id}
                className={`rounded border p-3 text-xs ${
                  item.resolved
                    ? 'border-slate-200 bg-[#f8f9fa] text-slate-500'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                <div className="flex items-center justify-between font-mono font-bold">
                  <span>
                    {item.tracking_id} · {item.failure_code}
                  </span>
                  {!item.resolved ? (
                    <button
                      onClick={() => void replayDlq(item.dlq_item_id)}
                      className="inline-flex items-center gap-1 rounded bg-[#1089ff] px-2.5 py-1 text-[10px] text-white hover:bg-[#0070e0]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Repair &amp; Replay
                    </button>
                  ) : (
                    <span className="text-emerald-700">RESOLVED ✓</span>
                  )}
                </div>
                <div className="mt-1">{item.failure_reason}</div>
              </div>
            ))}
          </div>
        </div>

        {/* PostgREST SQL Explorer */}
        <div className="wb-card rounded p-6">
          <div className="flex items-center gap-2 text-xs font-bold text-[#1089ff] uppercase">
            <Database className="h-4 w-4" />
            PostgREST SQL Gateway (db/postgrest.sql)
          </div>
          <h2 className="font-display heading-wb mt-1 text-xl font-bold uppercase">
            Interactive PostgREST Views &amp; SQL RPC Explorer
          </h2>

          <div className="flex flex-wrap gap-2">
            {POSTGREST_PRESETS.map((preset) => (
              <button
                key={preset.path}
                onClick={() => void runPostgrestQuery(preset.path)}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition ${
                  postgrestPath === preset.path
                    ? 'bg-[#1089ff] text-white'
                    : 'bg-[#f8f9fa] text-slate-700 hover:bg-slate-200'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runPostgrestQuery();
            }}
            className="mt-4 flex gap-2"
          >
            <div className="relative flex-1">
              <Terminal className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={postgrestPath}
                onChange={(e) => setPostgrestPath(e.target.value)}
                className="w-full rounded border border-slate-300 bg-[#f8f9fa] py-2.5 pr-3 pl-9 font-mono text-xs text-black focus:border-[#1089ff] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded bg-[#1089ff] px-5 py-2.5 text-xs font-bold text-white uppercase hover:bg-[#0070e0]"
            >
              Execute
            </button>
          </form>

          {postgrestSql && (
            <div className="mt-3 rounded border border-slate-200 bg-[#f8f9fa] px-3 py-2 font-mono text-[11px] text-[#1089ff]">
              SQL &rarr; {postgrestSql}
            </div>
          )}

          <pre className="mt-3 max-h-80 overflow-auto rounded border border-slate-200 bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
            {JSON.stringify(postgrestResponse, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
};
