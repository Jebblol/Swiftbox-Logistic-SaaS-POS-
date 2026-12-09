import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  CloudCog,
  Compass,
  Database,
  Globe,
  Layers,
  Mail,
  MapPin,
  Package,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
  WifiOff,
  X,
} from 'lucide-react';
import { apiFetch, AppTab, ScanRecord, ShipmentRecord } from '../lib/api';
import { BrandLogo } from './BrandLogo';

interface WaterboatPortalProps {
  onNavigateTab: (tab: AppTab, opts?: { trackingId?: string; zone?: string }) => void;
  onRefreshGlobal: () => void;
}

interface KpiSummary {
  total_shipments: number;
  delivered_count: number;
  in_transit_count: number;
  exception_count: number;
  total_scans_logged: number;
  offline_buffered_scans: number;
  active_devices: number;
  revoked_devices: number;
  daily_event_capacity_target: number;
}

const HUB_CORRIDORS = [
  {
    id: 'DC-A-SUNTER',
    zone: 'North Jakarta',
    corridor: 'DC-A Sunter — North & Central Jakarta',
    window: 'Wave 1: 07:30 — 13:00 WIB',
    tier: 'SAME_DAY',
    volume: '780 parcels/day',
    accent: 'from-slate-900 via-blue-900 to-indigo-800',
  },
  {
    id: 'DC-B-BEKASI',
    zone: 'Bekasi',
    corridor: 'DC-B Bekasi — East Jakarta & Cikarang',
    window: 'Wave 2: 08:00 — 16:00 WIB',
    tier: 'NEXT_DAY',
    volume: '640 parcels/day',
    accent: 'from-indigo-950 via-indigo-800 to-blue-700',
  },
  {
    id: 'ROUTE-JKT-04',
    zone: 'South Jakarta',
    corridor: 'SCBD & Kemang — South Jakarta Express',
    window: 'SLA < 4 Hours | Route JKT-04',
    tier: 'SAME_DAY',
    volume: '420 parcels/day',
    accent: 'from-slate-900 via-indigo-900 to-slate-800',
  },
  {
    id: 'ROUTE-JKT-02',
    zone: 'West Jakarta',
    corridor: 'Taman Anggrek & Puri — West Corridor',
    window: 'Wave 1 & 2 | BYOD Fleet',
    tier: 'SAME_DAY',
    volume: '290 parcels/day',
    accent: 'from-blue-950 via-slate-900 to-indigo-900',
  },
  {
    id: 'ROUTE-JKT-07',
    zone: 'Central Jakarta',
    corridor: 'Thamrin & Sudirman — CBD Tower Run',
    window: 'Priority Mailroom Drop',
    tier: 'SAME_DAY',
    volume: '310 parcels/day',
    accent: 'from-slate-900 via-blue-950 to-indigo-900',
  },
  {
    id: 'VENDOR-3PL',
    zone: 'All Zones',
    corridor: 'External 3PL Partner — 2H Batch Sync',
    window: 'Tokopedia · Shopee · Blibli',
    tier: '3PL SYNC',
    volume: '2,340+ events/day',
    accent: 'from-indigo-950 via-slate-900 to-blue-900',
  },
];

const TEAM_MEMBERS = [
  {
    name: 'Geovanny Theofilus Pepah',
    id: '2902701842',
    role: 'Service & Architecture Lead',
    ownership: 'System Boundaries · SOA Contracts · Service Design',
    initials: 'GP',
    color: 'from-indigo-600 to-blue-700',
  },
  {
    name: 'Jeverly Iverson Suhardi',
    id: '2902691684',
    role: 'AWS Cloud Lead',
    ownership: 'Elastic Beanstalk · SQS Vendor Sync + DLQ · Jakarta Region',
    initials: 'JS',
    color: 'from-blue-600 to-slate-800',
  },
  {
    name: 'Hagen Denzel Tanudjaja',
    id: '2902719146',
    role: 'Database & Application Lead',
    ownership: 'RDS PostgreSQL · PostgREST SQL · Shipment Tracking + S3 PoD',
    initials: 'HT',
    color: 'from-amber-500 to-orange-600',
  },
  {
    name: 'Carlton Lie',
    id: '2902647714',
    role: 'Security & Access Lead',
    ownership: 'User Access Service · Admin MFA · Lost Device Revocation',
    initials: 'CL',
    color: 'from-emerald-600 to-teal-700',
  },
];

