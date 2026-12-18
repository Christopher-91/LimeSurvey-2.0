import React, { useEffect, useState } from 'react';
import { getCountryEmblem } from '../data/countryEmblems.js';

/**
 * Clean minimal monochrome heraldic shield SVG used as a resilient fallback
 * if an emblem SVG asset ever fails to load.
 */
const FallbackHeraldicShield = ({ title }) => (
  <svg
    viewBox="0 0 80 92"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label={title}
    style={{
      height: '82px',
      width: 'auto',
      filter: 'grayscale(100%) contrast(1.1) opacity(0.38)',
      mixBlendMode: 'multiply',
      userSelect: 'none',
      pointerEvents: 'none',
      display: 'block',
    }}
  >
    <path
      d="M40 4L10 15V42C10 62.5 23 79.8 40 88C57 79.8 70 62.5 70 42V15L40 4Z"
      fill="#94a3b8"
      fillOpacity="0.22"
      stroke="#475569"
      strokeWidth="3"
    />
    <path d="M40 12V80M18 36H62" stroke="#475569" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="40" cy="36" r="9" fill="#64748b" fillOpacity="0.35" stroke="#475569" strokeWidth="2" />
  </svg>
);

/**
 * Official Jurisdiction Coat of Arms Banner
 * Renders a subtle monochrome watermark emblem and official electoral jurisdiction label.
 */
export const JurisdictionEmblemBanner = ({ country, style = {} }) => {
  const [imgError, setImgError] = useState(false);

  const emblem = getCountryEmblem(country);
  const svgPath = emblem?.svgPath || '';

  useEffect(() => {
    setImgError(false);
  }, [svgPath, country]);

  if (!country || !String(country).trim()) {
    return null;
  }

  const officialCountryName = emblem
    ? emblem.officialName
    : String(country).trim().toUpperCase();

  const emblemTitle = emblem
    ? emblem.emblemTitle
    : `Official Coat of Arms of ${country}`;

  return (
    <div
      aria-label={`${officialCountryName} Official Electoral Jurisdiction Banner`}
      style={{
        width: '100%',
        borderRadius: 'var(--ls-radius-lg, 14px)',
        background: 'linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%)',
        border: '1px solid #e2e8f0',
        padding: '24px 20px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: 'var(--ls-shadow-overview, 0 1px 3px rgba(15, 23, 42, 0.04))',
        ...style,
      }}
    >
      {svgPath && !imgError ? (
        <img
          src={svgPath}
          alt={emblemTitle}
          onError={() => setImgError(true)}
          style={{
            height: '82px',
            width: 'auto',
            maxWidth: '180px',
            objectFit: 'contain',
            filter: 'grayscale(100%) contrast(1.1) opacity(0.38)',
            mixBlendMode: 'multiply',
            userSelect: 'none',
            pointerEvents: 'none',
            display: 'block',
          }}
        />
      ) : (
        <FallbackHeraldicShield title={emblemTitle} />
      )}

      <div
        style={{
          fontSize: '11px',
          fontWeight: 500,
          letterSpacing: '0.08em',
          color: '#64748b',
          marginTop: '10px',
          textTransform: 'uppercase',
          textAlign: 'center',
          userSelect: 'none',
        }}
      >
        {officialCountryName} &bull; OFFICIAL ELECTORAL JURISDICTION
      </div>
    </div>
  );
};
