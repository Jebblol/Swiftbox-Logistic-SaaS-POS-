import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  Lock,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Truck,
  X,
} from 'lucide-react';
import {
  apiFetch,
  ScanRecord,
  ShipmentRecord,
  UserSession,
} from '../lib/api';
import { triggerSantaEasterEgg } from './SantaEasterEgg';

interface AdminPortalProps {
  mode: 'cs' | 'admin';
  session: UserSession;
  initialTrackingId?: string;
  initialZone?: string;
  onRefreshGlobal: () => void;
  onAdminSessionChange?: (session: UserSession) => void;
  onOpenAdminLogin?: () => void;
}

interface DeviceRow {
  device_id: string;
  device_code: string;
  device_name: string;
  device_type: string;
  os_version: string;
  device_status: 'ACTIVE' | 'REVOKED';
  revoked_reason: string | null;
  last_seen_at: string;
  full_name: string;
  email: string;
  role: string;
  assigned_zone: string;
}

const STEP_ORDER = ['CREATED', 'ARRIVED_AT_DC', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;

export const AdminPortal: React.FC<AdminPortalProps> = ({
  mode,
  session: externalSession,
  initialTrackingId,
  initialZone,
  onRefreshGlobal,
  onAdminSessionChange,
  onOpenAdminLogin,
}) => {
  const [subTab, setSubTab] = useState<'tracking' | 'dispatch' | 'security'>(
    mode === 'admin' ? 'security' : 'tracking'
  );
  const [session, setSession] = useState<UserSession>(externalSession);
  const [searchId, setSearchId] = useState(initialTrackingId || 'SBX-JKT-260101');
  const [lookupResult, setLookupResult] = useState<{
    shipment: ShipmentRecord;
    scans: ScanRecord[];
    lookupLatencyMs: number;
  } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [podLightbox, setPodLightbox] = useState<string | null>(null);

  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [zoneFilter, setZoneFilter] = useState(initialZone || 'ALL');
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [mfaCode, setMfaCode] = useState('290270');
  const [securityBanner, setSecurityBanner] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);

  const [newForm, setNewForm] = useState({
    senderName: 'Blibli Fulfillment Sunter',
    recipientName: '',
    recipientPhone: '+62 812-7700-1122',
    recipientAddress: '',
    destinationZone: 'South Jakarta',
    serviceTier: 'SAME_DAY',
    weightKg: '1.2',
  });

  useEffect(() => {
    setSession(externalSession);
  }, [externalSession]);

  useEffect(() => {
    setSubTab(mode === 'admin' ? 'security' : 'tracking');
  }, [mode]);

  useEffect(() => {
    if (initialTrackingId && mode === 'cs') {
      setSearchId(initialTrackingId);
      setSubTab('tracking');
      void runLookup(initialTrackingId);
    }
  }, [initialTrackingId, mode]);

  useEffect(() => {
    if (initialZone && mode === 'cs') {
      setZoneFilter(initialZone === 'All Zones' ? 'ALL' : initialZone);
      setSubTab('dispatch');
    }
  }, [initialZone, mode]);

  useEffect(() => {
    void runLookup(searchId);
    void loadShipments();
  }, []);

  useEffect(() => {
    if (session?.user.role === 'ADMIN') {
      void loadDevices();
    }
  }, [session?.token, session?.user.role, subTab]);

  useEffect(() => {
    void loadShipments();
  }, [statusFilter, zoneFilter]);

  async function runLookup(idToFind = searchId) {
    const clean = idToFind.trim().toUpperCase();
    if (!clean) return;
    setLookupError(null);
    const res = await apiFetch<any>(`/api/shipments/${encodeURIComponent(clean)}`);
    if (!res.ok) {
      setLookupResult(null);
      setLookupError(res.data?.message || `Parcel ${clean} not found.`);
      return;
    }
    setLookupResult({
      shipment: res.data.shipment,
      scans: res.data.scans || [],
      lookupLatencyMs: res.data.lookupLatencyMs ?? 3.5,
    });
  }

  async function loadShipments() {
    const params = new URLSearchParams();
    if (statusFilter !== 'ALL') params.set('status', statusFilter);
    if (zoneFilter !== 'ALL') params.set('zone', zoneFilter);
    const res = await apiFetch<{ shipments: ShipmentRecord[] }>(`/api/shipments?${params.toString()}`);
    if (res.ok) {
      setShipments(res.data.shipments || []);
    }
  }

  async function loadDevices() {
    if (session.user.role !== 'ADMIN') return;
    const res = await apiFetch<{ devices: DeviceRow[] }>('/api/users/devices', {
      token: session.token,
    });
    if (res.ok) {
      setDevices(res.data.devices || []);
    }
  }

  async function verifyAdminMfa() {
    if (!session) return;
    const res = await apiFetch<{ mfaVerified: boolean; token: string; message: string }>(
      '/api/auth/mfa/verify',
      {
        method: 'POST',
        token: session.token,
        body: { code: mfaCode },
      }
    );
    if (!res.ok) {
      setSecurityBanner((res.data as any)?.message || 'Invalid MFA code.');
      return;
    }
    const updated: UserSession = {
      ...session,
      token: res.data.token,
      user: { ...session.user, mfaVerified: true },
    };
    localStorage.setItem('swiftbox_session_admin', JSON.stringify(updated));
    setSession(updated);
    onAdminSessionChange?.(updated);
    setSecurityBanner('Admin 6-digit MFA verified. You can now revoke or restore field devices.');
  }

  async function toggleDeviceStatus(device: DeviceRow) {
    if (!session) return;
    const isRevoking = device.device_status === 'ACTIVE';
    const endpoint = isRevoking
      ? `/api/users/devices/${device.device_id}/revoke`
      : `/api/users/devices/${device.device_id}/restore`;

    const res = await apiFetch<any>(endpoint, {
      method: 'POST',
      token: session.token,
      body: isRevoking ? { reason: 'Revoked from Admin Security Console (Lost Phone Demo)' } : {},
    });

    if (!res.ok) {
      setSecurityBanner(res.data?.message || 'Unable to update device status.');
      return;
    }
    setSecurityBanner(res.data?.message || 'Device status updated.');
    await loadDevices();
    onRefreshGlobal();
  }

  async function handleCreateDispatch(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch<{ shipment: ShipmentRecord }>('/api/shipments', {
      method: 'POST',
      body: {
        ...newForm,
        senderOrigin: 'Jakarta Central Hub',
        weightKg: Number(newForm.weightKg) || 1.2,
      },
    });
    if (res.ok) {
      setShowNewModal(false);
      setNewForm({ ...newForm, recipientName: '', recipientAddress: '' });
      await loadShipments();
      setSearchId(res.data.shipment.tracking_id);
      await runLookup(res.data.shipment.tracking_id);
      onRefreshGlobal();
    }
  }

  const activeStepIndex = (status: string) => {
    if (status === 'SORTED') return 1;
    const idx = STEP_ORDER.indexOf(status as any);
    return idx === -1 ? 1 : idx;
  };

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#f8f9fa] py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* Header Bar */}
        <div className="wb-card mb-6 flex flex-wrap items-center justify-between gap-4 rounded p-6">
          <div>
            <span className="font-serif-accent text-xl text-[#1089ff]">
              Admin &amp; Customer Service
            </span>
            <h1 className="font-display text-2xl font-bold text-black uppercase sm:text-3xl">
              Live Tracking, Dispatch &amp; Security Console
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded border border-slate-200 bg-[#f8f9fa] px-3.5 py-2 text-xs">
              <div className="font-bold text-black">{session?.user.fullName}</div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <span className="font-mono">{session?.device?.deviceCode}</span>
                <span>·</span>
                {session?.user.mfaVerified ? (
                  <span className="font-bold text-emerald-600">MFA Verified</span>
                ) : (
                  <span className="font-bold text-amber-600">MFA Pending</span>
                )}
              </div>
            </div>
            <button
              onClick={() => setShowNewModal(true)}
              className="inline-flex items-center gap-1.5 rounded bg-[#1089ff] px-5 py-2.5 text-xs font-bold tracking-wider text-white uppercase transition hover:bg-[#0070e0]"
            >
              <Plus className="h-4 w-4" />
              New Dispatch
            </button>
          </div>
        </div>

        {/* Sub-Navigation Pills */}
        <div className="mb-6 flex flex-wrap gap-2">
          {[
            { id: 'tracking', label: 'Live Parcel Lookup (<1s)', icon: Search },
            { id: 'dispatch', label: `Dispatch Board (${shipments.length})`, icon: Truck },
            { id: 'security', label: 'Security · Admin MFA & Device Revocation', icon: ShieldAlert },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setSubTab(tab.id as any)}
                className={`inline-flex items-center gap-2 rounded px-4 py-2.5 text-xs font-bold tracking-wide uppercase transition ${
                  active
                    ? 'bg-[#1089ff] text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-700 hover:border-[#1089ff] hover:text-[#1089ff]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: LIVE TRACKING */}
        {subTab === 'tracking' && (
          <div className="space-y-6">
            <div className="wb-card rounded p-6">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runLookup();
                }}
                className="flex flex-wrap gap-3"
              >
                <div className="relative min-w-[260px] flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={searchId}
                    onChange={(e) => setSearchId(e.target.value)}
                    placeholder="GET /api/shipments/{trackingId} — e.g. SBX-JKT-260101"
                    className="w-full rounded border border-slate-300 bg-white py-3 pr-4 pl-10 font-mono text-sm text-black focus:border-[#1089ff] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded bg-[#1089ff] px-7 py-3 text-sm font-bold text-white uppercase transition hover:bg-[#0070e0]"
                >
                  Check Status
                </button>
              </form>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500">Quick select:</span>
                {shipments.slice(0, 6).map((s) => (
                  <button
                    key={s.tracking_id}
                    onClick={() => {
                      setSearchId(s.tracking_id);
                      void runLookup(s.tracking_id);
                    }}
                    className="rounded border border-slate-200 bg-[#f8f9fa] px-2.5 py-1 font-mono text-[11px] font-medium text-slate-700 hover:border-[#1089ff] hover:text-[#1089ff]"
                  >
                    {s.tracking_id}
                  </button>
                ))}
              </div>
            </div>

            {lookupError && (
              <div className="rounded border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
                <strong>404 NOT_FOUND:</strong> {lookupError}
              </div>
            )}

            {lookupResult && (
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="space-y-6 lg:col-span-8">
                  <div className="wb-card rounded p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-xl font-bold text-black">
                            {lookupResult.shipment.tracking_id}
                          </span>
                          <span className="rounded bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-700 border border-emerald-200">
                            {lookupResult.lookupLatencyMs} ms (&lt;1s SLA)
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {lookupResult.shipment.vendor_id} · Ref{' '}
                          <span className="font-mono">{lookupResult.shipment.vendor_order_ref}</span>
                        </div>
                      </div>
                      <span className="rounded bg-[#1089ff] px-3 py-1 font-mono text-xs font-bold text-white">
                        {lookupResult.shipment.current_status}
                      </span>
                    </div>

                    <div className="my-6 grid grid-cols-4 gap-2">
                      {STEP_ORDER.map((step, idx) => {
                        const reached = idx <= activeStepIndex(lookupResult.shipment.current_status);
                        return (
                          <div key={step} className="text-center">
                            <div
                              className={`mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                                reached ? 'bg-[#1089ff] text-white' : 'bg-slate-200 text-slate-500'
                              }`}
                            >
                              {reached ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                            </div>
                            <div className="font-mono text-[10px] font-semibold text-slate-700">
                              {step}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="grid gap-4 rounded bg-[#f8f9fa] p-4 text-xs sm:grid-cols-2 border border-slate-200/70">
                      <div>
                        <div className="font-semibold text-slate-500 uppercase">Recipient</div>
                        <div className="mt-1 font-bold text-black">
                          {lookupResult.shipment.recipient_name}
                        </div>
                        <div className="text-slate-600">{lookupResult.shipment.recipient_address}</div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-500 uppercase">
                          Active Site / Driver
                        </div>
                        <div className="mt-1 font-mono font-bold text-[#1089ff]">
                          {lookupResult.shipment.current_site_or_route}
                        </div>
                        <div className="text-slate-600">
                          {lookupResult.shipment.assigned_driver_name || 'Unassigned'}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="wb-card rounded p-6">
                    <h3 className="font-display heading-wb text-lg font-bold uppercase">
                      Parcel Scan Audit Trail ({lookupResult.scans.length})
                    </h3>
                    <div className="space-y-3">
                      {lookupResult.scans.length === 0 ? (
                        <div className="rounded bg-[#f8f9fa] p-4 text-xs text-slate-500">
                          No scan events recorded yet — parcel is awaiting intake scan.
                        </div>
                      ) : (
                        lookupResult.scans.map((scan) => (
                          <div
                            key={scan.scan_id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-[#f8f9fa] p-3.5 text-xs"
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-[#1089ff]">
                                  {scan.event_type}
                                </span>
                                <span className="text-slate-500">@ {scan.site_or_route}</span>
                                {scan.was_offline_queued && (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                    Offline Buffered
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 text-slate-600">
                                Operator: {scan.operator_name} · {scan.scan_notes || 'Standard scan'}
                              </div>
                            </div>
                            <div className="text-right font-mono text-[11px] text-slate-500">
                              <div>Occurred: {new Date(scan.occurred_at).toLocaleTimeString()}</div>
                              <div>Synced: {new Date(scan.received_at).toLocaleTimeString()}</div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-4">
                  <div className="wb-card relative rounded p-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-bold text-[#1089ff] uppercase">
                        <Camera className="h-4 w-4" />
                        S3: swiftbox-pod-photos
                      </div>
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-600 border border-red-200">
                        Holiday Edition
                      </span>
                    </div>
                    <h3 className="font-display heading-wb mt-1 text-lg font-bold uppercase">
                      Proof of Delivery
                    </h3>

                    {lookupResult.shipment.pod_photo_url ? (
                      <div className="space-y-3">
                        <div className="relative pt-2">
                          {/* Festive Santa Hat perched on the top-right corner (click for Ho Ho Ho Easter Egg!) */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerSantaEasterEgg();
                            }}
                            title="Ho Ho Ho! Click the Santa Hat!"
                            aria-label="Trigger Santa Easter Egg"
                            className="absolute -top-5 -right-4 z-10 cursor-pointer transition-transform duration-200 hover:scale-110 hover:rotate-6 focus:outline-none"
                          >
                            <svg
                              viewBox="0 0 92 72"
                              className="h-14 w-16 drop-shadow-md"
                              aria-hidden="true"
                            >
                              <path
                                d="M12 48 C18 8, 56 4, 76 30 C82 38, 86 46, 82 52 C62 40, 42 46, 12 48 Z"
                                fill="#dc2626"
                                stroke="#991b1b"
                                strokeWidth="2"
                              />
                              <rect
                                x="6"
                                y="44"
                                width="58"
                                height="15"
                                rx="7.5"
                                fill="#ffffff"
                                stroke="#e2e8f0"
                                strokeWidth="1.8"
                              />
                              <circle
                                cx="82"
                                cy="50"
                                r="9"
                                fill="#ffffff"
                                stroke="#e2e8f0"
                                strokeWidth="1.8"
                              />
                            </svg>
                          </button>

                          <img
                            src={lookupResult.shipment.pod_photo_url}
                            alt="Proof of Delivery"
                            onClick={() => setPodLightbox(lookupResult.shipment.pod_photo_url)}
                            className="w-full cursor-pointer rounded border-2 border-red-100 shadow-sm transition hover:opacity-95"
                          />
                        </div>
                        <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                          <div>
                            <strong>Signoff:</strong>{' '}
                            {lookupResult.shipment.recipient_signoff || 'Recipient Confirmed'}
                          </div>
                          <div className="mt-1 font-mono text-[10px] text-emerald-700">
                            Key: {lookupResult.shipment.pod_photo_key}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded border border-dashed border-slate-300 bg-[#f8f9fa] p-8 text-center text-xs text-slate-500">
                        <Package className="mx-auto mb-2 h-8 w-8 text-slate-400" />
                        No PoD photo uploaded yet. Complete delivery in the Driver BYOD App to
                        upload to S3.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: DISPATCH BOARD */}
        {subTab === 'dispatch' && (
          <div className="wb-card rounded p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {[
                  'ALL',
                  'CREATED',
                  'ARRIVED_AT_DC',
                  'OUT_FOR_DELIVERY',
                  'DELIVERED',
                  'DELIVERY_FAILED',
                ].map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`rounded px-3 py-1.5 text-xs font-semibold ${
                      statusFilter === st
                        ? 'bg-[#1089ff] text-white'
                        : 'bg-[#f8f9fa] text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-black"
                >
                  <option value="ALL">All Jakarta Zones</option>
                  <option value="South Jakarta">South Jakarta</option>
                  <option value="Central Jakarta">Central Jakarta</option>
                  <option value="North Jakarta">North Jakarta</option>
                  <option value="West Jakarta">West Jakarta</option>
                  <option value="Bekasi">Bekasi</option>
                </select>
                <button
                  onClick={() => void loadShipments()}
                  className="rounded border border-slate-200 p-2 text-slate-600 hover:text-[#1089ff]"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase">
                    <th className="py-3 pr-3">Tracking ID</th>
                    <th className="py-3 pr-3">Recipient &amp; Zone</th>
                    <th className="py-3 pr-3">Status</th>
                    <th className="py-3 pr-3">Hub / Route</th>
                    <th className="py-3 pr-3">Driver</th>
                    <th className="py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shipments.map((s) => (
                    <tr key={s.tracking_id} className="hover:bg-[#f8f9fa]">
                      <td className="py-3 pr-3 font-mono font-bold text-[#1089ff]">
                        {s.tracking_id}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-black">{s.recipient_name}</div>
                        <div className="text-slate-500">{s.destination_zone}</div>
                      </td>
                      <td className="py-3 pr-3">
                        <span className="rounded bg-[#f8f9fa] border border-slate-200 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-black">
                          {s.current_status}
                        </span>
                      </td>
                      <td className="py-3 pr-3 font-mono text-slate-700">
                        {s.current_site_or_route}
                      </td>
                      <td className="py-3 pr-3 text-slate-600">{s.assigned_driver_name}</td>
                      <td className="py-3 text-right">
                        <button
                          onClick={() => {
                            setSearchId(s.tracking_id);
                            setSubTab('tracking');
                            void runLookup(s.tracking_id);
                          }}
                          className="font-bold text-[#1089ff] hover:underline"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: SECURITY, ADMIN MFA & LOST PHONE REVOCATION */}
        {subTab === 'security' && (
          <div className="space-y-6">
            {session?.user.role !== 'ADMIN' ? (
              <div className="wb-card rounded p-8 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                  <Lock className="h-6 w-6" />
                </div>
                <h3 className="font-display mt-4 text-xl font-bold text-black uppercase">
                  Admin Credentials &amp; 6-Digit MFA Required
                </h3>
                <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-slate-600">
                  You are currently signed in as <strong>{session?.user.fullName}</strong> (
                  <code className="font-mono">{session?.user.role}</code>). Device revocation and
                  restoration require an <strong>ADMIN</strong> account verified with 6-digit MFA
                  (demo code: <code className="font-bold">290270</code>).
                </p>
                {onOpenAdminLogin && (
                  <button
                    type="button"
                    onClick={onOpenAdminLogin}
                    className="mt-5 inline-flex items-center gap-2 rounded bg-[#1089ff] px-5 py-2.5 text-xs font-bold text-white uppercase transition hover:bg-[#0070e0]"
                  >
                    <KeyRound className="h-4 w-4" />
                    Sign In as Admin (MFA 290270)
                  </button>
                )}
              </div>
            ) : (
            <>
            <div className="wb-card rounded p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1089ff] uppercase">
                    <Lock className="h-4 w-4" />
                    Service 4: User Access Service (Sole Writer: users &amp; users_devices)
                  </div>
                  <h3 className="font-display mt-1 text-xl font-bold text-black uppercase">
                    Admin MFA Verification &amp; Device Revocation
                  </h3>
                  <p className="mt-1 text-xs text-slate-600">
                    Verify Admin 6-digit MFA (demo code: <code className="font-bold">290270</code>)
                    to revoke or restore any warehouse scanner or BYOD driver phone.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    maxLength={6}
                    className="w-28 rounded border border-slate-300 px-3 py-2 text-center font-mono text-sm font-bold tracking-widest text-black"
                  />
                  <button
                    onClick={verifyAdminMfa}
                    className="inline-flex items-center gap-1.5 rounded bg-[#1089ff] px-4 py-2 text-xs font-bold text-white hover:bg-[#0070e0]"
                  >
                    <KeyRound className="h-4 w-4" />
                    {session?.user.mfaVerified ? 'MFA Verified ✓' : 'Verify Admin MFA'}
                  </button>
                </div>
              </div>

              {securityBanner && (
                <div className="mt-4 rounded border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-900">
                  {securityBanner}
                </div>
              )}
            </div>

            <div className="wb-card rounded p-6">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase">
                      <th className="py-3 pr-3">Device Code</th>
                      <th className="py-3 pr-3">Hardware / OS</th>
                      <th className="py-3 pr-3">Staff Owner</th>
                      <th className="py-3 pr-3">Status</th>
                      <th className="py-3 text-right">Security Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {devices.map((dev) => (
                      <tr key={dev.device_id}>
                        <td className="py-3 pr-3 font-mono font-bold text-black">
                          {dev.device_code}
                        </td>
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-1.5 font-semibold text-black">
                            <Smartphone className="h-3.5 w-3.5 text-[#1089ff]" />
                            {dev.device_name}
                          </div>
                          <div className="text-slate-500">{dev.os_version}</div>
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-black">{dev.full_name}</div>
                          <div className="text-slate-500">
                            {dev.role} · {dev.assigned_zone}
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          {dev.device_status === 'ACTIVE' ? (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                              <ShieldCheck className="h-3 w-3" />
                              ACTIVE
                            </span>
                          ) : (
                            <div>
                              <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2.5 py-0.5 font-semibold text-rose-800">
                                <ShieldAlert className="h-3 w-3" />
                                REVOKED (401)
                              </span>
                              {dev.revoked_reason && (
                                <div className="mt-1 max-w-xs text-[11px] text-rose-600">
                                  {dev.revoked_reason}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          {dev.device_type !== 'ADMIN_LAPTOP' && (
                            <button
                              onClick={() => void toggleDeviceStatus(dev)}
                              className={`rounded px-3 py-1.5 text-xs font-bold text-white transition ${
                                dev.device_status === 'ACTIVE'
                                  ? 'bg-rose-600 hover:bg-rose-500'
                                  : 'bg-[#1089ff] hover:bg-[#0070e0]'
                              }`}
                            >
                              {dev.device_status === 'ACTIVE'
                                ? 'Revoke Lost Phone'
                                : 'Restore Device'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            </>
            )}
          </div>
        )}
      </div>

      {/* New Shipment Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-display text-xl font-bold text-black uppercase">
                New Dispatch Shipment
              </h3>
              <button onClick={() => setShowNewModal(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleCreateDispatch} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Sender / Merchant</label>
                <input
                  required
                  value={newForm.senderName}
                  onChange={(e) => setNewForm({ ...newForm, senderName: e.target.value })}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-black"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Recipient Name</label>
                  <input
                    required
                    value={newForm.recipientName}
                    onChange={(e) => setNewForm({ ...newForm, recipientName: e.target.value })}
                    className="w-full rounded border border-slate-300 px-3 py-2 text-black"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Phone</label>
                  <input
                    required
                    value={newForm.recipientPhone}
                    onChange={(e) => setNewForm({ ...newForm, recipientPhone: e.target.value })}
                    className="w-full rounded border border-slate-300 px-3 py-2 text-black"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Address</label>
                <input
                  required
                  value={newForm.recipientAddress}
                  onChange={(e) => setNewForm({ ...newForm, recipientAddress: e.target.value })}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-black"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Destination Zone</label>
                  <select
                    value={newForm.destinationZone}
                    onChange={(e) => setNewForm({ ...newForm, destinationZone: e.target.value })}
                    className="w-full rounded border border-slate-300 px-3 py-2 text-black"
                  >
                    <option value="South Jakarta">South Jakarta</option>
                    <option value="Central Jakarta">Central Jakarta</option>
                    <option value="North Jakarta">North Jakarta</option>
                    <option value="West Jakarta">West Jakarta</option>
                    <option value="Bekasi">Bekasi</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Service Tier</label>
                  <select
                    value={newForm.serviceTier}
                    onChange={(e) => setNewForm({ ...newForm, serviceTier: e.target.value })}
                    className="w-full rounded border border-slate-300 px-3 py-2 text-black"
                  >
                    <option value="SAME_DAY">SAME_DAY</option>
                    <option value="NEXT_DAY">NEXT_DAY</option>
                    <option value="REGULAR">REGULAR</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="rounded border border-slate-300 px-4 py-2 font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded bg-[#1089ff] px-5 py-2 font-bold text-white"
                >
                  Dispatch Parcel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {podLightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setPodLightbox(null)}
        >
          <img
            src={podLightbox}
            alt="Proof of Delivery"
            className="max-h-[85vh] rounded border-4 border-white shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
