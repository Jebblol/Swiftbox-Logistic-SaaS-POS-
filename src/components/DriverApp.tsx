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
    <div className="min-h-[calc(100vh-140px)] bg-[#f8f9fa] py-10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid items-start gap-8 lg:grid-cols-12">
          {/* Left: Clean Smartphone BYOD Frame */}
          <div className="flex justify-center lg:col-span-5">
            <div className="w-full max-w-[390px] overflow-hidden rounded-[2.6rem] border-[6px] border-slate-900 bg-white shadow-2xl">
              {/* Blue Mobile Header */}
              <div className="bg-[#1089ff] px-5 pt-4 pb-3 text-white">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span>SwiftBox BYOD</span>
                  <span className="flex items-center gap-1">
                    {signalOnline ? (
                      <Signal className="h-3.5 w-3.5" />
                    ) : (
                      <SignalZero className="h-3.5 w-3.5 text-amber-200" />
                    )}
                    {signalOnline ? '4G LTE' : 'Dead Zone'}
                  </span>
                </div>
              </div>

              <div className="space-y-3.5 p-4">
                <div>
                  <label className="mb-1 block text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                    Active Courier Phone (Test Revoked 401)
                  </label>
                  <select
                    value={selectedPersona}
                    onChange={(e) => setSelectedPersona(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-black"
                  >
                    {DRIVER_PERSONAS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 4G Signal Toggle */}
                <div className="flex items-center justify-between rounded border border-slate-200 bg-[#f8f9fa] px-3 py-2.5 text-xs">
                  <div>
                    <div className="font-bold text-black">
                      Mobile 4G: {signalOnline ? 'ONLINE' : 'DEAD ZONE'}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Offline buffer: {offlineQueue.length} item(s)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleSignal(!signalOnline)}
                    className={`rounded px-2.5 py-1 text-[11px] font-bold text-white ${
                      signalOnline ? 'bg-[#ffc107]' : 'bg-emerald-600'
                    }`}
                  >
                    {signalOnline ? 'Simulate Dead Zone' : 'Restore 4G'}
                  </button>
                </div>

                {/* Active Stop Card */}
                <div className="rounded border border-blue-200 bg-blue-50/70 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#1089ff]">{selectedTracking}</span>
                    <span className="rounded bg-[#1089ff] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      {activeParcel?.current_status || 'PENDING'}
                    </span>
                  </div>
                  {activeParcel && (
                    <div className="mt-2 space-y-1 text-[11px] text-slate-700">
                      <div className="font-bold text-black">{activeParcel.recipient_name}</div>
                      <div className="flex items-start gap-1">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1089ff]" />
                        <span>{activeParcel.recipient_address}</span>
                      </div>
                      <div className="flex items-center gap-1 text-slate-500">
                        <Phone className="h-3 w-3" />
                        <span>{activeParcel.recipient_phone}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* PoD Signoff & Photo Upload */}
                <div className="space-y-2 rounded border border-slate-200 bg-[#f8f9fa] p-3 text-xs">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase">
                    Proof-of-Delivery (S3 swiftbox-pod-photos)
                  </label>
                  <input
                    value={recipientSignoff}
                    onChange={(e) => setRecipientSignoff(e.target.value)}
                    placeholder="Recipient / Security Name"
                    className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-black"
                  />
                  <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-dashed border-slate-300 bg-white py-2 text-[11px] text-slate-700 hover:border-[#1089ff]">
                    <Upload className="h-3.5 w-3.5 text-[#1089ff]" />
                    {podDataUrl ? 'Custom Photo Ready ✓' : 'Optional: Upload Photo (or auto-capture)'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void sendDriverEvent('OUT_FOR_DELIVERY')}
                    className="rounded bg-[#1089ff] py-2.5 text-xs font-bold text-white hover:bg-[#0070e0] disabled:opacity-50"
                  >
                    Out For Delivery
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void sendDriverEvent('DELIVERY_FAILED')}
                    className="rounded bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    Failed Attempt
                  </button>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void sendDriverEvent('DELIVERED', true)}
                  className="flex w-full items-center justify-center gap-2 rounded bg-emerald-600 py-3 text-xs font-bold tracking-wide text-white uppercase hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" />
                  Deliver + Upload S3 PoD Photo
                </button>
              </div>
            </div>
          </div>

          {/* Right: Route Manifest & Live Response Feed */}
          <div className="space-y-6 lg:col-span-7">
            <div className="wb-card rounded p-6">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1089ff] uppercase">
                    <Smartphone className="h-4 w-4" />
                    App 2 · Driver BYOD Manifest
                  </div>
                  <h2 className="font-display heading-wb mt-1 text-2xl font-bold uppercase">
                    Tap Any Stop to Load Into Courier Phone
                  </h2>
                </div>
                <span className="rounded border border-slate-200 bg-[#f8f9fa] px-3 py-1 font-mono text-xs font-semibold text-black">
                  {session?.device?.deviceCode}
                </span>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {shipments.slice(0, 6).map((s) => (
                  <button
                    key={s.tracking_id}
                    onClick={() => {
                      setSelectedTracking(s.tracking_id);
                      setRecipientSignoff(`${s.recipient_name} (Front Desk)`);
                    }}
                    className={`rounded border p-3 text-left text-xs transition ${
                      selectedTracking === s.tracking_id
                        ? 'border-[#1089ff] bg-blue-50 ring-1 ring-[#1089ff]'
                        : 'border-slate-200 bg-[#f8f9fa] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono font-bold text-black">
                      <span>{s.tracking_id}</span>
                      <span className="text-[10px] text-[#1089ff]">{s.current_status}</span>
                    </div>
                    <div className="mt-1 font-semibold text-black">{s.recipient_name}</div>
                    <div className="truncate text-slate-500">{s.recipient_address}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="wb-card rounded p-6">
              <h3 className="font-display heading-wb text-lg font-bold uppercase">
                Driver Sync &amp; Security Responses
              </h3>
              <div className="space-y-2.5">
                {feed.length === 0 ? (
                  <div className="rounded bg-[#f8f9fa] p-4 text-xs text-slate-500">
                    Tap <strong>Deliver + Upload S3 PoD Photo</strong> or switch to{' '}
                    <strong>Budi · Lost Realme C55</strong> to see instant{' '}
                    <code className="font-bold text-rose-600">401 UNAUTHORIZED</code> lockout!
                  </div>
                ) : (
                  feed.map((item, idx) => (
                    <div
                      key={`${item.scanId}-${idx}`}
                      className={`rounded border p-3 text-xs ${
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
    </div>
  );
};