export const WaterboatPortal: React.FC<WaterboatPortalProps> = ({
  onNavigateTab,
  onRefreshGlobal,
}) => {
  const [heroSlide, setHeroSlide] = useState<0 | 1>(0);
  const [trackInput, setTrackInput] = useState('SBX-JKT-260101');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<{
    shipment: ShipmentRecord;
    scans: ScanRecord[];
    lookupLatencyMs: number;
  } | null>(null);
  const [podLightboxUrl, setPodLightboxUrl] = useState<string | null>(null);
  const [kpis, setKpis] = useState<KpiSummary | null>(null);

  // Booking / Dispatch form state (replaces WaterBoat "Book A Yacht")
  const [senderName, setSenderName] = useState('Tokopedia Merchant Hub');
  const [senderOrigin, setSenderOrigin] = useState('Kelapa Gading Hub');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('+62 812-');
  const [recipientAddress, setRecipientAddress] = useState('');
  const [destinationZone, setDestinationZone] = useState('South Jakarta');
  const [serviceTier, setServiceTier] = useState<'SAME_DAY' | 'NEXT_DAY' | 'REGULAR'>('SAME_DAY');
  const [weightKg, setWeightKg] = useState('1.5');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingCreated, setBookingCreated] = useState<ShipmentRecord | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setHeroSlide((prev) => (prev === 0 ? 1 : 0));
    }, 6500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    void apiFetch<KpiSummary>('/api/postgrest/rpc/ops_kpi_summary').then((res) => {
      if (res.ok && res.data) {
        setKpis(res.data);
      }
    });
    void handleQuickTrack('SBX-JKT-260101');
  }, []);

  async function handleQuickTrack(overrideId?: string) {
    const id = (overrideId ?? trackInput).trim().toUpperCase();
    if (!id) return;
    setTrackLoading(true);
    setTrackError(null);
    const res = await apiFetch<any>(`/api/shipments/${encodeURIComponent(id)}`);
    setTrackLoading(false);
    if (!res.ok) {
      setTrackResult(null);
      setTrackError(res.data?.message || `Parcel ${id} not found.`);
      return;
    }
    setTrackResult({
      shipment: res.data.shipment,
      scans: res.data.scans || [],
      lookupLatencyMs: res.data.lookupLatencyMs ?? 4.2,
    });
  }

  async function handleBookShipment(e: React.FormEvent) {
    e.preventDefault();
    setBookingBusy(true);
    setBookingError(null);
    setBookingCreated(null);

    const res = await apiFetch<{ shipment: ShipmentRecord; message?: string }>('/api/shipments', {
      method: 'POST',
      body: {
        vendorId: 'SWIFTBOX-PORTAL',
        senderName,
        senderOrigin,
        recipientName,
        recipientPhone,
        recipientAddress,
        destinationZone,
        serviceTier,
        weightKg: Number(weightKg) || 1.2,
        deliveryNotes,
      },
    });
    setBookingBusy(false);

    if (!res.ok) {
      setBookingError((res.data as any)?.message || 'Please complete all shipment fields.');
      return;
    }

    setBookingCreated(res.data.shipment);
    setTrackInput(res.data.shipment.tracking_id);
    setRecipientName('');
    setRecipientAddress('');
    setDeliveryNotes('');
    onRefreshGlobal();
    void handleQuickTrack(res.data.shipment.tracking_id);
  }

  const statusBadgeClass = (status: string) => {
    switch (status) {
      case 'DELIVERED':
        return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40';
      case 'OUT_FOR_DELIVERY':
        return 'bg-amber-500/20 text-amber-300 border-amber-400/40';
      case 'DELIVERY_FAILED':
        return 'bg-rose-500/20 text-rose-300 border-rose-400/40';
      default:
        return 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40';
    }
  };

  return (
    <div className="bg-white text-slate-800">
      {/* 1. WaterBoat-style Top Utility Strip */}
      <div className="border-b border-slate-200 bg-slate-50 py-3.5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
          <BrandLogo variant="dark" />
          <div className="hidden items-center gap-7 lg:flex">
            <div className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-5 w-5 text-indigo-600" />
              <div className="leading-tight">
                <div className="text-sm font-semibold text-slate-900">Jakarta Greater Area</div>
                <div className="text-xs text-slate-500">DC-A Sunter · DC-B Bekasi · SCBD</div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Phone className="mt-0.5 h-5 w-5 text-indigo-600" />
              <div className="leading-tight">
                <div className="text-sm font-semibold text-slate-900">+62 21 5099 2340</div>
                <div className="text-xs text-slate-500">4G/LTE Failover Dispatch Desk</div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Mail className="mt-0.5 h-5 w-5 text-indigo-600" />
              <div className="leading-tight">
                <div className="text-sm font-semibold text-slate-900">ops@swiftbox.co.id</div>
                <div className="text-xs text-slate-500">AWS ap-southeast-3 (Jakarta)</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. WaterBoat-style Primary Navigation Bar */}
      <div className="sticky top-[52px] z-20 border-b border-indigo-900/40 bg-slate-900 text-white shadow-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <nav className="flex flex-wrap items-center gap-5 text-xs font-semibold tracking-wider uppercase sm:gap-7">
            <a href="#portal-home" className="border-b-2 border-amber-400 pb-0.5 text-white">
              Home
            </a>
            <a href="#portal-about" className="text-slate-300 transition hover:text-amber-300">
              Architecture
            </a>
            <a href="#portal-hubs" className="text-slate-300 transition hover:text-amber-300">
              Hubs &amp; Routes
            </a>
            <a href="#portal-dispatch" className="text-slate-300 transition hover:text-amber-300">
              Book &amp; Dispatch
            </a>
            <a href="#portal-team" className="text-slate-300 transition hover:text-amber-300">
              Team
            </a>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => onNavigateTab('admin')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin &amp; CS Portal
            </button>
            <button
              onClick={() => onNavigateTab('scanner')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-400/35 transition hover:bg-slate-700"
            >
              <WifiOff className="h-3.5 w-3.5" />
              Scanner App
            </button>
            <button
              onClick={() => onNavigateTab('driver')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Driver BYOD
            </button>
          </div>
        </div>
      </div>

      {/* 3. Full-Bleed Hero Carousel + Live <1s Parcel Tracker */}
      <section
        id="portal-home"
        className="bg-swiftbox-hero relative overflow-hidden border-b border-slate-800 text-white"
      >
        <div className="bg-logistics-grid pointer-events-none absolute inset-0" />
        <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            {/* Left/Main Hero Copy (2-Slide WaterBoat Carousel Rhythm) */}
            <div className="lg:col-span-7">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-500/15 px-3.5 py-1 text-xs font-semibold tracking-wider text-amber-300 uppercase">
                <Sparkles className="h-3.5 w-3.5" />
                {heroSlide === 0
                  ? 'Jakarta Cloud SOA · <15 Min Parcel Visibility'
                  : 'Offline-First DC Scanning · 2H Vendor SQS Sync'}
              </div>

              <h1 className="font-display text-4xl font-bold tracking-tight text-white uppercase sm:text-5xl lg:text-6xl">
                {heroSlide === 0
                  ? 'Fast, Reliable Jakarta Parcel Delivery'
                  : 'Zero Lost Scans, Even When Wi-Fi Drops'}
              </h1>

              <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                {heroSlide === 0
                  ? 'SwiftBox replaces manual spreadsheets with a modular AWS Elastic Beanstalk, PostgreSQL + PostgREST, Amazon SQS, and S3 platform serving 2,340+ daily events across Greater Jakarta.'
                  : 'Warehouse scanners at DC-A Sunter & DC-B Bekasi and BYOD driver phones buffer scans locally with unique UUIDs, deduplicate retries automatically, and sync Proof-of-Delivery photos straight to S3.'}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#portal-dispatch"
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-3 text-sm font-bold tracking-wide text-slate-950 uppercase shadow-lg shadow-amber-500/20 transition hover:bg-amber-400"
                >
                  Book &amp; Dispatch Parcel
                  <ArrowRight className="h-4 w-4" />
                </a>
                <button
                  onClick={() => onNavigateTab('soa')}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
                >
                  <CloudCog className="h-4 w-4 text-amber-300" />
                  Inspect SQS &amp; PostgREST SQL
                </button>
              </div>

              {/* Carousel Slide Dots */}
              <div className="mt-7 flex items-center gap-2.5">
                <button
                  onClick={() => setHeroSlide(0)}
                  aria-label="Slide 1"
                  className={`h-2 rounded-full transition-all ${
                    heroSlide === 0 ? 'w-8 bg-amber-400' : 'w-2.5 bg-white/35 hover:bg-white/60'
                  }`}
                />
                <button
                  onClick={() => setHeroSlide(1)}
                  aria-label="Slide 2"
                  className={`h-2 rounded-full transition-all ${
                    heroSlide === 1 ? 'w-8 bg-amber-400' : 'w-2.5 bg-white/35 hover:bg-white/60'
                  }`}
                />
                <span className="ml-2 text-xs text-slate-400">
                  Slide {heroSlide + 1} / 2 · Live SOA Preview
                </span>
              </div>
            </div>

            {/* Right: Instant <1s Live Parcel Tracker Widget */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-white/15 bg-slate-950/80 p-5 shadow-2xl backdrop-blur-xl sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold tracking-widest text-amber-400 uppercase">
                      Sync HTTP API · &lt;1s SLA
                    </div>
                    <h2 className="font-display text-2xl font-bold text-white uppercase">
                      Live Parcel Tracker
                    </h2>
                  </div>
                  {trackResult && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 font-mono text-xs text-emerald-300">
                      {trackResult.lookupLatencyMs} ms
                    </span>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleQuickTrack();
                  }}
                  className="mt-4 flex gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      value={trackInput}
                      onChange={(e) => setTrackInput(e.target.value)}
                      placeholder="Enter e.g. SBX-JKT-260101"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2.5 pr-3 pl-9 font-mono text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={trackLoading}
                    className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {trackLoading ? '...' : 'Track'}
                  </button>
                </form>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {['SBX-JKT-260101', 'SBX-JKT-260102', 'SBX-JKT-260103', 'SBX-JKT-260106'].map(
                    (sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => {
                          setTrackInput(sample);
                          void handleQuickTrack(sample);
                        }}
                        className="rounded border border-slate-700 bg-slate-900/90 px-2 py-0.5 font-mono text-[11px] text-slate-300 transition hover:border-amber-400/60 hover:text-amber-300"
                      >
                        {sample}
                      </button>
                    )
                  )}
                </div>

                {trackError && (
                  <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
                    404 NOT FOUND — {trackError}
                  </div>
                )}

                {trackResult && (
                  <div className="mt-4 space-y-3 rounded-xl border border-slate-800 bg-slate-900/90 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-bold text-white">
                          {trackResult.shipment.tracking_id}
                        </div>
                        <div className="text-xs text-slate-400">
                          {trackResult.shipment.recipient_name} ·{' '}
                          {trackResult.shipment.destination_zone}
                        </div>
                      </div>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeClass(
                          trackResult.shipment.current_status
                        )}`}
                      >
                        {trackResult.shipment.current_status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-slate-950/70 p-2">
                        <div className="text-slate-500">Current Hub / Route</div>
                        <div className="mt-0.5 font-mono font-medium text-slate-200">
                          {trackResult.shipment.current_site_or_route}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-950/70 p-2">
                        <div className="text-slate-500">Vendor Partner</div>
                        <div className="mt-0.5 font-medium text-slate-200">
                          {trackResult.shipment.vendor_id}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      {trackResult.shipment.pod_photo_url ? (
                        <button
                          type="button"
                          onClick={() => setPodLightboxUrl(trackResult.shipment.pod_photo_url)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          View S3 Proof-of-Delivery
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500">
                          {trackResult.scans.length} scan event(s) logged
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          onNavigateTab('admin', {
                            trackingId: trackResult.shipment.tracking_id,
                          })
                        }
                        className="text-xs font-semibold text-amber-400 hover:text-amber-300"
                      >
                        Open in CS Portal &rarr;
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. WaterBoat-style About Us Split Section */}
      <section id="portal-about" className="py-16 lg:py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2">
          {/* Left Visual: Architectural Blueprint Card */}
          <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 p-6 text-white shadow-xl">
            <div className="bg-logistics-grid absolute inset-0 opacity-60" />
            <div className="relative space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <span className="font-mono text-xs text-amber-400">
                  AWS JAKARTA · ap-southeast-3
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  ~USD $65 / mo (&lt; Rp 10M)
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/60 p-3.5">
                  <div className="font-semibold text-indigo-300">1. Parcel Scan Service</div>
                  <div className="mt-1 font-mono text-[11px] text-slate-300">
                    Sole Writer: parcel_scans
                  </div>
                  <div className="mt-1 text-slate-400">POST /api/scans &rarr; SQS 202</div>
                </div>
                <div className="rounded-xl border border-amber-500/30 bg-amber-950/40 p-3.5">
                  <div className="font-semibold text-amber-300">2. Shipment Tracking</div>
                  <div className="mt-1 font-mono text-[11px] text-slate-300">
                    Sole Writer: shipments
                  </div>
                  <div className="mt-1 text-slate-400">GET &lt;1s + S3 PoD Photos</div>
                </div>
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-3.5">
                  <div className="font-semibold text-emerald-300">3. Vendor Sync Service</div>
                  <div className="mt-1 font-mono text-[11px] text-slate-300">
                    Sole Writer: vendor_sync_log
                  </div>
                  <div className="mt-1 text-slate-400">2H SQS Batch + DLQ Isolation</div>
                </div>
                <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 p-3.5">
                  <div className="font-semibold text-rose-300">4. User Access Service</div>
                  <div className="mt-1 font-mono text-[11px] text-slate-300">
                    Sole Writer: users_devices
                  </div>
                  <div className="mt-1 text-slate-400">Admin MFA + Lost Phone 401</div>
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3 text-xs text-slate-300">
                <span className="font-semibold text-white">PostgreSQL + PostgREST Ready:</span>{' '}
                Read-only <code className="text-amber-300">api.*</code> views &amp; RPCs expose
                real-time reporting without bypassing SQS queue buffers.
              </div>
            </div>
          </div>

          {/* Right Copy */}
          <div>
            <span className="text-xs font-bold tracking-[0.2em] text-indigo-600 uppercase">
              About SwiftBox SOA
            </span>
            <h2 className="font-display mt-2 text-3xl font-bold text-slate-900 uppercase sm:text-4xl">
              Built for Jakarta&apos;s Last-Mile Velocity
            </h2>
            <p className="mt-4 leading-relaxed text-slate-600">
              SwiftBox Logistics handles high-burst inbound scans from <strong>DC-A Sunter</strong>{' '}
              and <strong>DC-B Bekasi</strong> alongside 600–780 daily BYOD driver deliveries. Our
              modular Elastic Beanstalk architecture separates four strict business services over a
              single cost-efficient Amazon RDS PostgreSQL database.
            </p>
            <p className="mt-3 leading-relaxed text-slate-600">
              Every warehouse scan and mobile delivery update is buffered through Amazon SQS and
              persisted within seconds, cutting spreadsheet delays down to under 15 minutes while
              remaining ready to split into microservices as volume scales.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                onClick={() => onNavigateTab('admin')}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500"
              >
                Explore Live Admin Portal
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => onNavigateTab('soa')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                View Database &amp; PostgREST
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5. WaterBoat-style 3-Column Feature Highlights Strip */}
      <section className="border-y border-slate-100 bg-slate-50/70 py-14">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <WifiOff className="h-6 w-6" />
            </div>
            <h3 className="font-display text-xl font-bold text-slate-900 uppercase">
              Offline-Safe Scanning
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Scanners save events locally with unique UUID <code className="text-xs">scanId</code>{' '}
              keys when warehouse Wi-Fi or 4G drops, automatically deduplicating retries with{' '}
              <span className="font-mono text-xs font-semibold text-indigo-700">
                409 DUPLICATE_SCAN
              </span>
              .
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h3 className="font-display text-xl font-bold text-slate-900 uppercase">
              MFA &amp; Lost Phone Lockout
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Individual staff credentials, mandatory 6-digit Admin MFA, and instant device
              revocation block stolen BYOD driver phones at the API edge with{' '}
              <span className="font-mono text-xs font-semibold text-rose-600">
                401 UNAUTHORIZED
              </span>
              .
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Database className="h-6 w-6" />
            </div>
            <h3 className="font-display text-xl font-bold text-slate-900 uppercase">
              PostgreSQL + PostgREST SQL
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Isolated service roles enforce sole-writer table ownership, while PostgREST{' '}
              <code className="text-xs">api.*</code> views and SQL RPCs power instant analytics
              without touching core queues.
            </p>
          </div>
        </div>
      </section>

      {/* 6. WaterBoat-style Full-Width Brand-Tinted Live Counter Strip */}
      <section className="bg-swiftbox-counter relative overflow-hidden py-14 text-white">
        <div className="bg-logistics-grid pointer-events-none absolute inset-0 opacity-50" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid grid-cols-2 gap-6 text-center md:grid-cols-5">
            <div>
              <div className="font-display text-4xl font-bold text-amber-400">
                {kpis?.total_shipments ?? 7}
              </div>
              <div className="mt-1 text-xs font-semibold tracking-wider text-slate-200 uppercase">
                Live Tracked Parcels
              </div>
            </div>
            <div>
              <div className="font-display text-4xl font-bold text-white">2,340+</div>
              <div className="mt-1 text-xs font-semibold tracking-wider text-slate-200 uppercase">
                Daily Event Capacity
              </div>
            </div>
            <div>
              <div className="font-display text-4xl font-bold text-amber-400">
                {kpis?.total_scans_logged ?? 10}
              </div>
              <div className="mt-1 text-xs font-semibold tracking-wider text-slate-200 uppercase">
                Audited Scan Events
              </div>
            </div>
            <div>
              <div className="font-display text-4xl font-bold text-white">
                {kpis?.active_devices ?? 6}
              </div>
              <div className="mt-1 text-xs font-semibold tracking-wider text-slate-200 uppercase">
                Active Fleet Devices
              </div>
            </div>
            <div className="col-span-2 md:col-span-1">
              <div className="font-display text-4xl font-bold text-emerald-300">&lt;15m</div>
              <div className="mt-1 text-xs font-semibold tracking-wider text-slate-200 uppercase">
                Sync Visibility Goal
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. WaterBoat-style 6-Card Distribution Hubs & Corridors Grid */}
      <section id="portal-hubs" className="bg-slate-50 py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto mb-12 max-w-2xl text-center">
            <span className="text-xs font-bold tracking-[0.2em] text-indigo-600 uppercase">
              Distribution Network
            </span>
            <h2 className="font-display mt-2 text-3xl font-bold text-slate-900 uppercase sm:text-4xl">
              Jakarta Hubs &amp; Delivery Corridors
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Select any distribution center or corridor to jump straight into the live Admin &amp;
              CS Dispatch table filtered by zone.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {HUB_CORRIDORS.map((hub) => (
              <div
                key={hub.id}
                className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
              >
                <div
                  className={`relative flex h-40 flex-col justify-between bg-gradient-to-br ${hub.accent} p-5 text-white`}
                >
                  <div className="bg-logistics-grid pointer-events-none absolute inset-0 opacity-45" />
                  <div className="relative flex items-center justify-between">
                    <span className="rounded bg-white/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider">
                      {hub.id}
                    </span>
                    <Compass className="h-5 w-5 text-amber-300 opacity-85" />
                  </div>
                  <div className="relative">
                    <div className="text-xs text-slate-300">{hub.volume}</div>
                    <div className="font-display text-xl font-bold tracking-wide uppercase">
                      {hub.zone}
                    </div>
                  </div>
                </div>

                <div className="p-5">
                  <h3 className="flex items-start gap-1.5 text-base font-bold text-slate-900">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                    <span>{hub.corridor}</span>
                  </h3>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs">
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      {hub.window}
                    </span>
                    <button
                      onClick={() => onNavigateTab('admin', { zone: hub.zone })}
                      className="rounded-md bg-amber-500 px-2.5 py-1 font-bold text-slate-950 transition hover:bg-amber-400"
                    >
                      {hub.tier}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 8. WaterBoat-style Split Visual + Live "Book & Dispatch a Shipment" Form */}
      <section id="portal-dispatch" className="py-16 lg:py-20">
        <div className="mx-auto grid max-w-7xl items-start gap-12 px-4 sm:px-6 lg:grid-cols-12">
          {/* Left Visual Panel */}
          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 text-white shadow-xl">
              <div className="bg-swiftbox-hero relative p-8">
                <div className="bg-logistics-grid pointer-events-none absolute inset-0" />
                <div className="relative">
                  <div className="inline-flex items-center gap-2 rounded-full bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-300">
                    <Truck className="h-3.5 w-3.5" />
                    Replaces Spreadsheet Dispatch
                  </div>
                  <h3 className="font-display mt-4 text-3xl font-bold uppercase">
                    Live Dispatch Intake &rarr; RDS PostgreSQL
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    Submitting this form calls <code className="text-amber-300">POST /api/shipments</code>{' '}
                    on the <strong>Shipment Tracking Service</strong>, persists the parcel into{' '}
                    <code className="text-indigo-200">shipments</code>, and lets you scan it
                    immediately on the DC-A/DC-B Scanner or Driver BYOD phone.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 divide-x divide-slate-800 bg-slate-950 p-5 text-center text-xs">
                <div>
                  <div className="font-mono font-bold text-emerald-400">STEP 1</div>
                  <div className="mt-1 text-slate-300">Create Tracking ID</div>
                </div>
                <div>
                  <div className="font-mono font-bold text-amber-400">STEP 2</div>
                  <div className="mt-1 text-slate-300">Scan at DC-A / DC-B</div>
                </div>
                <div>
                  <div className="font-mono font-bold text-indigo-400">STEP 3</div>
                  <div className="mt-1 text-slate-300">PoD + 2H Vendor Sync</div>
                </div>
              </div>
            </div>

            {bookingCreated && (
              <div className="mt-5 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 shadow-sm">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div className="flex-1">
                    <div className="text-sm font-bold text-emerald-950">
                      Shipment Dispatched! Tracking ID:{' '}
                      <span className="font-mono text-indigo-700">
                        {bookingCreated.tracking_id}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-emerald-800">
                      Assigned to {bookingCreated.assigned_driver_name} · Hub{' '}
                      {bookingCreated.current_site_or_route}. Try scanning it next!
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        onClick={() =>
                          onNavigateTab('scanner', { trackingId: bookingCreated.tracking_id })
                        }
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-slate-800"
                      >
                        Scan in Warehouse App &rarr;
                      </button>
                      <button
                        onClick={() =>
                          onNavigateTab('driver', { trackingId: bookingCreated.tracking_id })
                        }
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                      >
                        Deliver in Driver App &rarr;
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Form (WaterBoat Booking Form Structure) */}
          <div className="lg:col-span-6">
            <span className="text-xs font-bold tracking-[0.2em] text-indigo-600 uppercase">
              Dispatch Now
            </span>
            <h2 className="font-display mt-1 text-3xl font-bold text-slate-900 uppercase">
              Book &amp; Dispatch a Shipment
            </h2>

            <form onSubmit={handleBookShipment} className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Merchant / Sender Name
                </label>
                <input
                  required
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Origin Hub
                </label>
                <input
                  required
                  value={senderOrigin}
                  onChange={(e) => setSenderOrigin(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Recipient Name
                </label>
                <input
                  required
                  placeholder="e.g. Nadia Hartono"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Recipient Phone
                </label>
                <input
                  required
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Destination Zone
                </label>
                <select
                  value={destinationZone}
                  onChange={(e) => setDestinationZone(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                >
                  <option value="South Jakarta">South Jakarta</option>
                  <option value="Central Jakarta">Central Jakarta</option>
                  <option value="North Jakarta">North Jakarta</option>
                  <option value="West Jakarta">West Jakarta</option>
                  <option value="East Jakarta">East Jakarta</option>
                  <option value="Bekasi">Bekasi (DC-B)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Service Tier &amp; Weight (kg)
                </label>
                <div className="flex gap-2">
                  <select
                    value={serviceTier}
                    onChange={(e) => setServiceTier(e.target.value as any)}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                  >
                    <option value="SAME_DAY">Same Day</option>
                    <option value="NEXT_DAY">Next Day</option>
                    <option value="REGULAR">Regular</option>
                  </select>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-20 rounded-lg border border-slate-300 px-2.5 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Jakarta Street Address
                </label>
                <input
                  required
                  placeholder="e.g. Jl. Jenderal Sudirman Kav. 52-53, SCBD, Jakarta Selatan"
                  value={recipientAddress}
                  onChange={(e) => setRecipientAddress(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Courier Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="Optional gate/lobby instructions..."
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                />
              </div>

              {bookingError && (
                <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 sm:col-span-2">
                  {bookingError}
                </div>
              )}

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={bookingBusy}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase shadow-sm transition hover:bg-indigo-500 disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  {bookingBusy ? 'Dispatching...' : 'Create & Dispatch Parcel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* 9. WaterBoat-style 4-Member Team Grid (Group 3 Real Members) */}
      <section id="portal-team" className="border-t border-slate-200 bg-slate-50 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto mb-12 max-w-xl text-center">
            <span className="text-xs font-bold tracking-[0.2em] text-indigo-600 uppercase">
              Cloud Technology Group 3
            </span>
            <h2 className="font-display mt-2 text-3xl font-bold text-slate-900 uppercase sm:text-4xl">
              SOA Engineering Team
            </h2>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {TEAM_MEMBERS.map((member) => (
              <div
                key={member.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-center shadow-sm transition hover:shadow-md"
              >
                <div
                  className={`flex h-36 items-center justify-center bg-gradient-to-br ${member.color} text-white`}
                >
                  <span className="font-display text-4xl font-bold tracking-wider">
                    {member.initials}
                  </span>
                </div>
                <div className="p-5">
                  <h3 className="text-base font-bold text-slate-900">{member.name}</h3>
                  <div className="mt-0.5 font-mono text-xs text-slate-400">{member.id}</div>
                  <div className="mt-2 text-xs font-semibold tracking-wide text-indigo-600 uppercase">
                    {member.role}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-500">{member.ownership}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 10. WaterBoat-style 3-Column Partner Testimonials */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto mb-12 max-w-xl text-center">
            <span className="text-xs font-bold tracking-[0.2em] text-indigo-600 uppercase">
              Operations Impact
            </span>
            <h2 className="font-display mt-2 text-3xl font-bold text-slate-900 uppercase sm:text-4xl">
              What Teams Say
            </h2>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {[
              {
                quote:
                  'Customer service lookups dropped from 20 minutes of spreadsheet hunting to under 10 milliseconds with instant S3 Proof-of-Delivery photos.',
                author: 'Rina Permata',
                role: 'CS Desk Lead · Jakarta HQ',
              },
              {
                quote:
                  'Even when DC-A Sunter Wi-Fi drops during afternoon rush, our Zebra scanners keep queuing scans offline and sync cleanly with zero duplicates.',
                author: 'Andi Pratama',
                role: 'Warehouse Lead · DC-A Sunter',
              },
              {
                quote:
                  'Isolating bad 3PL records into SQS vendor-sync-dlq means external portal hiccups never interrupt live parcel tracking in Jakarta.',
                author: 'Hendra Wijaya',
                role: '3PL Integration Partner',
              },
            ].map((item) => (
              <div
                key={item.author}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <p className="text-sm leading-relaxed text-slate-600 italic">
                  &ldquo;{item.quote}&rdquo;
                </p>
                <div className="mt-5 flex items-center gap-3 border-t border-slate-100 pt-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    {item.author
                      .split(' ')
                      .map((n) => n[0])
                      .join('')}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900">{item.author}</div>
                    <div className="text-xs text-slate-500">{item.role}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 11. WaterBoat-style Bottom CTA Banner */}
      <section className="bg-swiftbox-counter relative overflow-hidden py-14 text-center text-white">
        <div className="bg-logistics-grid pointer-events-none absolute inset-0 opacity-50" />
        <div className="relative mx-auto max-w-3xl px-4">
          <h2 className="font-display text-3xl font-bold uppercase sm:text-4xl">
            Ready to Test Every SOA Service Live?
          </h2>
          <p className="mt-2 text-sm text-slate-200 sm:text-base">
            Switch into the Warehouse Scanner, Driver BYOD phone, Admin Portal, or SQS &amp; PostgREST
            Inspector without touching main or GitHub.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              onClick={() => onNavigateTab('scanner')}
              className="rounded-lg bg-amber-500 px-6 py-3 text-sm font-bold text-slate-950 uppercase transition hover:bg-amber-400"
            >
              Launch Warehouse Scanner
            </button>
            <button
              onClick={() => onNavigateTab('soa')}
              className="rounded-lg border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold text-white uppercase transition hover:bg-white/20"
            >
              Open SOA &amp; PostgREST Lab
            </button>
          </div>
        </div>
      </section>

      {/* 12. WaterBoat-style 4-Column Corporate Footer */}
      <footer className="border-t border-slate-200 bg-slate-100 py-12 text-sm text-slate-600">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 md:grid-cols-4">
          <div>
            <BrandLogo variant="dark" />
            <p className="mt-4 text-xs leading-relaxed text-slate-500">
              Modular SOA logistics operations platform built for AWS Elastic Beanstalk, Amazon RDS
              PostgreSQL 16, PostgREST, Amazon SQS, and Amazon S3 in Jakarta (ap-southeast-3).
            </p>
          </div>
          <div>
            <h4 className="font-display text-sm font-bold text-slate-900 uppercase">
              SOA Services
            </h4>
            <ul className="mt-3 space-y-2 text-xs">
              <li>1. Parcel Scan Service (SQS Buffer)</li>
              <li>2. Shipment Tracking Service (&lt;1s)</li>
              <li>3. Vendor Sync Service (2H Batch)</li>
              <li>4. User Access Service (MFA + Revoke)</li>
            </ul>
          </div>
          <div>
            <h4 className="font-display text-sm font-bold text-slate-900 uppercase">
              Interactive Apps
            </h4>
            <ul className="mt-3 space-y-2 text-xs">
              <li>
                <button onClick={() => onNavigateTab('admin')} className="hover:text-indigo-600">
                  Admin &amp; CS Web Portal
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('scanner')} className="hover:text-indigo-600">
                  DC-A / DC-B Warehouse Scanner
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('driver')} className="hover:text-indigo-600">
                  Driver Mobile BYOD App
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('soa')} className="hover:text-indigo-600">
                  SQS, DLQ &amp; PostgREST SQL Explorer
                </button>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="font-display text-sm font-bold text-slate-900 uppercase">
              Database &amp; Stack
            </h4>
            <ul className="mt-3 space-y-2 text-xs">
              <li className="flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5 text-indigo-600" />
                PostgreSQL 16 + PostgREST <code className="text-[11px]">api.*</code>
              </li>
              <li className="flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-amber-600" />
                Strict Single-Service Table Ownership
              </li>
              <li className="flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-emerald-600" />
                Isolated Preview Branch (<code className="text-[11px]">demo/swiftbox-waterboat</code>)
              </li>
            </ul>
          </div>
        </div>
        <div className="mx-auto mt-10 max-w-7xl border-t border-slate-200 px-4 pt-6 text-center text-xs text-slate-500 sm:px-6">
          SwiftBox Logistics — Cloud Technology SOA Group 3 Demo Build · Local Isolated Preview
        </div>
      </footer>

      {/* Lightbox for S3 Proof of Delivery Photo */}
      {podLightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          onClick={() => setPodLightboxUrl(null)}
        >
          <div
            className="relative max-w-2xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 text-xs text-slate-200">
              <span className="font-mono">Amazon S3: swiftbox-pod-photos</span>
              <button
                onClick={() => setPodLightboxUrl(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img src={podLightboxUrl} alt="Proof of Delivery" className="w-full" />
          </div>
        </div>
      )}
    </div>
  );
};
