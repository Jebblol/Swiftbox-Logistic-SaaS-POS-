import React from 'react';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ variant = 'dark', compact = false }) => {
  const titleColor = variant === 'light' ? 'text-white' : 'text-slate-900';
  const subColor = variant === 'light' ? 'text-amber-300' : 'text-indigo-600';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-blue-700 to-slate-900 shadow-md ring-1 ring-white/15">
        <svg viewBox="0 0 32 32" className="h-6 w-6" fill="none" aria-hidden="true">
          <path
            d="M16 4L27 10V22L16 28L5 22V10L16 4Z"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M5 10L16 16L27 10" stroke="#93C5FD" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M16 16V28" stroke="#93C5FD" strokeWidth="1.8" />
          <path
            d="M19 13.5L26 9.5M23 8.5L26.5 9.3L25.5 12.8"
            stroke="#F59E0B"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="leading-none">
        <div className={`font-display text-xl font-bold tracking-wider uppercase ${titleColor}`}>
          Swift<span className="text-amber-500">Box</span>
        </div>
        {!compact && (
          <div className={`text-[10px] font-semibold tracking-[0.18em] uppercase ${subColor}`}>
            Jakarta Express SOA
          </div>
        )}
      </div>
    </div>
  );
};
