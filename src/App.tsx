import React, { useEffect, useState } from 'react';
import {
  CloudCog,
  GitBranch,
  Globe,
  ShieldCheck,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import { apiFetch, AppTab } from './lib/api';
import { WaterboatPortal } from './components/WaterboatPortal';
import { AdminPortal } from './components/AdminPortal';
import { WarehouseScanner } from './components/WarehouseScanner';
import { DriverApp } from './components/DriverApp';
import { SoaInspector } from './components/SoaInspector';
import { DemoTourDrawer } from './components/DemoTourDrawer';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AppTab>('portal');
  const [navContext, setNavContext] = useState<{ trackingId?: string; zone?: string }>({});
  const [infraBadge, setInfraBadge] = useState<{
    branch: string;
    totalQueued: number;
    dbEngine: string;
  }>({
    branch: 'demo/swiftbox-waterboat',
    totalQueued: 3,
    dbEngine: 'PostgreSQL 16',
  });

  async function refreshGlobalInfra() {
    const res = await apiFetch<any>('/api/ops/infrastructure');
    if (res.ok && res.data) {
      const queues = res.data.sqs?.queues || [];
      const totalQueued = queues.reduce((acc: number, q: any) => acc + (q.depth || 0), 0);
      setInfraBadge({
        branch: res.data.gitBranch || 'demo/swiftbox-waterboat',
        totalQueued,
        dbEngine: res.data.database?.engine || 'pglite-postgresql-16',
      });
    }
  }

  useEffect(() => {
    void refreshGlobalInfra();
  }, []);

  function handleNavigateTab(tab: AppTab, opts?: { trackingId?: string; zone?: string }) {
    if (opts) setNavContext(opts);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const tabs: Array<{ id: AppTab; label: string; icon: React.ComponentType<any> }> = [
    { id: 'portal', label: 'Brand Portal', icon: Globe },
    { id: 'admin', label: 'Admin & CS', icon: ShieldCheck },
    { id: 'scanner', label: 'Warehouse Scanner', icon: WifiOff },
    { id: 'driver', label: 'Driver BYOD', icon: Smartphone },
    { id: 'soa', label: 'SQS & PostgREST', icon: CloudCog },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Global Isolated Demo Switcher */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950 text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
          <div className="flex items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono font-semibold text-emerald-300">
              <GitBranch className="h-3 w-3" />
              {infraBadge.branch}
            </span>
            <span className="hidden text-slate-400 md:inline">
              Isolated Local Preview · <strong className="text-slate-200">main</strong> &amp; GitHub
              untouched
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {tabs.map((t) => {
              const Icon = t.icon;
              const isActive = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => handleNavigateTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    isActive
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                  {t.id === 'soa' && (
                    <span className="rounded bg-slate-900/80 px-1.5 py-0.2 font-mono text-[10px] text-amber-300">
                      {infraBadge.totalQueued}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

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

      <DemoTourDrawer onNavigateTab={(tab) => handleNavigateTab(tab)} />
    </div>
  );
};

export default App;
