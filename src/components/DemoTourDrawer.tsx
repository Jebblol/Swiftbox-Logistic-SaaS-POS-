import React, { useState } from 'react';
import { CheckCircle2, Compass, PlayCircle, X } from 'lucide-react';
import { AppTab } from '../lib/api';

interface DemoTourDrawerProps {
  isAdminAuthed: boolean;
  onNavigateTab: (tab: AppTab) => void;
  onOpenAdminLogin: () => void;
  onClose: () => void;
}

const DEMO_STEPS: Array<{
  id: string;
  title: string;
  detail: string;
  tab: AppTab;
  actionLabel: string;
}> = [
  {
    id: 'step-1',
    title: '1. Instant <1s Tracking & Dispatch',
    detail:
      'Track SBX-JKT-260101 in the WaterBoat-themed Portal hero or create a new parcel in Dispatch A Parcel.',
    tab: 'portal',
    actionLabel: 'Open Home Portal',
  },
  {
    id: 'step-2',
    title: '2. Offline Wi-Fi Scan + 409 Dedup',
    detail:
      'In Warehouse Scanner, click "Drop Wi-Fi", scan a parcel, click "Reconnect Wi-Fi" (202), then test "409 Duplicate Retry".',
    tab: 'scanner',
    actionLabel: 'Open Scanner',
  },
  {
    id: 'step-3',
    title: '3. Driver PoD Upload + Revoked 401',
    detail:
      'Deliver a parcel with S3 PoD photo, then switch to "Lost Realme C55" to see instant 401 UNAUTHORIZED lockout.',
    tab: 'driver',
    actionLabel: 'Open Driver BYOD',
  },
  {
    id: 'step-4',
    title: '4. Admin MFA & Device Revocation',
    detail:
      'Verify Admin MFA (code 290270) inside Admin & CS -> Security tab to revoke or restore any device.',
    tab: 'admin',
    actionLabel: 'Open Admin & CS',
  },
  {
    id: 'step-5',
    title: '5. 2H Vendor Sync, DLQ & PostgREST',
    detail:
      'Inject a poison record, trigger the 2-hour batch, replay from DLQ, and run live PostgREST SQL queries.',
    tab: 'soa',
    actionLabel: 'Open SOA & PostgREST',
  },
];

export const DemoTourDrawer: React.FC<DemoTourDrawerProps> = ({
  isAdminAuthed,
  onNavigateTab,
  onOpenAdminLogin,
  onClose,
}) => {
  const [completed, setCompleted] = useState<string[]>([]);

  const toggleDone = (id: string) => {
    setCompleted((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="fixed right-4 bottom-4 z-40 w-[340px] max-w-[calc(100vw-2rem)]">
      <div className="overflow-hidden rounded border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-[#1089ff] px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-white" />
            <div>
              <div className="text-xs font-bold">Guided 2-Min Demo Tour</div>
              <div className="text-[10px] text-white/85">
                {completed.length}/5 workflows tested · SwiftBox SOA
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Demo Tour"
            className="rounded p-1 text-white/90 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] space-y-2.5 overflow-y-auto bg-[#f8f9fa] p-3.5">
          {DEMO_STEPS.map((step) => {
            const isDone = completed.includes(step.id);
            return (
              <div
                key={step.id}
                className={`rounded border p-3 text-xs ${
                  isDone ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleDone(step.id)}
                  className="flex items-center gap-1.5 text-left font-bold text-black"
                >
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      isDone ? 'text-emerald-600' : 'text-slate-300'
                    }`}
                  />
                  <span>{step.title}</span>
                </button>
                <p className="mt-1 pl-5 text-[11px] leading-relaxed text-slate-600">
                  {step.detail}
                </p>
                <div className="mt-2 pl-5">
                  <button
                    type="button"
                    onClick={() => {
                      if ((step.tab === 'soa' || step.tab === 'admin') && !isAdminAuthed) {
                        onOpenAdminLogin();
                      } else {
                        onNavigateTab(step.tab);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded bg-[#1089ff] px-2.5 py-1 text-[10px] font-bold text-white hover:bg-[#0070e0]"
                  >
                    <PlayCircle className="h-3 w-3" />
                    {(step.tab === 'soa' || step.tab === 'admin') && !isAdminAuthed
                      ? 'Admin Sign-In to Unlock'
                      : step.actionLabel}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
