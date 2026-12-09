import React, { useEffect, useRef, useState } from 'react';
import { Compass, Mail, MapPin, Menu, Phone, Settings, Snowflake, X } from 'lucide-react';
import { apiFetch, AppTab } from './lib/api';
import { BrandLogo } from './components/BrandLogo';
import { SnowfallOverlay } from './components/SnowfallOverlay';
import { SantaEasterEgg } from './components/SantaEasterEgg';
import { WaterboatPortal } from './components/WaterboatPortal';
import { AdminPortal } from './components/AdminPortal';
import { WarehouseScanner } from './components/WarehouseScanner';
import { DriverApp } from './components/DriverApp';
import { SoaInspector } from './components/SoaInspector';
import { DemoTourDrawer } from './components/DemoTourDrawer';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AppTab>('portal');
  const [navContext, setNavContext] = useState<{ trackingId?: string; zone?: string }>({});
  const [snowEnabled, setSnowEnabled] = useState(true);
  const [showDemoTour, setShowDemoTour] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  const [infraBadge, setInfraBadge] = useState<{
    branch: string;
    totalQueued: number;
  }>({
    branch: 'demo/swiftbox-waterboat',
    totalQueued: 0,
  });

  async function refreshGlobalInfra() {
    const res = await apiFetch<any>('/api/ops/infrastructure');
    if (res.ok && res.data) {
      const queues = res.data.sqs?.queues || [];
      const totalQueued = queues.reduce((acc: number, q: any) => acc + (q.depth || 0), 0);
      setInfraBadge({
        branch: res.data.gitBranch || 'demo/swiftbox-waterboat',
        totalQueued,
      });
    }
  }

  useEffect(() => {
    void refreshGlobalInfra();
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  function handleNavigateTab(tab: AppTab, opts?: { trackingId?: string; zone?: string }) {
    if (opts) setNavContext(opts);
    setActiveTab(tab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: 'portal', label: 'Home' },
    { id: 'admin', label: 'Admin & CS' },
    { id: 'scanner', label: 'Warehouse Scanner' },
    { id: 'driver', label: 'Driver BYOD' },
    { id: 'soa', label: 'SOA & PostgREST' },
  ];

  return (
    <div className="min-h-screen bg-white text-slate-700">
      {/* Christmas Falling Snow Overlay + Hidden Santa Easter Egg */}
      <SnowfallOverlay enabled={snowEnabled} />
      <SantaEasterEgg />

      {/* 1. WaterBoat Exact .header-top (#f8f9fa contact strip + Brand Logo) */}
      <header className="border-b border-slate-200/70 bg-[#f8f9fa] py-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => handleNavigateTab('portal')}
            className="text-left focus:outline-none"
          >
            <BrandLogo />
          </button>

          <div className="hidden items-center gap-8 lg:flex">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-5 w-5 text-[#1089ff]" />
              <div className="leading-tight">
                <div className="text-[15px] font-semibold text-black">Jakarta Greater Area</div>
                <div className="text-xs text-slate-500">DC-A Sunter · DC-B Bekasi</div>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Phone className="mt-0.5 h-5 w-5 text-[#1089ff]" />
              <div className="leading-tight">
                <div className="text-[15px] font-semibold text-black">+62 21 5099 2340</div>
                <div className="text-xs text-slate-500">24/7 Dispatch Hotline</div>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-5 w-5 text-[#1089ff]" />
              <div className="leading-tight">
                <div className="text-[15px] font-semibold text-black">ops@swiftbox.co.id</div>
                <div className="text-xs text-slate-500">AWS Jakarta ap-southeast-3</div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle Menu"
            className="inline-flex items-center justify-center rounded-md p-2 text-black lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="mt-3 border-t border-slate-200 bg-[#1089ff] px-4 py-3 lg:hidden">
            <div className="flex flex-col gap-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleNavigateTab(item.id)}
                  className={`font-display rounded px-3 py-2 text-left text-sm font-bold tracking-wider uppercase ${
                    activeTab === item.id ? 'bg-white text-[#1089ff]' : 'text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <div className="mt-2 flex gap-2 border-t border-white/20 pt-2">
                <button
                  type="button"
                  onClick={() => setSnowEnabled((v) => !v)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-white/15 px-3 py-2 text-xs font-semibold text-white"
                >
                  <Snowflake className="h-3.5 w-3.5" />
                  Snow: {snowEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDemoTour((v) => !v);
                    setMobileMenuOpen(false);
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-white/15 px-3 py-2 text-xs font-semibold text-white"
                >
                  <Compass className="h-3.5 w-3.5" />
                  Demo Tour
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* 2. WaterBoat Exact Sticky .site-navbar (#1089ff solid blue bar, Oswald uppercase links) */}
      <nav className="sticky top-0 z-30 hidden bg-[#1089ff] shadow-md lg:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6">
          <div className="w-40 font-mono text-[11px] text-white/85">{infraBadge.branch}</div>

          <ul className="flex items-center justify-center gap-2">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleNavigateTab(item.id)}
                    className={`font-display relative inline-flex items-center gap-1.5 px-5 py-4 text-[15px] font-bold tracking-[0.06em] text-white uppercase transition hover:text-white/90 ${
                      active
                        ? 'after:absolute after:right-5 after:bottom-2.5 after:left-5 after:h-[2px] after:bg-white'
                        : ''
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.id === 'soa' && infraBadge.totalQueued > 0 && (
                      <span className="rounded-full bg-white px-1.5 py-0.2 font-mono text-[10px] font-bold text-[#1089ff]">
                        {infraBadge.totalQueued}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Settings Menu (Snowfall + Optional Demo Tour) */}
          <div className="relative flex w-40 justify-end" ref={settingsRef}>
            <button
              type="button"
              onClick={() => setSettingsOpen((o) => !o)}
              aria-label="Settings"
              className="inline-flex items-center gap-1.5 rounded bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/25"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Settings</span>
            </button>

            {settingsOpen && (
              <div className="absolute top-full right-0 mt-2 w-60 rounded border border-slate-200 bg-white p-3 text-slate-700 shadow-xl">
                <div className="border-b border-slate-100 pb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  Display &amp; Demo Settings
                </div>
                <div className="mt-2 space-y-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSnowEnabled((v) => !v)}
                    className="flex w-full items-center justify-between rounded px-2.5 py-2 hover:bg-[#f8f9fa]"
                  >
                    <span className="flex items-center gap-2 font-semibold text-black">
                      <Snowflake className="h-4 w-4 text-[#1089ff]" />
                      Christmas Snow
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        snowEnabled ? 'bg-[#1089ff] text-white' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {snowEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowDemoTour((v) => !v);
                      setSettingsOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded px-2.5 py-2 hover:bg-[#f8f9fa]"
                  >
                    <span className="flex items-center gap-2 font-semibold text-black">
                      <Compass className="h-4 w-4 text-[#1089ff]" />
                      Guided Demo Tour
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        showDemoTour ? 'bg-[#1089ff] text-white' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {showDemoTour ? 'OPEN' : 'OFF'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </nav>

      <main>
        {activeTab === 'portal' && (
          <WaterboatPortal
            onNavigateTab={handleNavigateTab}
            onRefreshGlobal={() => void refreshGlobalInfra()}
          />
        )}
        {activeTab === 'admin' && (
          <AdminPortal
            initialTrackingId={navContext.trackingId}
            initialZone={navContext.zone}
            onRefreshGlobal={() => void refreshGlobalInfra()}
          />
        )}
        {activeTab === 'scanner' && (
          <WarehouseScanner
            initialTrackingId={navContext.trackingId}
            onRefreshGlobal={() => void refreshGlobalInfra()}
          />
        )}
        {activeTab === 'driver' && (
          <DriverApp
            initialTrackingId={navContext.trackingId}
            onRefreshGlobal={() => void refreshGlobalInfra()}
          />
        )}
        {activeTab === 'soa' && (
          <SoaInspector onRefreshGlobal={() => void refreshGlobalInfra()} />
        )}
      </main>

      {showDemoTour && (
        <DemoTourDrawer
          onNavigateTab={(tab) => handleNavigateTab(tab)}
          onClose={() => setShowDemoTour(false)}
        />
      )}
    </div>
  );
};

export default App;
