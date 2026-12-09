import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  QrCode,
  RefreshCw,
  Send,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { apiFetch, getSavedSession, ShipmentRecord, switchDemoPersona, UserSession } from '../lib/api';
import {
  createScanUuid,
  flushOfflineQueue,
  loadOfflineQueue,
  OfflineScanItem,
  saveOfflineQueue,
  SyncItemResult,
} from '../lib/offlineQueue';

const SCANNER_QUEUE_KEY = 'swiftbox_scanner_offline_queue_v1';

interface WarehouseScannerProps {
  initialTrackingId?: string;
  onRefreshGlobal: () => void;
}

export const WarehouseScanner: React.FC<WarehouseScannerProps> = ({
  initialTrackingId,
  onRefreshGlobal,
}) => {
  const [site, setSite] = useState<'DC-A-SUNTER' | 'DC-B-BEKASI'>('DC-A-SUNTER');
  const [wifiOnline, setWifiOnline] = useState(true);
  const [session, setSession] = useState<UserSession | null>(() => getSavedSession('scanner'));
  const [trackingId, setTrackingId] = useState(initialTrackingId || 'SBX-JKT-260107');
  const [eventType, setEventType] = useState<'ARRIVED_AT_DC' | 'SORTED'>('ARRIVED_AT_DC');
  const [scanNotes, setScanNotes] = useState('Inbound cage verified at dock');
  const [offlineQueue, setOfflineQueue] = useState<OfflineScanItem[]>(() =>
    loadOfflineQueue(SCANNER_QUEUE_KEY)
  );
  const [lastResults, setLastResults] = useState<SyncItemResult[]>([]);
  const [lastSyncedScanId, setLastSyncedScanId] = useState<string | null>(null);
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const email = site === 'DC-A-SUNTER' ? 'dc.andi@swiftbox.co.id' : 'dc.sari@swiftbox.co.id';
    const deviceCode = site === 'DC-A-SUNTER' ? 'SCN-DCA-01' : 'SCN-DCB-02';
    void switchDemoPersona('scanner', email, deviceCode).then(setSession);
  }, [site]);

  useEffect(() => {
    if (initialTrackingId) {
      setTrackingId(initialTrackingId);
    }
  }, [initialTrackingId]);

  useEffect(() => {
    void apiFetch<{ shipments: ShipmentRecord[] }>('/api/shipments').then((res) => {
      if (res.ok) setShipments(res.data.shipments || []);
    });
  }, []);

  async function handleSubmitScan(e: React.FormEvent) {
    e.preventDefault();
    if (!session) return;
    const cleanTracking = trackingId.trim().toUpperCase();
    if (!cleanTracking) return;

    const scanId = createScanUuid();
    const item: OfflineScanItem = {
      scanId,
      trackingId: cleanTracking,
      eventType,
      siteOrRoute: site,
      occurredAt: new Date().toISOString(),
      scanNotes,
      wasOfflineQueued: !wifiOnline,
      attempts: 0,
    };

    if (!wifiOnline) {
      const nextQueue = [item, ...offlineQueue];
      saveOfflineQueue(SCANNER_QUEUE_KEY, nextQueue);
      setOfflineQueue(nextQueue);
      setLastResults([
        {
          scanId,
          trackingId: cleanTracking,
          httpStatus: 0,
          outcome: 'RETRY_LATER_503',
          message: `Wi-Fi OFFLINE — saved locally with scanId ${scanId.slice(0, 8)}...`,
        },
        ...lastResults.slice(0, 6),
      ]);
      return;
    }

    setBusy(true);
    const resp = await apiFetch('/api/scans', {
      method: 'POST',
      token: session.token,
      body: {
        scanId,
        trackingId: cleanTracking,
        eventType,
        siteOrRoute: site,
        occurredAt: item.occurredAt,
        scanNotes,
        wasOfflineQueued: false,
      },
    });
    setBusy(false);

    if (resp.status === 202) {
      setLastSyncedScanId(scanId);
      setLastResults([
        {
          scanId,
          trackingId: cleanTracking,
          httpStatus: 202,
          outcome: 'ACCEPTED_202',
          message: '202 ACCEPTED — buffered in SQS scan-upload-queue & synced to RDS.',
        },
        ...lastResults.slice(0, 6),
      ]);
      onRefreshGlobal();
    } else if (resp.status === 503) {
      const nextQueue = [
        { ...item, wasOfflineQueued: true, lastError: '503 SQS Down' },
        ...offlineQueue,
      ];
      saveOfflineQueue(SCANNER_QUEUE_KEY, nextQueue);
      setOfflineQueue(nextQueue);
      setLastResults([
        {
          scanId,
          trackingId: cleanTracking,
          httpStatus: 503,
          outcome: 'RETRY_LATER_503',
          message: '503 SERVICE_UNAVAILABLE — automatically saved to local offline queue.',
        },
        ...lastResults.slice(0, 6),
      ]);
    } else {
      setLastResults([
        {
          scanId,
          trackingId: cleanTracking,
          httpStatus: resp.status,
          outcome: resp.status === 401 ? 'UNAUTHORIZED_401' : 'ERROR',
          message: `${resp.status}: ${resp.data?.message || 'Scan failed'}`,
        },
        ...lastResults.slice(0, 6),
      ]);
    }
  }

  async function handleToggleWifi(nextOnline: boolean) {
    setWifiOnline(nextOnline);
    if (nextOnline && session && offlineQueue.length > 0) {
      setBusy(true);
      const flushed = await flushOfflineQueue(SCANNER_QUEUE_KEY, session.token);
      setBusy(false);
      setOfflineQueue(flushed.remaining);
      if (flushed.results.length > 0) {
        const lastAccepted = flushed.results.find((r) => r.httpStatus === 202);
        if (lastAccepted) setLastSyncedScanId(lastAccepted.scanId);
        setLastResults([...flushed.results, ...lastResults].slice(0, 8));
        onRefreshGlobal();
      }
    }
  }

  async function handleDuplicateRetryTest() {
    if (!session || !lastSyncedScanId) return;
    setBusy(true);
    const resp = await apiFetch('/api/scans', {
      method: 'POST',
      token: session.token,
      body: {
        scanId: lastSyncedScanId,
        trackingId: trackingId.trim().toUpperCase(),
        eventType,
        siteOrRoute: site,
        occurredAt: new Date().toISOString(),
        scanNotes: 'Duplicate retry simulation',
      },
    });
    setBusy(false);
    setLastResults([
      {
        scanId: lastSyncedScanId,
        trackingId: trackingId.trim().toUpperCase(),
        httpStatus: resp.status,
        outcome: resp.status === 409 ? 'DUPLICATE_409_CLEARED' : 'ERROR',
        message:
          resp.status === 409
            ? `409 DUPLICATE_SCAN — ${resp.data?.message}`
            : `HTTP ${resp.status}: ${resp.data?.message}`,
      },
      ...lastResults.slice(0, 6),
    ]);
  }

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#f8f9fa] py-10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-12">
          {/* Left: Clean Industrial Zebra Handheld Terminal */}
          <div className="lg:col-span-6">
            <div className="wb-card overflow-hidden rounded-2xl border-4 border-slate-800 bg-white p-6 shadow-xl">
              <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-3 w-3 rounded-full ${
                      wifiOnline ? 'bg-emerald-500' : 'animate-pulse bg-amber-500'
                    }`}
                  />
                  <span className="font-mono text-xs font-bold text-black">
                    ZEBRA TC52 · {session?.device?.deviceCode || 'SCN-DCA-01'}
                  </span>
                </div>
                <span className="rounded bg-[#1089ff] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                  App 1 · Warehouse
                </span>
              </div>

              {/* Wi-Fi Online/Offline Simulator */}
              <div className="mb-5 flex items-center justify-between rounded border border-slate-200 bg-[#f8f9fa] p-3.5">
                <div className="flex items-center gap-2.5">
                  {wifiOnline ? (
                    <Wifi className="h-5 w-5 text-emerald-600" />
                  ) : (
                    <WifiOff className="h-5 w-5 text-amber-600" />
                  )}
                  <div>
                    <div className="text-xs font-bold text-black">
                      Warehouse Wi-Fi: {wifiOnline ? 'CONNECTED' : 'OFFLINE (Local Buffer)'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {wifiOnline
                        ? 'POST /api/scans -> SQS (202 Accepted)'
                        : 'Saving scans locally with unique UUID scanId'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleWifi(!wifiOnline)}
                  className={`rounded px-3.5 py-1.5 text-xs font-bold text-white transition ${
                    wifiOnline
                      ? 'bg-[#ffc107] hover:bg-[#e0a800]'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {wifiOnline ? 'Drop Wi-Fi' : 'Reconnect Wi-Fi'}
                </button>
              </div>

              {/* Site Switcher */}
              <div className="mb-4 grid grid-cols-2 gap-2">
                {(['DC-A-SUNTER', 'DC-B-BEKASI'] as const).map((dc) => (
                  <button
                    key={dc}
                    type="button"
                    onClick={() => setSite(dc)}
                    className={`rounded py-2.5 font-mono text-xs font-bold transition ${
                      site === dc
                        ? 'bg-[#1089ff] text-white'
                        : 'border border-slate-200 bg-[#f8f9fa] text-slate-700 hover:border-[#1089ff]'
                    }`}
                  >
                    {dc}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSubmitScan} className="space-y-4">
                <div>
                  <label className="mb-1 block font-mono text-[11px] font-semibold text-slate-600 uppercase">
                    Barcode / Tracking ID
                  </label>
                  <div className="relative">
                    <QrCode className="pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-[#1089ff]" />
                    <input
                      value={trackingId}
                      onChange={(e) => setTrackingId(e.target.value)}
                      className="w-full rounded border border-slate-300 bg-white py-3 pr-3 pl-10 font-mono text-base font-bold text-black focus:border-[#1089ff] focus:outline-none"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {shipments.slice(0, 5).map((s) => (
                      <button
                        key={s.tracking_id}
                        type="button"
                        onClick={() => setTrackingId(s.tracking_id)}
                        className="rounded border border-slate-200 bg-[#f8f9fa] px-2 py-0.5 font-mono text-[10px] text-slate-700 hover:border-[#1089ff] hover:text-[#1089ff]"
                      >
                        {s.tracking_id}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(['ARRIVED_AT_DC', 'SORTED'] as const).map((ev) => (
                    <button
                      key={ev}
                      type="button"
                      onClick={() => setEventType(ev)}
                      className={`rounded border py-2.5 font-mono text-xs font-bold ${
                        eventType === ev
                          ? 'border-[#1089ff] bg-blue-50 text-[#1089ff]'
                          : 'border-slate-200 bg-[#f8f9fa] text-slate-600'
                      }`}
                    >
                      {ev}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[11px] font-semibold text-slate-600 uppercase">
                    Dock / Cage Notes
                  </label>
                  <input
                    value={scanNotes}
                    onChange={(e) => setScanNotes(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs text-black focus:border-[#1089ff] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded bg-[#1089ff] py-3.5 text-sm font-bold tracking-wide text-white uppercase shadow transition hover:bg-[#0070e0] disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  {wifiOnline ? 'Scan & Upload to SQS' : 'Save Scan to Offline Queue'}
                </button>
              </form>

              <div className="mt-4 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={!lastSyncedScanId || busy}
                  onClick={handleDuplicateRetryTest}
                  className="flex w-full items-center justify-center gap-2 rounded border border-[#1089ff] bg-white py-2.5 text-xs font-bold text-[#1089ff] transition hover:bg-blue-50 disabled:opacity-40"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Test Duplicate Retry (409 DUPLICATE_SCAN)
                </button>
              </div>
            </div>
          </div>

          {/* Right: Offline Buffer & Contract 1 HTTP Response Feed */}
          <div className="space-y-6 lg:col-span-6">
            <div className="wb-card rounded p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display heading-wb text-xl font-bold uppercase">
                    Device Offline Queue ({offlineQueue.length})
                  </h2>
                </div>
                {offlineQueue.length > 0 && (
                  <div className="flex gap-2">
                    {wifiOnline && session && (
                      <button
                        onClick={() => void handleToggleWifi(true)}
                        className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Flush Now
                      </button>
                    )}
                    <button
                      onClick={() => {
                        saveOfflineQueue(SCANNER_QUEUE_KEY, []);
                        setOfflineQueue([]);
                      }}
                      className="rounded border border-slate-200 p-1.5 text-slate-500 hover:text-rose-600"
                      title="Clear queue"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                {offlineQueue.length === 0 ? (
                  <div className="rounded bg-[#f8f9fa] p-4 text-xs text-slate-500">
                    Offline queue is empty. Toggle <strong>Drop Wi-Fi</strong> and scan a parcel to
                    observe local buffering.
                  </div>
                ) : (
                  offlineQueue.map((item) => (
                    <div
                      key={item.scanId}
                      className="rounded border border-amber-200 bg-amber-50 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between font-mono font-bold text-black">
                        <span>
                          {item.trackingId} · {item.eventType}
                        </span>
                        <span className="text-amber-700">{item.siteOrRoute}</span>
                      </div>
                      <div className="mt-1 font-mono text-[11px] text-slate-600">
                        scanId: {item.scanId}
                      </div>
                      {item.lastError && (
                        <div className="mt-1 text-[11px] font-semibold text-rose-600">
                          {item.lastError}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="wb-card rounded p-6">
              <h2 className="font-display heading-wb text-xl font-bold uppercase">
                Contract 1 API Responses (POST /api/scans)
              </h2>
              <div className="space-y-2.5">
                {lastResults.length === 0 ? (
                  <div className="rounded bg-[#f8f9fa] p-4 text-xs text-slate-500">
                    Submit a scan on the handheld terminal to inspect real HTTP status codes (202,
                    409, 401, 503).
                  </div>
                ) : (
                  lastResults.map((res, idx) => (
                    <div
                      key={`${res.scanId}-${idx}`}
                      className={`rounded border p-3 text-xs ${
                        res.httpStatus === 202
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : res.httpStatus === 409
                          ? 'border-blue-200 bg-blue-50 text-blue-900'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono font-bold">
                        <span className="flex items-center gap-1.5">
                          {res.httpStatus === 202 ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <AlertTriangle className="h-4 w-4 text-amber-600" />
                          )}
                          {res.trackingId}
                        </span>
                        <span>HTTP {res.httpStatus || 'LOCAL'}</span>
                      </div>
                      <div className="mt-1">{res.message}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
