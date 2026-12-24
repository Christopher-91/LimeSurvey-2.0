import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Side-by-Side Ballot Adjudication Modal
 * Left pane: high-res PNG preview, embedded PDF viewer, or raw CSV/OCR text snippet
 * Right pane: official party selection (single or ranked preferences) + Mark Undervote / Overvote controls
 */
export const AdjudicationModal = ({
  electionId,
  voteItem,
  parties = [],
  votingRule = 'PLURALITY',
  maxSelections = 1,
  onClose,
  onAdjudicate,
  isSubmitting = false,
}) => {
  const isRanked = votingRule === 'RANKED_CHOICE';
  const [selectedPartyId, setSelectedPartyId] = useState(
    voteItem?.auditMetadata?.matchedPartiesCandidate?.[0]?.id || ''
  );
  const [rankedPartyIds, setRankedPartyIds] = useState(() => {
    if (Array.isArray(voteItem?.auditMetadata?.rankedPartyIds)) {
      return voteItem.auditMetadata.rankedPartyIds;
    }
    if (Array.isArray(voteItem?.auditMetadata?.matchedPartiesCandidate)) {
      return voteItem.auditMetadata.matchedPartiesCandidate.map((c) => c.id);
    }
    return [];
  });
  const [notes, setNotes] = useState('');

  const handleToggleRankParty = (partyId) => {
    setRankedPartyIds((prev) => {
      if (prev.includes(partyId)) {
        return prev.filter((id) => id !== partyId);
      }
      if (prev.length >= maxSelections) {
        return prev;
      }
      return [...prev, partyId];
    });
  };

  const handleMoveRank = (idx, dir) => {
    setRankedPartyIds((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose, isSubmitting]);

  if (!voteItem) return null;

  const upload = voteItem.upload || {};
  const fileFormat = (upload.fileFormat || '').toLowerCase();
  const fileUrl = `/api/v1/ballots/${electionId}/uploads/${upload.id}/file`;
  const meta = voteItem.auditMetadata || {};
  const snippet = meta.ocrSnippet || meta.snippet || upload.rawExtractedText || '';

  return createPortal(
    <div
      className="ls-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="adjudicate-modal-title"
      style={{
        backgroundColor: 'rgba(15, 23, 42, 0.28)',
        backdropFilter: 'blur(3px)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <div
        className="ls-modal"
        style={{ maxWidth: '960px', width: '96vw', maxHeight: '92vh' }}
      >
        {/* Header */}
        <div className="ls-modal-header">
          <div className="ls-modal-title" id="adjudicate-modal-title">
            <i className="ri-scales-3-line" style={{ color: '#d97706' }} />
            <span>Adjudicate Ballot #{voteItem.id}</span>
            <span className="ls-mono-chip" style={{ fontSize: '11px' }}>
              {upload.originalFilename} (Row {voteItem.rowIndex})
            </span>
          </div>
          <button
            type="button"
            className="ls-modal-close-btn"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close adjudication dialog"
          >
            <i className="ri-close-line" />
          </button>
        </div>

        {/* Side-by-Side Body */}
        <div
          className="ls-modal-body"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            gap: '20px',
            padding: '20px',
          }}
        >
          {/* Left Pane: Visual Artifact & Extracted Snippet */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Ballot Artifact Preview ({fileFormat.toUpperCase()})
              </span>
              {meta.electionGuard?.verified && (
                <span className="ls-badge ls-badge-success" style={{ textTransform: 'none', fontSize: '11px' }}>
                  <i className="ri-qr-scan-2-line" /> Election Code Verified ({meta.electionGuard.method})
                </span>
              )}
            </div>

            {(meta.wrongElectionMismatch || meta.electionGuard?.mismatch) && (
              <div
                role="alert"
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: '#fef2f2',
                  border: '1.5px solid #ef4444',
                  color: '#991b1b',
                  fontSize: '12.5px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                }}
              >
                <i className="ri-qr-scan-2-line" style={{ marginTop: '2px', flexShrink: 0, fontSize: '16px' }} />
                <div>
                  <div style={{ fontWeight: 700 }}>Wrong-Election Guard Mismatch ({meta.electionGuard?.method || 'HEADER'})</div>
                  <div>
                    Expected <code>{meta.electionGuard?.expectedElectionCode}</code>, but detected{' '}
                    <code>{(meta.electionGuard?.detectedCodes || []).join(', ')}</code> on this ballot.
                  </div>
                </div>
              </div>
            )}

            {meta.reason && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  fontSize: '12.5px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                }}
              >
                <i className="ri-alert-line" style={{ marginTop: '2px', flexShrink: 0 }} />
                <span>{meta.reason}</span>
              </div>
            )}

            {fileFormat === 'png' && (
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  backgroundColor: '#f8fafc',
                  padding: '10px',
                  maxHeight: '340px',
                  overflow: 'auto',
                  textAlign: 'center',
                }}
              >
                <img
                  src={fileUrl}
                  alt={upload.originalFilename}
                  style={{ maxWidth: '100%', borderRadius: '6px' }}
                />
              </div>
            )}

            {fileFormat === 'pdf' && (
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  overflow: 'hidden',
                  height: '340px',
                  backgroundColor: '#f8fafc',
                }}
              >
                <iframe
                  src={fileUrl}
                  title={upload.originalFilename}
                  style={{ width: '100%', height: '100%', border: 'none' }}
                />
              </div>
            )}

            {fileFormat === 'csv' && meta.rawRow && (
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '12px',
                  backgroundColor: '#f8fafc',
                  fontFamily: 'var(--ls-font-mono)',
                  fontSize: '12px',
                  overflowX: 'auto',
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: '6px', color: '#0f172a' }}>
                  Flagged CSV Row Data (Row #{voteItem.rowIndex}):
                </div>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', color: '#334155' }}>
                  {JSON.stringify(meta.rawRow, null, 2)}
                </pre>
              </div>
            )}

            {snippet && (
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  backgroundColor: '#ffffff',
                }}
              >
                <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>
                  Extracted / OCR Text Snippet {voteItem.confidenceScore !== null ? `(${voteItem.confidenceScore}% confidence)` : ''}
                </div>
                <pre
                  style={{
                    margin: 0,
                    fontSize: '11.5px',
                    fontFamily: 'var(--ls-font-mono)',
                    color: '#334155',
                    maxHeight: '110px',
                    overflowY: 'auto',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {snippet}
                </pre>
              </div>
            )}
          </div>

          {/* Right Pane: Official Party Assignment */}
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '16px' }}>
            <div>
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '10px' }}>
                {isRanked
                  ? `Assign Ranked Preferences (Click in order, up to ${maxSelections})`
                  : 'Assign Official Ballot Determination'}
              </div>

              {isRanked ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
                  {parties.map((party) => {
                    const rankIndex = rankedPartyIds.indexOf(party.id);
                    const isRankedSelected = rankIndex !== -1;
                    return (
                      <div
                        key={party.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          padding: '10px 12px',
                          borderRadius: '10px',
                          border: isRankedSelected ? '1.5px solid #6d28d9' : '1px solid #e2e8f0',
                          backgroundColor: isRankedSelected ? '#f5f3ff' : '#ffffff',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleRankParty(party.id)}
                          style={{
                            flex: 1,
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            textAlign: 'left',
                            cursor: 'pointer',
                          }}
                        >
                          <span
                            style={{
                              width: '24px',
                              height: '24px',
                              borderRadius: '9999px',
                              backgroundColor: isRankedSelected ? '#6d28d9' : '#f1f5f9',
                              color: isRankedSelected ? '#ffffff' : '#64748b',
                              fontSize: '12px',
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {isRankedSelected ? rankIndex + 1 : '+'}
                          </span>
                          <span
                            style={{
                              width: '10px',
                              height: '10px',
                              borderRadius: '50%',
                              backgroundColor: party.colorHex || '#4f46e5',
                              flexShrink: 0,
                            }}
                          />
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '14px', color: '#0f172a' }}>
                              {party.name}
                            </div>
                            {party.candidateName && (
                              <div style={{ fontSize: '12px', color: '#64748b' }}>
                                {party.candidateName}
                              </div>
                            )}
                          </div>
                        </button>

                        {isRankedSelected && (
                          <div style={{ display: 'inline-flex', gap: '4px' }}>
                            <button
                              type="button"
                              className="ls-btn ls-btn-outline ls-btn-sm"
                              disabled={rankIndex === 0}
                              onClick={() => handleMoveRank(rankIndex, -1)}
                              aria-label="Move preference higher"
                              style={{ padding: '0 6px', height: '26px' }}
                            >
                              <i className="ri-arrow-up-s-line" />
                            </button>
                            <button
                              type="button"
                              className="ls-btn ls-btn-outline ls-btn-sm"
                              disabled={rankIndex === rankedPartyIds.length - 1}
                              onClick={() => handleMoveRank(rankIndex, 1)}
                              aria-label="Move preference lower"
                              style={{ padding: '0 6px', height: '26px' }}
                            >
                              <i className="ri-arrow-down-s-line" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
                {parties.map((party) => {
                  const isSelected = Number(selectedPartyId) === party.id;
                  return (
                    <label
                      key={party.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        padding: '11px 14px',
                        borderRadius: '10px',
                        border: isSelected ? '1.5px solid #6d28d9' : '1px solid #e2e8f0',
                        backgroundColor: isSelected ? '#f5f3ff' : '#ffffff',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <input
                          type="radio"
                          name="adjudicate-party"
                          checked={isSelected}
                          onChange={() => setSelectedPartyId(party.id)}
                          style={{ accentColor: '#6d28d9', width: '16px', height: '16px' }}
                        />
                        <span
                          style={{
                            width: '10px',
                            height: '10px',
                            borderRadius: '50%',
                            backgroundColor: party.colorHex || '#4f46e5',
                            flexShrink: 0,
                          }}
                        />
                        {party.logoUrl && (
                          <img
                            src={party.logoUrl}
                            alt={party.name}
                            style={{ width: '24px', height: '24px', objectFit: 'contain', borderRadius: '4px', flexShrink: 0 }}
                          />
                        )}
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '14px', color: '#0f172a' }}>
                            {party.name}
                          </div>
                          {party.candidateName && (
                            <div style={{ fontSize: '12px', color: '#64748b' }}>
                              {party.candidateName}
                            </div>
                          )}
                        </div>
                      </div>
                      {party.shortCode && (
                        <span className="ls-mono-chip" style={{ fontSize: '11px' }}>
                          {party.shortCode}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
              )}

              <div className="ls-form-group" style={{ marginBottom: 0 }}>
                <label className="ls-label" htmlFor="adj-notes">
                  Audit Note (optional)
                </label>
                <input
                  id="adj-notes"
                  type="text"
                  className="ls-input"
                  placeholder="e.g. Verified clear voter intent on scan..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '12px', borderTop: '1px solid #e2e8f0' }}>
              {isRanked ? (
                <button
                  type="button"
                  className="ls-btn ls-btn-primary"
                  disabled={rankedPartyIds.length === 0 || isSubmitting}
                  onClick={() =>
                    onAdjudicate(voteItem.id, {
                      action: 'ASSIGN_RANKED_PREFERENCES',
                      rankedPartyIds,
                      notes,
                    })
                  }
                  style={{ width: '100%', backgroundColor: '#6d28d9', borderColor: '#6d28d9', borderRadius: '10px' }}
                >
                  {isSubmitting
                    ? 'Recording Decision...'
                    : `Confirm Ranked Preferences (${rankedPartyIds.length} ranked)`}
                </button>
              ) : (
                <button
                  type="button"
                  className="ls-btn ls-btn-primary"
                  disabled={!selectedPartyId || isSubmitting}
                  onClick={() =>
                    onAdjudicate(voteItem.id, {
                      action: 'ASSIGN_PARTY',
                      partyId: Number(selectedPartyId),
                      notes,
                    })
                  }
                  style={{ width: '100%', backgroundColor: '#6d28d9', borderColor: '#6d28d9', borderRadius: '10px' }}
                >
                  {isSubmitting ? 'Recording Decision...' : 'Confirm & Count for Selected Party'}
                </button>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <button
                  type="button"
                  className="ls-btn ls-btn-outline"
                  disabled={isSubmitting}
                  onClick={() =>
                    onAdjudicate(voteItem.id, { action: 'UNDERVOTE', notes })
                  }
                  style={{ borderRadius: '10px', fontSize: '13px' }}
                >
                  Mark as Undervote (Blank)
                </button>
                <button
                  type="button"
                  className="ls-btn ls-btn-outline"
                  disabled={isSubmitting}
                  onClick={() =>
                    onAdjudicate(voteItem.id, { action: 'OVERVOTE', notes })
                  }
                  style={{
                    borderRadius: '10px',
                    fontSize: '13px',
                    color: '#b91c1c',
                    borderColor: '#fecaca',
                  }}
                >
                  Mark as Overvote (Invalid)
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
