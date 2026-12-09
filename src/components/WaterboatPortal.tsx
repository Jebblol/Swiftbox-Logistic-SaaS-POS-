import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  MapPin,
  Search,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { apiFetch, AppTab, ScanRecord, ShipmentRecord } from '../lib/api';
import { BrandLogo } from './BrandLogo';

interface WaterboatPortalProps {
  isStaffAuthed: boolean;
  isAdminAuthed: boolean;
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
    corridor: 'DC-A Sunter — North Jakarta',
    schedule: 'Wave 1 · 07:30 — 13:00 WIB',
    tier: 'SAME DAY',
    image: '/images/hero_1.jpg',
  },
  {
    id: 'DC-B-BEKASI',
    zone: 'Bekasi',
    corridor: 'DC-B Bekasi — East Corridor',
    schedule: 'Wave 2 · 08:00 — 16:00 WIB',
    tier: 'NEXT DAY',
    image: '/images/about_hub.jpg',
  },
  {
    id: 'ROUTE-JKT-04',
    zone: 'South Jakarta',
    corridor: 'SCBD & Kemang — Route JKT-04',
    schedule: 'Priority Express · < 4 Hours',
    tier: 'SAME DAY',
    image: '/images/hero_2.jpg',
  },
  {
    id: 'ROUTE-JKT-02',
    zone: 'West Jakarta',
    corridor: 'Taman Anggrek — West Jakarta',
    schedule: 'Wave 1 & 2 · BYOD Fleet',
    tier: 'SAME DAY',
    image: '/images/corridor_dock.jpg',
  },
  {
    id: 'ROUTE-JKT-07',
    zone: 'Central Jakarta',
    corridor: 'Thamrin & Sudirman — CBD Run',
    schedule: 'Priority Mailroom Drop',
    tier: 'SAME DAY',
    image: '/images/hero_2.jpg',
  },
  {
    id: 'VENDOR-3PL',
    zone: 'All Zones',
    corridor: '3PL Vendor Portal — 2H Sync',
    schedule: 'Tokopedia · Shopee · Blibli',
    tier: '2H BATCH',
    image: '/images/hero_1.jpg',
  },
];

const TEAM_MEMBERS = [
  {
    name: 'Carlton Lie',
    id: '2902647714',
    role: 'Network & Site Infrastructure Lead',
    initials: 'CL',
  },
  {
    name: 'Geovanny Theofilus Pepah',
    id: '2902701842',
    role: 'AWS Cloud & Deployment Lead',
    initials: 'GP',
  },
  {
    name: 'Jeverly Iverson Suhardi',
    id: '2902691684',
    role: 'Database & Application Lead',
    initials: 'JS',
  },
  {
    name: 'Hagen Denzel Tanudjaja',
    id: '2902719146',
    role: 'Security, Policy & Documentation Lead',
    initials: 'HT',
  },
];

