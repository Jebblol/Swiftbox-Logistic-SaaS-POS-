import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Compass, PlayCircle } from 'lucide-react';
import { AppTab } from '../lib/api';

interface DemoTourDrawerProps {
  onNavigateTab: (tab: AppTab) => void;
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
    detail: 'Track SBX-JKT-260101 in the WaterBoat-themed Portal hero or create a new parcel in Book & Dispatch.',
    tab: 'portal',
    actionLabel: 'Open Brand Portal',
  },
  {
    id: 'step-2',
    title: '2. Offline Wi-Fi Scan + 409 Dedup',
    detail: 'In Warehouse Scanner, click "Drop Wi-Fi", scan a parcel, click "Reconnect Wi-Fi" (202), then test "409 Duplicate Retry".',
    tab: 'scanner',
    actionLabel: 'Open Scanner',
  },
  {
    id: 'step-3',
    title: '3. Driver PoD Upload + Revoked 401',
    detail: 'Deliver a parcel with S3 PoD photo, then switch to "Lost Realme C55" to see instant 401 UNAUTHORIZED lockout.',
    tab: 'driver',
    actionLabel: 'Open Driver BYOD',
  },
  {
    id: 'step-4',
    title: '4. Admin MFA & Device Revocation',
    detail: 'Verify Admin MFA (code 290270) inside Admin & CS Portal -> Security tab to revoke or restore any device.',
    tab: 'admin',
    actionLabel: 'Open Admin Portal',
  },
  {
    id: 'step-5',
    title: '5. 2H Vendor Sync, DLQ & PostgREST',
    detail: 'Inject a poison record, trigger the 2-hour batch, replay from DLQ, and run live PostgREST SQL queries.',
    tab: 'soa',
    actionLabel: 'Open SOA & PostgREST',
  },
];

export const DemoTourDrawer: React.FC<DemoTourDrawerProps> = ({ onNavigateTab }) => {
  const [open, setOpen] = useState(false);
  const [completed, setCompleted] = useState<string[]>([]);

  const toggleDone = (id: string) => {
    setCompleted((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="fixed right-4 bottom-4 z-40 w-[340px] max-w-[calc(100vw-2rem)]">
      <div className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 text-white shadow-2xl">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex w-full items-center justify-between bg-gradient-to-r from-indigo-700 to-slate-900 px-4 py-3 text-left"
        >
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-amber-400" />
            <div>
              <div className="text-xs font-bold">Guided 2-Min Demo Tour</div>
              <div className="text-[10px] text-slate-300">
                {completed.length}/5 workflows tested · Isolated branch
              </div>
            </div>
          </div>
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>

        {open && (
          <div className="max-h-[65vh] space-y-2.5 overflow-y-auto p-3.5">
            {DEMO_STEPS.map((step) => {
              const isDone = completed.includes(step.id);
              return (
                <div
                  key={step.id}
                  className={`rounded-xl border p-3 text-xs ${
                    isDone
                      ? 'border-emerald-500/40 bg-emerald-950/30'
                      : 'border-slate-800 bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => toggleDone(step.id)}
                      className="flex items-center gap-1.5 text-left font-bold text-white"
                    >
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          isDone ? 'text-emerald-400' : 'text-slate-600'
                        }`}
                      />
                      <span>{step.title}</span>
                    </button>
                  </div>
                  <p className="mt-1 pl-5 text-[11px] leading-relaxed text-slate-400">
                    {step.detail}
                  </p>
                  <div className="mt-2 pl-5">
                    <button
                      type="button"
                      onClick={() => onNavigateTab(step.tab)}
                      className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1 text-[10px] font-bold text-slate-950 hover:bg-amber-400"
                    >
                      <PlayCircle className="h-3 w-3" />
                      {step.actionLabel}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
