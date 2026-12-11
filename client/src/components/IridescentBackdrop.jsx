import React from 'react';

/**
 * Lightweight, accessible iridescent fluid backdrop inspired by minimalist AI research labs.
 * Uses CSS-animated pastel radial orbs + subtle geometric grid SVG.
 * Respects `prefers-reduced-motion` via global.css.
 */
export const IridescentBackdrop = ({ variant = 'hero' }) => {
  const isCompact = variant === 'compact';

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    >
      {/* Subtle pastel blue orb */}
      <div
        className="ls-iridescent-orb"
        style={{
          width: isCompact ? '320px' : '460px',
          height: isCompact ? '320px' : '460px',
          top: isCompact ? '-140px' : '-160px',
          right: isCompact ? '-80px' : '-60px',
          background:
            'radial-gradient(circle, rgba(147, 197, 253, 0.55) 0%, rgba(196, 181, 253, 0.25) 55%, transparent 75%)',
          animationDelay: '0s',
        }}
      />

      {/* Subtle lavender / iridescent orb */}
      <div
        className="ls-iridescent-orb"
        style={{
          width: isCompact ? '260px' : '380px',
          height: isCompact ? '260px' : '380px',
          bottom: isCompact ? '-120px' : '-150px',
          right: isCompact ? '18%' : '22%',
          background:
            'radial-gradient(circle, rgba(196, 181, 253, 0.45) 0%, rgba(199, 210, 254, 0.28) 60%, transparent 78%)',
          animationDelay: '-7s',
        }}
      />

      {/* Soft ice-cyan accent orb */}
      <div
        className="ls-iridescent-orb"
        style={{
          width: isCompact ? '220px' : '300px',
          height: isCompact ? '220px' : '300px',
          top: '15%',
          left: isCompact ? '-90px' : '-110px',
          background:
            'radial-gradient(circle, rgba(186, 230, 253, 0.4) 0%, rgba(219, 234, 254, 0.22) 60%, transparent 80%)',
          animationDelay: '-14s',
        }}
      />

      {/* Subtle technical dot-grid SVG overlay */}
      <svg
        width="100%"
        height="100%"
        xmlns="http://www.w3.org/2000/svg"
        style={{ position: 'absolute', inset: 0, opacity: 0.35 }}
      >
        <defs>
          <pattern id={`ls-grid-${variant}`} width="32" height="32" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="#94a3b8" fillOpacity="0.35" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#ls-grid-${variant})`} />
      </svg>
    </div>
  );
};
