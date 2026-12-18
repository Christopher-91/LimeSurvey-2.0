import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const PRESET_PARTY_COLORS = [
  { name: 'Cobalt Blue', hex: '#2563eb' },
  { name: 'Crimson Red', hex: '#dc2626' },
  { name: 'Emerald Green', hex: '#16a34a' },
  { name: 'Amber Gold', hex: '#d97706' },
  { name: 'Royal Purple', hex: '#6d28d9' },
  { name: 'Cyan', hex: '#0891b2' },
  { name: 'Rose', hex: '#db2777' },
  { name: 'Obsidian', hex: '#0f172a' },
  { name: 'Teal', hex: '#0d9488' },
  { name: 'Slate', hex: '#475569' },
];

/**
 * Modal popup triggered when clicking a party's color swatch in Create Ballot Voting.
 * Lets admins choose a party color or attach/upload a party logo image.
 */
export const PartyBrandingModal = ({
  party,
  partyIndex,
  onSave,
  onClose,
}) => {
  const [colorHex, setColorHex] = useState(party?.colorHex || '#2563eb');
  const [logoUrl, setLogoUrl] = useState(party?.logoUrl || '');
  const [errorMsg, setErrorMsg] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const handleFile = (file) => {
    if (!file) return;
    setErrorMsg('');

    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select an image file (PNG, JPG, WebP, or SVG).');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('Logo image must be smaller than 2 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
      }
    };
    reader.onerror = () => {
      setErrorMsg('Failed to read the selected image file.');
    };
    reader.readAsDataURL(file);
  };

  return createPortal(
    <div
      className="ls-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="party-branding-title"
      style={{
        backgroundColor: 'rgba(15, 23, 42, 0.28)',
        backdropFilter: 'blur(3px)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ls-modal" style={{ maxWidth: '540px', width: '94vw' }}>
        <div className="ls-modal-header">
          <div className="ls-modal-title" id="party-branding-title">
            <span
              style={{
                width: '14px',
                height: '14px',
                borderRadius: '4px',
                backgroundColor: colorHex,
                display: 'inline-block',
                border: '1px solid rgba(15, 23, 42, 0.15)',
              }}
            />
            <span>
              Party Color &amp; Logo — {party?.name?.trim() || `Party ${partyIndex + 1}`}
            </span>
          </div>
          <button
            type="button"
            className="ls-modal-close-btn"
            onClick={onClose}
            aria-label="Close party color and logo dialog"
          >
            <i className="ri-close-line" />
          </button>
        </div>

        <div className="ls-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Live Preview Banner */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 16px',
              borderRadius: '12px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderLeft: `5px solid ${colorHex}`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Party Logo Preview"
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '10px',
                    objectFit: 'contain',
                    backgroundColor: '#ffffff',
                    border: `2px solid ${colorHex}`,
                    padding: '3px',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '10px',
                    backgroundColor: colorHex,
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '14px',
                  }}
                >
                  {party?.shortCode?.trim() || `P${partyIndex + 1}`}
                </div>
              )}
              <div>
                <div style={{ fontWeight: 700, fontSize: '14.5px', color: '#0f172a' }}>
                  {party?.name?.trim() || `Official Party ${partyIndex + 1}`}
                </div>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  {logoUrl ? 'Custom party logo attached' : 'Using party color badge'}
                </div>
              </div>
            </div>

            {logoUrl && (
              <button
                type="button"
                className="ls-btn ls-btn-outline ls-btn-sm"
                onClick={() => setLogoUrl('')}
                style={{ color: '#ef4444', borderColor: '#fecaca', borderRadius: '9999px' }}
              >
                <i className="ri-delete-bin-line" /> Remove Logo
              </button>
            )}
          </div>

          {/* Section 1: Color Picker */}
          <div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a', marginBottom: '10px' }}>
              1. Choose Party Color
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
              {PRESET_PARTY_COLORS.map((preset) => {
                const isSelected = colorHex.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    title={preset.name}
                    aria-label={preset.name}
                    onClick={() => setColorHex(preset.hex)}
                    style={{
                      width: '30px',
                      height: '30px',
                      borderRadius: '8px',
                      backgroundColor: preset.hex,
                      border: isSelected ? '2.5px solid #0f172a' : '1px solid rgba(15, 23, 42, 0.15)',
                      boxShadow: isSelected ? '0 0 0 2px #ffffff inset' : 'none',
                      cursor: 'pointer',
                    }}
                  />
                );
              })}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <label
                htmlFor="custom-party-color-picker"
                style={{ fontSize: '12.5px', color: '#475569', fontWeight: 500 }}
              >
                Custom Color:
              </label>
              <input
                id="custom-party-color-picker"
                type="color"
                value={colorHex}
                onChange={(e) => setColorHex(e.target.value)}
                style={{
                  width: '36px',
                  height: '32px',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '2px',
                  cursor: 'pointer',
                  backgroundColor: '#ffffff',
                }}
              />
              <input
                type="text"
                className="ls-input"
                value={colorHex}
                onChange={(e) => setColorHex(e.target.value)}
                aria-label="Hex color code"
                style={{
                  width: '110px',
                  height: '32px',
                  fontSize: '13px',
                  fontFamily: 'var(--ls-font-mono)',
                  padding: '0 10px',
                }}
              />
            </div>
          </div>

          {/* Section 2: Attach Party Logo Picture */}
          <div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a', marginBottom: '8px' }}>
              2. Attach Party Logo Picture (optional)
            </div>

            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              style={{
                padding: '20px 16px',
                borderRadius: '10px',
                border: `2px dashed ${isDragOver ? '#6d28d9' : '#cbd5e1'}`,
                backgroundColor: isDragOver ? '#f5f3ff' : '#f8fafc',
                textAlign: 'center',
                cursor: 'pointer',
                marginBottom: '10px',
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                style={{ display: 'none' }}
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <i className="ri-image-add-line" style={{ fontSize: '24px', color: '#6d28d9', display: 'block', marginBottom: '6px' }} />
              <div style={{ fontSize: '13.5px', fontWeight: 600, color: '#0f172a' }}>
                Click to upload or drag &amp; drop party logo
              </div>
              <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                PNG, JPG, WebP, or SVG &bull; Max 2 MB
              </div>
            </div>

            <div className="ls-form-group" style={{ marginBottom: 0 }}>
              <label className="ls-label" htmlFor="party-logo-url-input" style={{ fontSize: '12px' }}>
                Or paste an Image URL
              </label>
              <input
                id="party-logo-url-input"
                type="url"
                className="ls-input"
                placeholder="https://example.org/party-logo.png"
                value={logoUrl.startsWith('data:') ? '' : logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                style={{ height: '36px', fontSize: '13px' }}
              />
            </div>

            {errorMsg && (
              <p className="ls-error-text" style={{ marginTop: '8px' }}>
                <i className="ri-alert-line" /> {errorMsg}
              </p>
            )}
          </div>
        </div>

        <div className="ls-modal-footer">
          <button
            type="button"
            className="ls-btn ls-btn-outline ls-btn-sm"
            onClick={onClose}
            style={{ borderRadius: '9999px' }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ls-btn ls-btn-primary ls-btn-sm"
            onClick={() => {
              onSave({ colorHex, logoUrl });
              onClose();
            }}
            style={{
              borderRadius: '9999px',
              backgroundColor: '#6d28d9',
              borderColor: '#6d28d9',
              padding: '0 18px',
            }}
          >
            <i className="ri-check-line" /> Apply Color &amp; Logo
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
