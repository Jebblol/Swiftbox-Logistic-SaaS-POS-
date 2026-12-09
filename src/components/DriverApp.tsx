import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  MapPin,
  Phone,
  Signal,
  SignalZero,
  Smartphone,
  Upload,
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

const DRIVER_QUEUE_KEY = 'swiftbox_driver_offline_queue_v1';

interface DriverAppProps {
  initialTrackingId?: string;
  onRefreshGlobal: () => void;
}

const DRIVER_PERSONAS = [
  {
    id: 'budi-active',
    label: 'Budi · Xiaomi Redmi Note 13 (ACTIVE)',
    email: 'driver.budi@swiftbox.co.id',
    deviceCode: 'BYOD-DRV-105',
  },
  {
    id: 'dimas-active',
    label: 'Dimas · Samsung Galaxy A54 (ACTIVE)',
    email: 'driver.dimas@swiftbox.co.id',
    deviceCode: 'BYOD-DRV-108',
  },
  {
    id: 'budi-revoked',
    label: 'Budi · Lost Realme C55 (REVOKED 401 Test)',
    email: 'driver.budi@swiftbox.co.id',
    deviceCode: 'BYOD-DRV-OLD',
  },
];

export const DriverApp: React.FC<DriverAppProps> = ({
  initialTrackingId,
  onRefreshGlobal,
}) => {
  const [selectedPersona, setSelectedPersona] = useState('budi-active');
  const [session, setSession] = useState<UserSession | null>(() => getSavedSession('driver'));
  const [signalOnline, setSignalOnline] = useState(true);
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [selectedTracking, setSelectedTracking] = useState(initialTrackingId || 'SBX-JKT-260102');
  const [recipientSignoff, setRecipientSignoff] = useState('Ayu Lestari (Lobby)');
  const [podDataUrl, setPodDataUrl] = useState<string | undefined>(undefined);
  const [offlineQueue, setOfflineQueue] = useState<OfflineScanItem[]>(() =>
    loadOfflineQueue(DRIVER_QUEUE_KEY)
  );
  const [feed, setFeed] = useState<SyncItemResult[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const p = DRIVER_PERSONAS.find((d) => d.id === selectedPersona) || DRIVER_PERSONAS[0];
    void switchDemoPersona('driver', p.email, p.deviceCode).then(setSession);
  }, [selectedPersona]);

  useEffect(() => {
    if (initialTrackingId) setSelectedTracking(initialTrackingId);
  }, [initialTrackingId]);

  useEffect(() => {
    void loadManifest();
  }, []);

  async function loadManifest() {
    const res = await apiFetch<{ shipments: ShipmentRecord[] }>('/api/shipments');
    if (res.ok) setShipments(res.data.shipments || []);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPodDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function sendDriverEvent(
    eventType: 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'DELIVERY_FAILED',
    withGeneratedPod = false
  ) {
    if (!session || !selectedTracking) return;
    const trackingId = selectedTracking.trim().toUpperCase();
    const scanId = createScanUuid();
    const route = session.user.assignedZone || 'ROUTE-JKT-04';

    const item: OfflineScanItem = {
      scanId,
      trackingId,
      eventType,
      siteOrRoute: route,
      occurredAt: new Date().toISOString(),
      podPhotoDataUrl: eventType === 'DELIVERED' ? podDataUrl : undefined,
      generateDemoPod: eventType === 'DELIVERED' && (withGeneratedPod || !podDataUrl),
      recipientSignoff: eventType === 'DELIVERED' ? recipientSignoff : undefined,
      scanNotes:
        eventType === 'DELIVERY_FAILED'
          ? 'Recipient unavailable — reschedule requested'
          : 'Updated from Driver BYOD App',
      wasOfflineQueued: !signalOnline,
      attempts: 0,
    };

    if (!signalOnline) {
      const next = [item, ...offlineQueue];
      saveOfflineQueue(DRIVER_QUEUE_KEY, next);
      setOfflineQueue(next);
      setFeed([
        {
          scanId,
          trackingId,
          httpStatus: 0,
          outcome: 'RETRY_LATER_503',
          message: `4G OFFLINE — ${eventType} queued on phone (${scanId.slice(0, 8)}...).`,
        },
        ...feed.slice(0, 5),
      ]);
      return;
    }

    setBusy(true);
    const resp = await apiFetch('/api/scans', {
      method: 'POST',
      token: session.token,
      body: {
        scanId,
        trackingId,
        eventType,
        siteOrRoute: route,
        occurredAt: item.occurredAt,
        podPhotoDataUrl: item.podPhotoDataUrl,
        generateDemoPod: item.generateDemoPod,
        recipientSignoff: item.recipientSignoff,
        scanNotes: item.scanNotes,
        wasOfflineQueued: false,
      },
    });
    setBusy(false);

    if (resp.status === 202) {
      setPodDataUrl(undefined);
      setFeed([
        {
          scanId,
          trackingId,
          httpStatus: 202,
          outcome: 'ACCEPTED_202',
          message:
            eventType === 'DELIVERED'
              ? '202 ACCEPTED — Delivered + PoD photo uploaded to S3 swiftbox-pod-photos!'
              : `202 ACCEPTED — ${eventType} queued to SQS.`,
        },
        ...feed.slice(0, 5),
      ]);
      setTimeout(() => {
        void loadManifest();
        onRefreshGlobal();
      }, 1700);
    } else if (resp.status === 401) {
      setFeed([
        {
          scanId,
          trackingId,
          httpStatus: 401,
          outcome: 'UNAUTHORIZED_401',
          message: `401 UNAUTHORIZED (${resp.data?.code || 'REVOKED'}) — ${resp.data?.message}`,
        },
        ...feed.slice(0, 5),
      ]);
    } else {
      setFeed([
        {
          scanId,
          trackingId,
          httpStatus: resp.status,
          outcome: 'ERROR',
          message: `${resp.status}: ${resp.data?.message || 'Update failed'}`,
        },
        ...feed.slice(0, 5),
      ]);
    }
  }

  async function toggleSignal(online: boolean) {
    setSignalOnline(online);
    if (online && session && offlineQueue.length > 0) {
      setBusy(true);
      const flushed = await flushOfflineQueue(DRIVER_QUEUE_KEY, session.token);
      setBusy(false);
      setOfflineQueue(flushed.remaining);
      if (flushed.results.length > 0) {
        setFeed([...flushed.results, ...feed].slice(0, 6));
        setTimeout(() => {
          void loadManifest();
          onRefreshGlobal();
        }, 1700);
      }
    }
  }

  const activeParcel = shipments.find((s) => s.tracking_id === selectedTracking);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="grid items-start gap-8 lg:grid-cols-12">
        {/* Left: Realistic Smartphone BYOD Frame */}
        <div className="flex justify-center lg:col-span-5">
          <div className="w-full max-w-[390px] overflow-hidden rounded-[2.6rem] border-[6px] border-slate-900 bg-slate-950 p-3 text-white shadow-2xl">
            {/* Notch & Status Bar */}
            <div className="mb-3 flex items-center justify-between px-3 pt-1 text-[11px] font-semibold text-slate-300">
              <span>SwiftBox BYOD</span>
              <div className="h-4 w-24 rounded-full bg-slate-800" />
              <span className="flex items-center gap-1">
                {signalOnline ? (
                  <Signal className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <SignalZero className="h-3.5 w-3.5 text-rose-400" />
                )}
                {signalOnline ? '4G' : 'No Signal'}
              </span>
            </div>

            <div className="space-y-3.5 rounded-[1.8rem] bg-slate-900 p-4">
              {/* Persona / Device Selector */}
              <div>
                <label className="mb-1 block text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  Active Courier Phone (Test Revoked 401!)
                </label>
                <select
                  value={selectedPersona}
                  onChange={(e) => setSelectedPersona(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-white"
                >
                  {DRIVER_PERSONAS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 4G Signal Toggle */}
              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs">
                <div>
                  <div className="font-bold">
                    Mobile 4G: {signalOnline ? 'ONLINE' : 'DEAD ZONE'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Offline buffer: {offlineQueue.length} item(s)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void toggleSignal(!signalOnline)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    signalOnline
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-emerald-500 text-slate-950'
                  }`}
                >
                  {signalOnline ? 'Simulate Dead Zone' : 'Restore 4G'}
                </button>
              </div>

              {/* Active Stop Card */}
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/40 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-amber-300">{selectedTracking}</span>
                  <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px]">
                    {activeParcel?.current_status || 'PENDING'}
                  </span>
                </div>
                {activeParcel && (
                  <div className="mt-2 space-y-1 text-[11px] text-slate-300">
                    <div className="font-semibold text-white">{activeParcel.recipient_name}</div>
                    <div className="flex items-start gap-1">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" />
                      <span>{activeParcel.recipient_address}</span>
                    </div>
                    <div className="flex items-center gap-1 text-slate-400">
                      <Phone className="h-3 w-3" />
                      <span>{activeParcel.recipient_phone}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* PoD Signoff & Photo Upload */}
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs">
                <label className="block text-[10px] font-bold text-slate-400 uppercase">
                  Proof-of-Delivery (S3 swiftbox-pod-photos)
                </label>
                <input
                  value={recipientSignoff}
                  onChange={(e) => setRecipientSignoff(e.target.value)}
                  placeholder="Recipient / Security Name"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                />
                <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-700 bg-slate-900 py-2 text-[11px] text-slate-300 hover:border-amber-400">
                  <Upload className="h-3.5 w-3.5 text-amber-400" />
                  {podDataUrl ? 'Custom Photo Ready ✓' : 'Optional: Upload Photo (or auto-capture)'}
                  <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                </label>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void sendDriverEvent('OUT_FOR_DELIVERY')}
                  className="rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  Out For Delivery
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void sendDriverEvent('DELIVERY_FAILED')}
                  className="rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  Failed Attempt
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void sendDriverEvent('DELIVERED', true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-bold tracking-wide text-slate-950 uppercase hover:bg-emerald-400 disabled:opacity-50"
              >
                <Camera className="h-4 w-4" />
                Deliver + Upload S3 PoD Photo
              </button>
            </div>
          </div>
        </div>

        {/* Right: Route Manifest & Live Response Feed */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-600 uppercase">
                  <Smartphone className="h-4 w-4" />
                  App 2 · Driver BYOD Manifest
                </div>
                <h2 className="font-display mt-1 text-2xl font-bold text-slate-900 uppercase">
                  Tap Any Stop to Load Into Courier Phone
                </h2>
              </div>
              <span className="rounded-lg bg-slate-100 px-3 py-1 font-mono text-xs font-semibold text-slate-700">
                {session?.device?.deviceCode}
              </span>
            </div>

            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {shipments.slice(0, 6).map((s) => (
                <button
                  key={s.tracking_id}
                  onClick={() => {
                    setSelectedTracking(s.tracking_id);
                    setRecipientSignoff(`${s.recipient_name} (Front Desk)`);
                  }}
                  className={`rounded-xl border p-3 text-left text-xs transition ${
                    selectedTracking === s.tracking_id
                      ? 'border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600'
                      : 'border-slate-200 bg-slate-50 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono font-bold text-slate-900">
                    <span>{s.tracking_id}</span>
                    <span className="text-[10px] text-indigo-700">{s.current_status}</span>
                  </div>
                  <div className="mt-1 font-semibold text-slate-800">{s.recipient_name}</div>
                  <div className="truncate text-slate-500">{s.recipient_address}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h3 className="font-display text-lg font-bold text-slate-900 uppercase">
              Driver Sync &amp; Security Responses
            </h3>
            <div className="mt-3 space-y-2.5">
              {feed.length === 0 ? (
                <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">
                  Tap <strong>Deliver + Upload S3 PoD Photo</strong> or switch to{' '}
                  <strong>Budi · Lost Realme C55</strong> to see instant{' '}
                  <code className="font-bold text-rose-600">401 UNAUTHORIZED</code> lockout!
                </div>
              ) : (
                feed.map((item, idx) => (
                  <div
                    key={`${item.scanId}-${idx}`}
                    className={`rounded-xl border p-3 text-xs ${
                      item.httpStatus === 401
                        ? 'border-rose-300 bg-rose-50 text-rose-900'
                        : item.httpStatus === 202
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono font-bold">
                      <span className="flex items-center gap-1.5">
                        {item.httpStatus === 401 ? (
                          <AlertOctagon className="h-4 w-4 text-rose-600" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        )}
                        {item.trackingId}
                      </span>
                      <span>HTTP {item.httpStatus || 'LOCAL'}</span>
                    </div>
                    <div className="mt-1">{item.message}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