export const WaterboatPortal: React.FC<WaterboatPortalProps> = ({
  isStaffAuthed,
  isAdminAuthed,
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
    void apiFetch<KpiSummary>('/api/public/stats').then((res) => {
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

  const heroImage = heroSlide === 0 ? '/images/hero_1.jpg' : '/images/hero_2.jpg';

  return (
    <div className="bg-white text-slate-600">
      {/* 1. WaterBoat Full-Bleed Hero Carousel + Clean White Live Tracker Card */}
      <section
        className="relative flex min-h-[600px] items-center bg-cover bg-center text-white transition-all duration-700"
        style={{ backgroundImage: `url('${heroImage}')` }}
      >
        <div className="absolute inset-0 bg-black/40" />

        {/* WaterBoat Round Carousel Prev/Next Controls */}
        <button
          type="button"
          onClick={() => setHeroSlide(heroSlide === 0 ? 1 : 0)}
          aria-label="Previous slide"
          className="absolute top-1/2 left-4 z-10 hidden h-14 w-14 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg transition hover:bg-[#1089ff] hover:text-white xl:flex"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>
        <button
          type="button"
          onClick={() => setHeroSlide(heroSlide === 0 ? 1 : 0)}
          aria-label="Next slide"
          className="absolute top-1/2 right-4 z-10 hidden h-14 w-14 -translate-y-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg transition hover:bg-[#1089ff] hover:text-white xl:flex"
        >
          <ChevronRight className="h-6 w-6" />
        </button>

        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-16 sm:px-6">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            {/* Hero Headline */}
            <div className="lg:col-span-7">
              <div className="font-serif-accent mb-2 text-2xl text-white/95">
                Season&apos;s Greetings · Jakarta Holiday Express
              </div>
              <h1 className="font-display text-4xl leading-[1.08] font-bold text-white uppercase sm:text-5xl lg:text-[56px]">
                {heroSlide === 0
                  ? 'Fast, Reliable Jakarta Parcel Delivery'
                  : 'Every Scan Synced Under 15 Minutes'}
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/90">
                {heroSlide === 0
                  ? 'SwiftBox connects DC-A Sunter, DC-B Bekasi, and our Jakarta BYOD courier fleet over AWS Elastic Beanstalk, PostgreSQL + PostgREST, Amazon SQS, and S3.'
                  : 'Offline-resilient warehouse scanning, automatic duplicate retry deduplication, and verified Proof-of-Delivery photos built for 2,340+ daily holiday parcels.'}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#portal-dispatch"
                  className="rounded bg-[#1089ff] px-7 py-3.5 text-sm font-bold tracking-wider text-white uppercase shadow transition hover:bg-[#0070e0]"
                >
                  Dispatch Parcel
                </a>
                <button
                  type="button"
                  onClick={() => onNavigateTab('cs')}
                  className="rounded border-2 border-white px-6 py-3 text-sm font-bold tracking-wider text-white uppercase transition hover:bg-white hover:text-black"
                >
                  {isStaffAuthed ? 'Open CS Portal' : 'Staff Sign-In'}
                </button>
              </div>

              <div className="mt-8 flex items-center gap-2">
                {[0, 1].map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setHeroSlide(idx as 0 | 1)}
                    aria-label={`Slide ${idx + 1}`}
                    className={`h-2.5 rounded-full transition-all ${
                      heroSlide === idx ? 'w-8 bg-[#1089ff]' : 'w-2.5 bg-white/60'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Clean White Elevated Parcel Tracker Card */}
            <div className="lg:col-span-5">
              <div className="rounded bg-white p-6 text-slate-700 shadow-2xl border-t-4 border-[#1089ff]">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-serif-accent text-lg text-[#1089ff]">Track Parcel</div>
                    <h2 className="font-display text-2xl font-bold text-black uppercase">
                      Live Status (&lt;1s SLA)
                    </h2>
                  </div>
                  {trackResult && (
                    <span className="rounded bg-[#f8f9fa] px-2.5 py-1 font-mono text-xs font-semibold text-[#1089ff] border border-slate-200">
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
                      placeholder="SBX-JKT-260101"
                      className="w-full rounded border border-slate-300 bg-white py-2.5 pr-3 pl-9 font-mono text-sm text-black focus:border-[#1089ff] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={trackLoading}
                    className="rounded bg-[#1089ff] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#0070e0] disabled:opacity-50"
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
                        className="rounded border border-slate-200 bg-[#f8f9fa] px-2 py-0.5 font-mono text-[11px] text-slate-700 transition hover:border-[#1089ff] hover:text-[#1089ff]"
                      >
                        {sample}
                      </button>
                    )
                  )}
                </div>

                {trackError && (
                  <div className="mt-4 rounded border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                    404 NOT FOUND — {trackError}
                  </div>
                )}

                {trackResult && (
                  <div className="mt-4 space-y-3 rounded border border-slate-200 bg-[#f8f9fa] p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-bold text-black">
                          {trackResult.shipment.tracking_id}
                        </div>
                        <div className="text-xs text-slate-500">
                          {trackResult.shipment.recipient_name} ·{' '}
                          {trackResult.shipment.destination_zone}
                        </div>
                      </div>
                      <span className="rounded bg-[#1089ff] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                        {trackResult.shipment.current_status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded bg-white p-2 border border-slate-200">
                        <div className="text-slate-400">Location / Route</div>
                        <div className="font-mono font-semibold text-black">
                          {trackResult.shipment.current_site_or_route}
                        </div>
                      </div>
                      <div className="rounded bg-white p-2 border border-slate-200">
                        <div className="text-slate-400">3PL Vendor</div>
                        <div className="font-semibold text-black">
                          {trackResult.shipment.vendor_id}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      {trackResult.shipment.pod_photo_url ? (
                        <button
                          type="button"
                          onClick={() => setPodLightboxUrl(trackResult.shipment.pod_photo_url)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1089ff] hover:underline"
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
                        className="text-xs font-bold text-[#1089ff] hover:underline"
                      >
                        Inspect Timeline &rarr;
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. WaterBoat About Us Split Section */}
      <section className="py-20">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2">
          <div>
            <img
              src="/images/about_hub.jpg"
              alt="SwiftBox Jakarta Parcel Sorting Hub"
              className="w-full rounded object-cover shadow-md"
            />
          </div>
          <div>
            <span className="font-serif-accent text-2xl text-[#1089ff]">About Us</span>
            <h2 className="font-display heading-wb mt-1 text-3xl font-bold uppercase sm:text-4xl">
              Welcome To SwiftBox Logistics
            </h2>
            <p className="leading-relaxed text-slate-600">
              SwiftBox operates two high-throughput Jakarta distribution centers—
              <strong>DC-A Sunter</strong> and <strong>DC-B Bekasi</strong>—alongside our BYOD
              last-mile courier fleet. We replaced manual dispatch spreadsheets with a clean
              4-service SOA architecture hosted on AWS Elastic Beanstalk in Jakarta (
              <code className="text-xs text-[#1089ff]">ap-southeast-3</code>).
            </p>
            <p className="mt-4 leading-relaxed text-slate-600">
              Each service holds strict sole-writer ownership over its PostgreSQL tables, while
              Amazon SQS buffers peak bursts, Amazon S3 stores Proof-of-Delivery photos, and
              PostgREST exposes live reporting views—keeping monthly AWS costs near \$65 USD.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigateTab('admin')}
                className="rounded bg-[#1089ff] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#0070e0]"
              >
                Explore Admin Portal
              </button>
              {isAdminAuthed && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('soa')}
                  className="rounded border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-700 transition hover:border-[#1089ff] hover:text-[#1089ff]"
                >
                  Inspect PostgREST SQL
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. WaterBoat 3-Column Feature Strip (.service-29283 style) */}
      <section className="pb-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 md:grid-cols-3">
          <div>
            <div className="wb-icon-wrap mb-5">
              <WifiOff className="h-10 w-10 text-[#1089ff]" />
            </div>
            <h3 className="font-display text-xl font-bold text-black">
              Offline-Resilient Scanning
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Warehouse scanners and BYOD driver phones queue scans locally with unique UUID{' '}
              <code className="text-xs">scanId</code> keys if Wi-Fi drops, automatically clearing
              duplicate retries via <code className="text-xs">409 DUPLICATE_SCAN</code>.
            </p>
          </div>

          <div>
            <div className="wb-icon-wrap mb-5">
              <ShieldCheck className="h-10 w-10 text-[#1089ff]" />
            </div>
            <h3 className="font-display text-xl font-bold text-black">
              Admin MFA &amp; Device Revocation
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Individual staff credentials, mandatory 6-digit Admin MFA, and 1-click lost-phone
              revocation enforce instant <code className="text-xs">401 UNAUTHORIZED</code> lockout
              across all client apps.
            </p>
          </div>

          <div>
            <div className="wb-icon-wrap mb-5">
              <Database className="h-10 w-10 text-[#1089ff]" />
            </div>
            <h3 className="font-display text-xl font-bold text-black">
              PostgreSQL 16 + PostgREST SQL
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Strict role grants enforce single-service table ownership, while PostgREST{' '}
              <code className="text-xs">api.*</code> read views and SQL RPC functions serve live
              dashboards cleanly.
            </p>
          </div>
        </div>
      </section>

      {/* 4. WaterBoat Full-Width Blue-Tinted Counter Bar */}
      <section
        className="relative bg-cover bg-center py-16 text-white"
        style={{ backgroundImage: "url('/images/hero_1.jpg')" }}
      >
        <div className="wb-overlay-blue absolute inset-0" />
        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid grid-cols-2 gap-8 text-center md:grid-cols-5">
            <div>
              <div className="font-display text-5xl font-bold">{kpis?.total_shipments ?? 7}</div>
              <div className="mt-2 text-sm text-white/95">Live Shipments</div>
            </div>
            <div>
              <div className="font-display text-5xl font-bold">2,340+</div>
              <div className="mt-2 text-sm text-white/95">Daily Event Capacity</div>
            </div>
            <div>
              <div className="font-display text-5xl font-bold">{kpis?.total_scans_logged ?? 10}</div>
              <div className="mt-2 text-sm text-white/95">Audited Scan Events</div>
            </div>
            <div>
              <div className="font-display text-5xl font-bold">{kpis?.active_devices ?? 6}</div>
              <div className="mt-2 text-sm text-white/95">Active Fleet Devices</div>
            </div>
            <div className="col-span-2 md:col-span-1">
              <div className="font-display text-5xl font-bold">&lt;15m</div>
              <div className="mt-2 text-sm text-white/95">Sync Visibility Goal</div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. WaterBoat 6-Card Hubs & Corridors Grid (.site-section.bg-light) */}
      <section className="bg-[#f8f9fa] py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto mb-14 max-w-xl text-center">
            <span className="font-serif-accent text-2xl text-[#1089ff]">Destinations</span>
            <h2 className="font-display heading-wb heading-wb-center mt-1 text-3xl font-bold uppercase sm:text-4xl">
              Jakarta Hubs &amp; Corridors
            </h2>
          </div>

          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            {HUB_CORRIDORS.map((hub) => (
              <div key={hub.id} className="wb-card overflow-hidden rounded-sm">
                <img
                  src={hub.image}
                  alt={hub.corridor}
                  className="h-52 w-full object-cover"
                />
                <div className="p-6">
                  <h3 className="font-display flex items-center gap-1.5 text-lg font-bold text-black">
                    <MapPin className="h-4 w-4 shrink-0 text-[#1089ff]" />
                    <span>{hub.corridor}</span>
                  </h3>
                  <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      {hub.schedule}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('admin', { zone: hub.zone })}
                      className="rounded bg-[#1089ff] px-3 py-1 font-bold text-white transition hover:bg-[#0070e0]"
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

      {/* 6. WaterBoat Split Photo + "Book & Dispatch A Parcel" Form */}
      <section id="portal-dispatch" className="py-20">
        <div className="mx-auto grid max-w-7xl items-start gap-12 px-4 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-5">
            <img
              src="/images/corridor_dock.jpg"
              alt="SwiftBox Dispatch Loading Dock"
              className="w-full rounded object-cover shadow-md"
            />
            {bookingCreated && (
              <div className="rounded border border-emerald-200 bg-emerald-50 p-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div className="flex-1">
                    <div className="text-sm font-bold text-emerald-950">
                      Shipment Dispatched! Tracking ID:{' '}
                      <span className="font-mono text-[#1089ff]">
                        {bookingCreated.tracking_id}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-emerald-800">
                      Assigned to {bookingCreated.assigned_driver_name} ·{' '}
                      {bookingCreated.current_site_or_route}.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateTab('scanner', { trackingId: bookingCreated.tracking_id })
                        }
                        className="rounded bg-[#1089ff] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0070e0]"
                      >
                        Scan in Warehouse App &rarr;
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateTab('driver', { trackingId: bookingCreated.tracking_id })
                        }
                        className="rounded border border-[#1089ff] bg-white px-3 py-1.5 text-xs font-bold text-[#1089ff] hover:bg-slate-50"
                      >
                        Deliver in Driver App &rarr;
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-5">
            <span className="font-serif-accent text-2xl text-[#1089ff]">Book Now</span>
            <h2 className="font-display heading-wb mt-1 text-3xl font-bold uppercase">
              Dispatch A Parcel
            </h2>

            <form onSubmit={handleBookShipment} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Merchant / Sender:
                </label>
                <input
                  required
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm text-black focus:border-[#1089ff] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Origin Hub:
                </label>
                <input
                  required
                  value={senderOrigin}
                  onChange={(e) => setSenderOrigin(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm text-black focus:border-[#1089ff] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Recipient Name:
                </label>
                <input
                  required
                  placeholder="Nadia Hartono"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm text-black focus:border-[#1089ff] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Phone Number:
                </label>
                <input
                  required
                  value={recipientPhone}
                  onChange={(e) => setRecipientPhone(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm text-black focus:border-[#1089ff] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Destination Zone &amp; Tier:
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={destinationZone}
                    onChange={(e) => setDestinationZone(e.target.value)}
                    className="col-span-2 rounded border border-slate-300 bg-white px-3 py-2 text-sm text-black focus:border-[#1089ff] focus:outline-none"
                  >
                    <option value="South Jakarta">South Jakarta</option>
                    <option value="Central Jakarta">Central Jakarta</option>
                    <option value="North Jakarta">North Jakarta</option>
                    <option value="West Jakarta">West Jakarta</option>
                    <option value="East Jakarta">East Jakarta</option>
                    <option value="Bekasi">Bekasi (DC-B)</option>
                  </select>
                  <select
                    value={serviceTier}
                    onChange={(e) => setServiceTier(e.target.value as any)}
                    className="rounded border border-slate-300 bg-white px-2 py-2 text-sm text-black focus:border-[#1089ff] focus:outline-none"
                  >
                    <option value="SAME_DAY">Same Day</option>
                    <option value="NEXT_DAY">Next Day</option>
                    <option value="REGULAR">Regular</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Jakarta Delivery Address:
                </label>
                <input
                  required
                  placeholder="Jl. Jenderal Sudirman Kav. 52, Jakarta Selatan"
                  value={recipientAddress}
                  onChange={(e) => setRecipientAddress(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm text-black focus:border-[#1089ff] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Weight (kg):
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm text-black focus:border-[#1089ff] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Notes:
                </label>
                <input
                  placeholder="Lobby drop / fragile"
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm text-black focus:border-[#1089ff] focus:outline-none"
                />
              </div>

              {bookingError && (
                <div className="rounded bg-rose-50 px-3 py-2 text-xs text-rose-700 sm:col-span-2">
                  {bookingError}
                </div>
              )}

              <div className="pt-1 sm:col-span-2">
                <button
                  type="submit"
                  disabled={bookingBusy}
                  className="rounded bg-[#1089ff] px-8 py-3.5 text-sm font-bold tracking-wider text-white uppercase transition hover:bg-[#0070e0] disabled:opacity-60"
                >
                  {bookingBusy ? 'Dispatching...' : 'Book & Dispatch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* 7. WaterBoat 4-Member Team Grid (Group 3) */}
      <section className="pb-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto mb-14 max-w-xl text-center">
            <span className="font-serif-accent text-2xl text-[#1089ff]">Team</span>
            <h2 className="font-display heading-wb heading-wb-center mt-1 text-3xl font-bold uppercase sm:text-4xl">
              Our Group 3 Team
            </h2>
          </div>

          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {TEAM_MEMBERS.map((member) => (
              <div key={member.id} className="text-center">
                <div className="flex h-56 items-center justify-center rounded bg-[#f8f9fa] border border-slate-200/80">
                  <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#1089ff] font-display text-3xl font-bold text-white shadow">
                    {member.initials}
                  </div>
                </div>
                <div className="pt-4">
                  <h3 className="font-display text-lg font-bold text-black">{member.name}</h3>
                  <div className="text-sm font-semibold text-[#1089ff]">{member.role}</div>
                  <div className="mt-1 font-mono text-xs text-slate-400">{member.id}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 8. WaterBoat 3-Column Testimonials (.testimony-39291 style) */}
      <section className="pb-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto mb-14 max-w-xl text-center">
            <span className="font-serif-accent text-2xl text-[#1089ff]">Testimonial</span>
            <h2 className="font-display heading-wb heading-wb-center mt-1 text-3xl font-bold uppercase sm:text-4xl">
              What Teams Are Saying
            </h2>
          </div>

          <div className="grid gap-8 md:grid-cols-3">
            {[
              {
                quote:
                  'Live parcel lookups dropped from manual spreadsheet searching to under 10 milliseconds with S3 Proof-of-Delivery photos right inside the CS Portal.',
                author: 'Rina Permata',
                role: 'CS Desk Lead · Jakarta HQ',
              },
              {
                quote:
                  'Even when DC-A Sunter Wi-Fi drops during holiday peaks, our handheld scanners queue events offline with UUID scanIds and sync cleanly on reconnect.',
                author: 'Andi Pratama',
                role: 'Warehouse Lead · DC-A Sunter',
              },
              {
                quote:
                  'Quarantining malformed 3PL records to vendor-sync-dlq ensures partner portal hiccups never block live delivery tracking across Greater Jakarta.',
                author: 'Hendra Wijaya',
                role: '3PL Partner Operations',
              },
            ].map((t) => (
              <div key={t.author}>
                <blockquote className="relative rounded border border-slate-200 bg-white p-7 text-sm leading-relaxed text-slate-600 italic">
                  <p>{t.quote}</p>
                  <span className="font-serif absolute right-4 bottom-2 text-4xl leading-none text-[#1089ff]">
                    &rdquo;
                  </span>
                </blockquote>
                <div className="mt-5 flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1089ff] font-display text-sm font-bold text-white">
                    {t.author
                      .split(' ')
                      .map((n) => n[0])
                      .join('')}
                  </div>
                  <div className="leading-tight">
                    <strong className="block text-sm text-black">{t.author}</strong>
                    <span className="text-xs text-slate-400">{t.role}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 9. WaterBoat Bottom Blue-Overlay CTA Banner with #ffc107 Button */}
      <section
        className="relative bg-cover bg-center py-20 text-center text-white"
        style={{ backgroundImage: "url('/images/hero_2.jpg')" }}
      >
        <div className="wb-overlay-blue absolute inset-0" />
        <div className="relative z-10 mx-auto max-w-2xl px-4">
          <h2 className="font-display text-3xl font-bold uppercase sm:text-4xl">
            Test Every SwiftBox SOA Service Live
          </h2>
          <p className="mt-3 text-base text-white/95">
            Switch to the Warehouse Scanner, Driver BYOD app, Admin Portal, or PostgREST SQL Lab
            on this isolated preview branch.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab('scanner')}
              className="rounded bg-[#ffc107] px-8 py-3.5 text-sm font-bold tracking-wider text-white uppercase shadow transition hover:bg-[#e0a800]"
            >
              Launch Warehouse Scanner
            </button>
          </div>
        </div>
      </section>

      {/* 10. WaterBoat 4-Column Light Footer */}
      <footer className="bg-[#f8f9fa] pt-16 pb-10 text-sm text-slate-500">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 md:grid-cols-4">
          <div>
            <div className="mb-4">
              <BrandLogo compact />
            </div>
            <p className="text-xs leading-relaxed text-slate-500">
              SwiftBox Logistics SOA Platform on AWS Elastic Beanstalk, RDS PostgreSQL 16,
              PostgREST, Amazon SQS, and Amazon S3 in Jakarta (ap-southeast-3).
            </p>
          </div>

          <div>
            <h4 className="font-display mb-4 text-sm font-bold tracking-wider text-black uppercase">
              Our Services
            </h4>
            <ul className="space-y-2 text-xs">
              <li>Parcel Scan Service (SQS Buffer)</li>
              <li>Shipment Tracking (&lt;1s Lookup)</li>
              <li>Vendor Sync Service (2H Batch)</li>
              <li>User Access (MFA &amp; Revocation)</li>
            </ul>
          </div>

          <div>
            <h4 className="font-display mb-4 text-sm font-bold tracking-wider text-black uppercase">
              Client Applications
            </h4>
            <ul className="space-y-2 text-xs">
              {isStaffAuthed && (
                <li>
                  <button onClick={() => onNavigateTab('cs')} className="hover:text-[#1089ff]">
                    Customer Service Portal
                  </button>
                </li>
              )}
              <li>
                <button onClick={() => onNavigateTab('scanner')} className="hover:text-[#1089ff]">
                  Warehouse Scanner (DC-A / DC-B)
                </button>
              </li>
              <li>
                <button onClick={() => onNavigateTab('driver')} className="hover:text-[#1089ff]">
                  Driver Mobile BYOD App
                </button>
              </li>
              {isAdminAuthed && (
                <li>
                  <button onClick={() => onNavigateTab('soa')} className="hover:text-[#1089ff]">
                    SQS &amp; PostgREST SQL Explorer
                  </button>
                </li>
              )}
            </ul>
          </div>

          <div>
            <h4 className="font-display mb-4 text-sm font-bold tracking-wider text-black uppercase">
              Environment
            </h4>
            <ul className="space-y-2 text-xs">
              <li>PostgreSQL 16 + PostgREST api.*</li>
              <li>Branch: demo/swiftbox-waterboat</li>
              <li>Main &amp; GitHub: Untouched</li>
              <li>Happy Holidays from Group 3</li>
            </ul>
          </div>
        </div>

        <div className="mx-auto mt-12 max-w-7xl border-t border-slate-200 px-4 pt-6 text-center text-xs text-slate-400 sm:px-6">
          Copyright &copy; {new Date().getFullYear()} SwiftBox Logistics — Cloud Technology SOA Group
          3 · Isolated Local Demo
        </div>
      </footer>

      {/* S3 Proof-of-Delivery Lightbox */}
      {podLightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setPodLightboxUrl(null)}
        >
          <div
            className="relative max-w-2xl overflow-hidden rounded bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#1089ff] px-4 py-3 text-xs font-bold text-white">
              <span className="font-mono">Amazon S3: swiftbox-pod-photos</span>
              <button onClick={() => setPodLightboxUrl(null)} className="rounded p-1 hover:bg-white/20">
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
