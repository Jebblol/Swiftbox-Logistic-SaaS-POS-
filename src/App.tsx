import React, { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Compass,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Phone,
  Settings,
  ShieldCheck,
  Snowflake,
  X,
} from 'lucide-react';
import { apiFetch, AppTab, clearSession, getSavedSession, UserSession } from './lib/api';
import { BrandLogo } from './components/BrandLogo';
import { SnowfallOverlay } from './components/SnowfallOverlay';
import { SantaEasterEgg } from './components/SantaEasterEgg';
import { WaterboatPortal } from './components/WaterboatPortal';
import { AdminPortal } from './components/AdminPortal';
import { WarehouseScanner } from './components/WarehouseScanner';
import { DriverApp } from './components/DriverApp';
import { SoaInspector } from './components/SoaInspector';
import { DemoTourDrawer } from './components/DemoTourDrawer';
import { AdminLoginModal } from './components/AdminLoginModal';

function getInitialStaffSession(): UserSession | null {
  const saved = getSavedSession('admin');
  if (!saved?.user) return null;
  if (saved.user.role === 'ADMIN' && saved.user.mfaVerified) return saved;
  if (saved.user.role === 'CS_AGENT') return saved;
  return null;
}

function formatJakartaWib(): string {
  return (
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date()) + ' WIB'
  );
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AppTab>('portal');
  const [jakartaTime, setJakartaTime] = useState<string>(() => formatJakartaWib());
  const [navContext, setNavContext] = useState<{ trackingId?: string; zone?: string }>({});
  const [snowEnabled, setSnowEnabled] = useState(true);
  const [showDemoTour, setShowDemoTour] = useState(false);
  const [showStaffLogin, setShowStaffLogin] = useState(false);
  const [staffSession, setStaffSession] = useState<UserSession | null>(() =>
    getInitialStaffSession()
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  const [infraBadge, setInfraBadge] = useState<{
    branch: string;
    totalQueued: number;
  }>({
    branch: 'main',
    totalQueued: 0,
  });

  const isStaffAuthed = Boolean(
    staffSession &&
      (staffSession.user.role === 'CS_AGENT' ||
        (staffSession.user.role === 'ADMIN' && staffSession.user.mfaVerified))
  );

  const isAdminAuthed = Boolean(
    staffSession && staffSession.user.role === 'ADMIN' && staffSession.user.mfaVerified
  );

  async function refreshGlobalInfra(sessionOverride?: UserSession | null) {
    const active = sessionOverride !== undefined ? sessionOverride : staffSession;
    if (!active || active.user.role !== 'ADMIN' || !active.user.mfaVerified) {
      return;
    }
    const res = await apiFetch<any>('/api/ops/infrastructure', { token: active.token });
    if (res.ok && res.data) {
      const queues = res.data.sqs?.queues || [];
      const totalQueued = queues.reduce((acc: number, q: any) => acc + (q.depth || 0), 0);
      setInfraBadge({
        branch: res.data.gitBranch || 'main',
        totalQueued,
      });
    } else if (res.status === 401 || res.status === 403) {
      clearSession('admin');
      setStaffSession(null);
    }
  }

  useEffect(() => {
    const clockTimer = window.setInterval(() => {
      setJakartaTime(formatJakartaWib());
    }, 1000);
    return () => window.clearInterval(clockTimer);
  }, []);

  useEffect(() => {
    if (!staffSession) return;
    void apiFetch('/api/auth/me', { token: staffSession.token }).then((res) => {
      if (!res.ok) {
        clearSession('admin');
        setStaffSession(null);
      } else if (staffSession.user.role === 'ADMIN' && staffSession.user.mfaVerified) {
        void refreshGlobalInfra(staffSession);
      }
    });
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
    if (tab === 'cs' && !isStaffAuthed) {
      setShowStaffLogin(true);
      setMobileMenuOpen(false);
      return;
    }
    if ((tab === 'admin' || tab === 'soa') && !isAdminAuthed) {
      setShowStaffLogin(true);
      setMobileMenuOpen(false);
      return;
    }
    if (opts) setNavContext(opts);
    setActiveTab(tab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleStaffSignOut() {
    clearSession('admin');
    setStaffSession(null);
    setSettingsOpen(false);
    setMobileMenuOpen(false);
    setInfraBadge((prev) => ({ ...prev, totalQueued: 0 }));
    if (activeTab === 'cs' || activeTab === 'admin' || activeTab === 'soa') {
      setActiveTab('portal');
    }
  }

  const navItems: Array<{ id: AppTab; label: string }> = [
    { id: 'portal', label: 'Home' },
    ...(isStaffAuthed ? [{ id: 'cs' as AppTab, label: 'CS Portal' }] : []),
    ...(isAdminAuthed ? [{ id: 'admin' as AppTab, label: 'Admin Security' }] : []),
    { id: 'scanner', label: 'Warehouse Scanner' },
    { id: 'driver', label: 'Driver BYOD' },
    ...(isAdminAuthed ? [{ id: 'soa' as AppTab, label: 'SOA & PostgREST' }] : []),
  ];

  return (
    <div className="min-h-screen bg-white text-slate-700">
      <SnowfallOverlay enabled={snowEnabled} />
      <SantaEasterEgg />

      {/* 1. WaterBoat Exact .header-top */}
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
              <div className="mt-2 flex flex-wrap gap-2 border-t border-white/20 pt-2">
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
                {isStaffAuthed ? (
                  <button
                    type="button"
                    onClick={handleStaffSignOut}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded bg-white px-3 py-2 text-xs font-bold text-[#1089ff]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out ({staffSession?.user.role})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setShowStaffLogin(true);
                      setMobileMenuOpen(false);
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded bg-white px-3 py-2 text-xs font-bold text-[#1089ff]"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Staff / Admin Sign-In
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* 2. WaterBoat Exact Sticky .site-navbar */}
      <nav className="sticky top-0 z-30 hidden bg-[#1089ff] shadow-md lg:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6">
          <div className="flex w-40 items-center gap-1.5 font-mono text-xs font-medium text-white/95">
            <Clock className="h-3.5 w-3.5 text-white/80" />
            <span>{jakartaTime}</span>
          </div>

          <ul className="flex items-center justify-center gap-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleNavigateTab(item.id)}
                    className={`font-display relative inline-flex items-center gap-1.5 px-4 py-4 text-[15px] font-bold tracking-[0.06em] text-white uppercase transition hover:text-white/90 ${
                      active
                        ? 'after:absolute after:right-4 after:bottom-2.5 after:left-4 after:h-[2px] after:bg-white'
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

          {/* Settings Menu */}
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
              <div className="absolute top-full right-0 mt-2 w-64 rounded border border-slate-200 bg-white p-3 text-slate-700 shadow-xl">
                <div className="border-b border-slate-100 pb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  Display &amp; Staff Access
                </div>
                <div className="mt-2 space-y-1.5 text-xs">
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

                  <div className="my-1.5 border-t border-slate-100 pt-1.5">
                    {isStaffAuthed ? (
                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5 rounded bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                          <span>
                            {isAdminAuthed
                              ? 'Admin MFA · All Consoles'
                              : 'CS Desk · Tracking & Dispatch'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleStaffSignOut}
                          className="flex w-full items-center justify-center gap-1.5 rounded border border-slate-200 px-2.5 py-2 font-semibold text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          Sign Out
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setShowStaffLogin(true);
                          setSettingsOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded bg-[#1089ff] px-3 py-2 font-bold text-white hover:bg-[#0070e0]"
                      >
                        <span className="flex items-center gap-2">
                          <Lock className="h-3.5 w-3.5" />
                          Staff / Admin Sign-In
                        </span>
                        <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px]">
                          RBAC
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </nav>

      <main>
        {activeTab === 'portal' && (
          <WaterboatPortal
            isStaffAuthed={isStaffAuthed}
            isAdminAuthed={isAdminAuthed}
            onNavigateTab={handleNavigateTab}
            onRefreshGlobal={() => void refreshGlobalInfra()}
          />
        )}
        {activeTab === 'cs' && isStaffAuthed && staffSession && (
          <AdminPortal
            mode="cs"
            session={staffSession}
            initialTrackingId={navContext.trackingId}
            initialZone={navContext.zone}
            onRefreshGlobal={() => void refreshGlobalInfra()}
            onAdminSessionChange={(sess) => {
              setStaffSession(sess);
              void refreshGlobalInfra(sess);
            }}
            onOpenAdminLogin={() => setShowStaffLogin(true)}
          />
        )}
        {activeTab === 'admin' && isAdminAuthed && staffSession && (
          <AdminPortal
            mode="admin"
            session={staffSession}
            initialTrackingId={navContext.trackingId}
            initialZone={navContext.zone}
            onRefreshGlobal={() => void refreshGlobalInfra()}
            onAdminSessionChange={(sess) => {
              setStaffSession(sess);
              void refreshGlobalInfra(sess);
            }}
            onOpenAdminLogin={() => setShowStaffLogin(true)}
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
        {activeTab === 'soa' && isAdminAuthed && staffSession && (
          <SoaInspector
            adminToken={staffSession.token}
            onRefreshGlobal={() => void refreshGlobalInfra()}
          />
        )}
      </main>

      {showDemoTour && (
        <DemoTourDrawer
          isAdminAuthed={isAdminAuthed}
          onNavigateTab={(tab) => handleNavigateTab(tab)}
          onOpenAdminLogin={() => setShowStaffLogin(true)}
          onClose={() => setShowDemoTour(false)}
        />
      )}

      {showStaffLogin && (
        <AdminLoginModal
          onClose={() => setShowStaffLogin(false)}
          onAuthenticated={(verifiedSession) => {
            setStaffSession(verifiedSession);
            setShowStaffLogin(false);
            if (verifiedSession.user.role === 'ADMIN') {
              setActiveTab('admin');
              void refreshGlobalInfra(verifiedSession);
            } else {
              setActiveTab('cs');
            }
          }}
        />
      )}
    </div>
  );
};

export default App;
