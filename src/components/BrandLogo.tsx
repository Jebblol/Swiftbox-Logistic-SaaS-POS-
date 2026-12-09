import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
}

/**
 * SwiftBox logo recreating the exact visual lockup of waterboat-master/images/logo.png:
 * clean minimal black monoline vector mark stacked above bold #1089ff Oswald uppercase wordmark.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false }) => {
  return (
    <div className="inline-flex flex-col items-center select-none">
      <svg
        viewBox="0 0 84 44"
        className={compact ? 'h-8 w-auto' : 'h-10 w-auto'}
        fill="none"
        aria-hidden="true"
      >
        {/* Minimal monoline express parcel cube */}
        <path
          d="M42 4L60 13V30L42 39L24 30V13L42 4Z"
          stroke="#000000"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M24 13L42 22L60 13"
          stroke="#000000"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M42 22V39" stroke="#000000" strokeWidth="2.2" strokeLinecap="round" />
        {/* WaterBoat-style crisp horizontal speed/horizon strokes */}
        <path d="M7 22H18" stroke="#000000" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M11 28H19" stroke="#000000" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M66 22H77" stroke="#000000" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M65 28H73" stroke="#000000" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <div
        className={`font-display font-bold tracking-[0.06em] text-[#1089ff] uppercase leading-none ${
          compact ? 'mt-0.5 text-lg' : 'mt-1 text-[23px]'
        }`}
      >
        SWIFTBOX
      </div>
    </div>
  );
};
