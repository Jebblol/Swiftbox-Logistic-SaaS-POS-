import React, { useEffect, useState } from 'react';

export const SANTA_EASTER_EGG_EVENT = 'swiftbox:santa-easter-egg';

export function triggerSantaEasterEgg(): void {
  window.dispatchEvent(new CustomEvent(SANTA_EASTER_EGG_EVENT));
}

export const SantaEasterEgg: React.FC = () => {
  const [flying, setFlying] = useState(false);
  const [flyKey, setFlyKey] = useState(0);
  const [hoCount, setHoCount] = useState(0);

  useEffect(() => {
    let buffer = '';
    let hideTimer: number | undefined;

    const launch = () => {
      setFlyKey((k) => k + 1);
      setHoCount((c) => c + 1);
      setFlying(true);
      if (hideTimer) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        setFlying(false);
      }, 5400);
    };

    const onCustom = () => launch();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.length !== 1) return;
      buffer = (buffer + e.key.toLowerCase()).slice(-10);
      if (buffer.endsWith('santa') || buffer.endsWith('hohoho')) {
        buffer = '';
        launch();
      }
    };

    window.addEventListener(SANTA_EASTER_EGG_EVENT, onCustom);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener(SANTA_EASTER_EGG_EVENT, onCustom);
      window.removeEventListener('keydown', onKeyDown);
      if (hideTimer) window.clearTimeout(hideTimer);
    };
  }, []);

  return (
    <>
      {/* Hidden Peeking Santa Easter Egg Trigger (bottom-left edge) */}
      <button
        type="button"
        onClick={triggerSantaEasterEgg}
        title="Psst... Ho Ho Ho! Click Santa!"
        aria-label="Santa Easter Egg"
        className="group fixed bottom-0 left-3 z-40 flex flex-col items-center translate-y-4 transition-transform duration-300 hover:translate-y-0 focus:outline-none"
      >
        <span className="mb-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white opacity-0 shadow transition-opacity group-hover:opacity-100">
          Ho Ho Ho!
        </span>
        <svg viewBox="0 0 64 56" className="h-12 w-14 drop-shadow-md" aria-hidden="true">
          {/* Santa Hat */}
          <path
            d="M12 24 C18 4, 46 2, 54 18 L50 24 Z"
            fill="#dc2626"
            stroke="#991b1b"
            strokeWidth="1.5"
          />
          <circle cx="55" cy="19" r="5" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.2" />
          <rect x="10" y="21" width="42" height="8" rx="4" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.2" />
          {/* Santa Face */}
          <circle cx="31" cy="36" r="13" fill="#fde2c4" />
          <circle cx="26" cy="34" r="1.8" fill="#1e293b" />
          <circle cx="36" cy="34" r="1.8" fill="#1e293b" />
          <circle cx="31" cy="38" r="2.4" fill="#ef4444" />
          {/* Fluffy White Beard */}
          <path
            d="M18 38 C18 52, 44 52, 44 38 C40 42, 35 41, 31 43 C27 41, 22 42, 18 38 Z"
            fill="#ffffff"
            stroke="#e2e8f0"
            strokeWidth="1.2"
          />
        </svg>
      </button>

      {/* Flying Santa & Reindeer Sleigh Overlay */}
      {flying && (
        <div
          key={flyKey}
          className="pointer-events-none fixed inset-x-0 top-16 z-50 overflow-hidden"
        >
          <div className="animate-santa-fly inline-flex items-center gap-3">
            {/* Speech Bubble */}
            <div className="rounded-full border-2 border-red-600 bg-white px-4 py-1.5 text-xs font-extrabold tracking-wide text-red-600 shadow-lg">
              HO HO HO! North Pole Express #{hoCount} · &lt;15m SLA!
            </div>

            {/* Sleigh + Santa + Reindeer SVG */}
            <svg viewBox="0 0 220 76" className="h-16 w-48 drop-shadow-xl" aria-hidden="true">
              {/* Sparkle trail */}
              <circle cx="8" cy="40" r="3" fill="#fde047" />
              <circle cx="20" cy="30" r="2" fill="#ffffff" />
              <circle cx="24" cy="48" r="2.5" fill="#38bdf8" />
              {/* Sleigh */}
              <path
                d="M36 52 L98 52 C108 52 114 44 114 36 L106 36 C106 42 102 46 96 46 L42 46 Z"
                fill="#f59e0b"
              />
              <path
                d="M42 46 L94 46 L102 28 L86 28 L80 36 L44 36 Z"
                fill="#dc2626"
                stroke="#991b1b"
                strokeWidth="1.5"
              />
              {/* Parcel bag */}
              <rect x="48" y="24" width="16" height="13" rx="2" fill="#d97706" />
              <rect x="54" y="24" width="4" height="13" fill="#fef3c7" />
              {/* Santa in sleigh */}
              <circle cx="76" cy="24" r="7" fill="#fde2c4" />
              <path d="M69 20 C72 10 82 10 85 19 Z" fill="#dc2626" />
              <rect x="68" y="18" width="16" height="3.5" rx="1.8" fill="#ffffff" />
              <circle cx="86" cy="18" r="2.5" fill="#ffffff" />
              <path d="M70 27 C72 34 80 34 82 27 Z" fill="#ffffff" />
              {/* Reins */}
              <path d="M98 32 Q125 38 152 30" fill="none" stroke="#facc15" strokeWidth="1.5" />
              {/* Rudolph Reindeer */}
              <ellipse cx="166" cy="36" rx="16" ry="8" fill="#92400e" />
              <circle cx="184" cy="28" r="7" fill="#92400e" />
              <circle cx="192" cy="28" r="2.8" fill="#ef4444" />
              {/* Antlers */}
              <path
                d="M182 22 L178 12 M182 17 L186 13 M186 21 L191 12"
                stroke="#78350f"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {/* Legs */}
              <path
                d="M156 42 L150 54 M162 43 L160 54 M174 42 L178 54 M178 41 L186 51"
                stroke="#78350f"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
      )}
    </>
  );
};
