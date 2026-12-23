import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiClient } from '../api/apiClient.js';
import { InstantRunoffBreakdown } from '../components/InstantRunoffBreakdown.jsx';
import { JurisdictionEmblemBanner } from '../components/JurisdictionEmblemBanner.jsx';
import { useToast } from '../context/ToastContext.jsx';

export const PublicBallotResults = () => {
  const { code } = useParams();
  const { showToast } = useToast();

  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFoundMsg, setNotFoundMsg] = useState('');
  const [manifestSearch, setManifestSearch] = useState('');

  useEffect(() => {
    const fetchPublicResults = async () => {
      setIsLoading(true);
      setNotFoundMsg('');
      try {
        const res = await apiClient.get(`/ballots/public/${encodeURIComponent(code)}`);
        if (res.success && res.data) {
          setData(res.data);
        }
      } catch (err) {
        setNotFoundMsg(
          err.message || 'Published election results not found or not yet certified.'
        );
      } finally {
        setIsLoading(false);
      }
    };
    fetchPublicResults();
  }, [code]);

  const handleCopyHash = async (hash, label = 'SHA-256 digest') => {
    if (!hash) return;
    try {
      await navigator.clipboard.writeText(hash);
      showToast(`${label} copied to clipboard.`, 'success');
    } catch {
      showToast(`${label}: ${hash}`, 'info');
    }
  };

  if (isLoading) {
    return (
      <div className="ls-container ls-animate-in" style={{ paddingBottom: '64px' }}>
        <div className="ls-card">
          <div className="ls-skeleton" style={{ width: '40%', marginBottom: '16px' }} />
          <div className="ls-skeleton" style={{ width: '85%', marginBottom: '12px' }} />
          <div className="ls-skeleton" style={{ width: '65%' }} />
        </div>
      </div>
    );
  }

  if (notFoundMsg || !data?.election) {
    return (
      <div className="ls-container ls-animate-in" style={{ maxWidth: '640px', marginTop: '32px' }}>
        <div className="ls-card ls-empty-state" style={{ padding: '48px 28px' }}>
          <i className="ri-shield-check-line ls-empty-icon" style={{ color: '#64748b' }} />
          <h1 style={{ fontSize: '20px', fontWeight: 700, color: '#0f172a', margin: '8px 0' }}>
            Published Election Results Unavailable
          </h1>
          <p style={{ color: '#64748b', fontSize: '14px', maxWidth: '460px', margin: '0 auto 20px auto', lineHeight: 1.55 }}>
            {notFoundMsg}
          </p>
          <Link
            to="/"
            className="ls-btn ls-btn-primary"
            style={{ borderRadius: '9999px', backgroundColor: '#6d28d9', borderColor: '#6d28d9' }}
          >
            &larr; Return to Public Portal
          </Link>
        </div>
      </div>
    );
  }

  const { election, summary, partyTally = [], zkpAudit = {}, batchManifest = [] } = data;

  const filteredBatches = batchManifest.filter((b) => {
    const q = manifestSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      b.originalFilename.toLowerCase().includes(q) ||
      b.sha256Hash.toLowerCase().includes(q) ||
      b.fileFormat.toLowerCase().includes(q)
    );
  });

  return (
    <div className="ls-container ls-animate-in" style={{ paddingBottom: '64px' }}>
      {/* Read-Only Observer Header */}
      <div className="ls-page-header" style={{ marginBottom: '22px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
            <Link
              to="/"
              style={{ fontSize: '13px', color: '#475569', textDecoration: 'none', fontWeight: 500 }}
            >
              &larr; Public Portal
            </Link>
            <span className="ls-mono-chip" style={{ fontSize: '11.5px', fontWeight: 600 }}>
              {election.electionCode}
            </span>
            <span className="ls-badge ls-badge-success" style={{ textTransform: 'none' }}>
              <i className="ri-verified-badge-fill" /> Certified Official Results
            </span>
            {election.votingRule === 'RANKED_CHOICE' && (
              <span
                className="ls-badge"
                style={{
                  backgroundColor: '#faf5ff',
                  color: '#5b21b6',
                  border: '1px solid #ddd6fe',
                  textTransform: 'none',
                }}
              >
                <i className="ri-flow-chart" /> Instant-Runoff (RCV)
              </span>
            )}
            {zkpAudit.enabled ? (
              <span
                className="ls-badge"
                style={{
                  backgroundColor: '#eef2ff',
                  color: '#3730a3',
                  border: '1px solid #c7d2fe',
                  textTransform: 'none',
                }}
              >
                <i className="ri-shield-keyhole-line" /> ZKP Audited
              </span>
            ) : (
              <span className="ls-badge ls-badge-secondary" style={{ textTransform: 'none' }}>
                <i className="ri-file-shield-line" /> SHA-256 Verified
              </span>
            )}
          </div>

          <h1 className="ls-page-title" style={{ letterSpacing: '-0.03em', margin: '0 0 6px 0' }}>
            {election.title}
          </h1>
          <p className="ls-page-subtitle" style={{ margin: 0 }}>
            {election.country} &rsaquo; {election.stateRegion} &rsaquo; {election.district}
            {election.electionDate ? ` • Election Date: ${new Date(election.electionDate).toISOString().split('T')[0]}` : ''}
          </p>
          {election.certifiedAt && (
            <p style={{ fontSize: '12.5px', color: '#059669', fontWeight: 500, margin: '6px 0 0 0' }}>
              <i className="ri-checkbox-circle-line" /> Certified on {new Date(election.certifiedAt).toLocaleString()}
              {election.certifiedBy ? ` by ${election.certifiedBy}` : ''} &bull; Read-Only Public Record
            </p>
          )}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <a
            href={`/api/v1/ballots/public/${encodeURIComponent(election.electionCode)}/export?format=csv`}
            className="ls-btn ls-btn-outline ls-btn-sm"
            style={{ borderRadius: '9999px' }}
          >
            <i className="ri-file-excel-2-line" /> Download Official CSV
          </a>
          <a
            href={`/api/v1/ballots/public/${encodeURIComponent(election.electionCode)}/export?format=pdf`}
            className="ls-btn ls-btn-primary ls-btn-sm"
            style={{ borderRadius: '9999px', backgroundColor: '#6d28d9', borderColor: '#6d28d9' }}
          >
            <i className="ri-file-pdf-2-line" /> Download Official Tally PDF
          </a>
        </div>
      </div>

      {/* Main Content Stack */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {/* KPI Summary Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '16px' }}>
          <div className="ls-card" style={{ padding: '18px 20px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Ballots Cast
            </span>
            <div style={{ fontSize: '30px', fontWeight: 700, color: '#0f172a', marginTop: '4px' }}>
              {summary.totalBallotsCast}
            </div>
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              Across {batchManifest.length} verified batch(es)
            </span>
          </div>

          <div className="ls-card" style={{ padding: '18px 20px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Valid Counted Votes
            </span>
            <div style={{ fontSize: '30px', fontWeight: 700, color: '#6d28d9', marginTop: '4px' }}>
              {summary.validVotes}
            </div>
            <span style={{ fontSize: '12px', color: '#6d28d9' }}>
              Included in party share %
            </span>
          </div>

          <div className="ls-card" style={{ padding: '18px 20px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Undervotes / Overvotes
            </span>
            <div style={{ fontSize: '30px', fontWeight: 700, color: '#334155', marginTop: '4px' }}>
              {summary.undervotes} <span style={{ fontSize: '18px', color: '#94a3b8' }}>/</span> {summary.overvotes}
            </div>
            <span style={{ fontSize: '12px', color: '#64748b' }}>
              Blank vs. over-limit excluded
            </span>
          </div>

          <div className="ls-card" style={{ padding: '18px 20px' }}>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Audit Status
            </span>
            <div style={{ fontSize: '22px', fontWeight: 700, color: '#059669', marginTop: '8px' }}>
              Official Final
            </div>
            <span style={{ fontSize: '12px', color: '#059669', fontWeight: 600 }}>
              {summary.pendingAdjudication} pending adjudications
            </span>
          </div>
        </div>

        {/* Official Party Tally Breakdown */}
        <div className="ls-card">
          <div className="ls-card-header">
            <div>
              <h2 className="ls-card-title">Certified Party Standings</h2>
              <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
                Final tabulated distribution for {election.country} &rsaquo; {election.stateRegion} &rsaquo; {election.district} (Vote for at most {election.maxSelections})
              </p>
            </div>
            <span className="ls-badge ls-badge-success" style={{ textTransform: 'none' }}>
              <i className="ri-verified-badge-line" /> Official Tally
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {partyTally.map((p, idx) => {
              const isLeader = summary.leadingPartyId === p.partyId;
              return (
                <div
                  key={p.partyId}
                  style={{
                    padding: '14px 18px',
                    borderRadius: '12px',
                    border: isLeader ? '1.5px solid #6d28d9' : '1px solid #e2e8f0',
                    backgroundColor: isLeader ? '#faf5ff' : '#ffffff',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span
                        style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '9999px',
                          backgroundColor: isLeader ? '#6d28d9' : '#f1f5f9',
                          color: isLeader ? '#ffffff' : '#475569',
                          fontSize: '12px',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {idx + 1}
                      </span>
                      <span
                        style={{
                          width: '12px',
                          height: '12px',
                          borderRadius: '50%',
                          backgroundColor: p.colorHex,
                          flexShrink: 0,
                        }}
                      />
                      {p.logoUrl && (
                        <img
                          src={p.logoUrl}
                          alt={p.name}
                          style={{
                            width: '28px',
                            height: '28px',
                            objectFit: 'contain',
                            borderRadius: '6px',
                            border: '1px solid #e2e8f0',
                            backgroundColor: '#ffffff',
                            padding: '2px',
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: '15px', color: '#0f172a' }}>{p.name}</span>
                          {p.shortCode && <span className="ls-mono-chip" style={{ fontSize: '11px' }}>{p.shortCode}</span>}
                          {isLeader && (
                            <span
                              className="ls-badge"
                              style={{ backgroundColor: '#ede9fe', color: '#5b21b6', textTransform: 'none', fontSize: '11px' }}
                            >
                              <i className="ri-trophy-line" />{' '}
                              {election.votingRule === 'RANKED_CHOICE' ? 'IRV Winner' : 'Leading Party'}
                            </span>
                          )}
                          {election.votingRule === 'RANKED_CHOICE' && p.eliminatedInRound && (
                            <span
                              className="ls-badge"
                              style={{ backgroundColor: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', textTransform: 'none', fontSize: '11px' }}
                            >
                              Eliminated Round {p.eliminatedInRound}
                            </span>
                          )}
                        </div>
                        {p.candidateName && (
                          <div style={{ fontSize: '12.5px', color: '#64748b' }}>Candidate: {p.candidateName}</div>
                        )}
                        {election.votingRule === 'RANKED_CHOICE' && (
                          <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>
                            1st-Choice Ballots: <strong>{p.firstChoiceVotes ?? p.votes}</strong> ({(p.firstChoicePercentage ?? p.percentage).toFixed(1)}%)
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <span style={{ fontSize: '20px', fontWeight: 700, color: '#0f172a', marginRight: '8px' }}>
                        {p.votes}
                      </span>
                      <span style={{ fontSize: '14px', fontWeight: 600, color: '#475569', fontFamily: 'var(--ls-font-mono)' }}>
                        ({p.percentage.toFixed(2)}%)
                      </span>
                    </div>
                  </div>

                  <div style={{ width: '100%', height: '10px', borderRadius: '9999px', backgroundColor: '#f1f5f9', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.min(100, p.percentage)}%`,
                        height: '100%',
                        borderRadius: '9999px',
                        backgroundColor: p.colorHex,
                        transition: 'width 0.35s ease',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Instant-Runoff Round-by-Round Breakdown (Ranked-Choice Mode) */}
        {election.votingRule === 'RANKED_CHOICE' && (
          <InstantRunoffBreakdown irv={summary.irv} isOfficial={true} />
        )}

        {/* Cryptographic Audit & ZKP Verification Card */}
        <div className="ls-card">
          <div className="ls-card-header">
            <div>
              <h2 className="ls-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <i className="ri-shield-keyhole-line" style={{ color: '#6d28d9' }} />
                <span>ZKP Audit Status &amp; Integrity Verification</span>
              </h2>
              <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
                Cryptographic verification proof covering all counted ballot batches
              </p>
            </div>
            <span
              className="ls-badge"
              style={{
                backgroundColor: zkpAudit.enabled ? '#eef2ff' : '#f1f5f9',
                color: zkpAudit.enabled ? '#3730a3' : '#334155',
                border: `1px solid ${zkpAudit.enabled ? '#c7d2fe' : '#e2e8f0'}`,
                textTransform: 'none',
              }}
            >
              {zkpAudit.protocol || 'Cryptographic Batch Audit'}
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
            <div style={{ padding: '14px 16px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>
                Zero-Knowledge Privacy Mode
              </div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: zkpAudit.enabled ? '#3730a3' : '#334155' }}>
                {zkpAudit.enabled ? 'Enabled — Secret-Ballot Audit Mode' : 'Standard Batch Audit Mode'}
              </div>
              <p style={{ fontSize: '12.5px', color: '#64748b', margin: '4px 0 0 0', lineHeight: 1.45 }}>
                {zkpAudit.enabled
                  ? 'Tallies are aggregated exclusively from verified cast-vote commitments without linking individual voters.'
                  : 'All ballot files are deduplicated and verified using deterministic SHA-256 content hashes.'}
              </p>
            </div>

            <div style={{ padding: '14px 16px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                  Composite Manifest Root (SHA-256)
                </span>
                {zkpAudit.manifestDigest && (
                  <button
                    type="button"
                    className="ls-btn ls-btn-outline ls-btn-sm"
                    onClick={() => handleCopyHash(zkpAudit.manifestDigest, 'Composite manifest SHA-256')}
                    style={{ borderRadius: '9999px', height: '24px', fontSize: '11px', padding: '0 8px' }}
                  >
                    <i className="ri-file-copy-line" /> Copy
                  </button>
                )}
              </div>
              <code
                style={{
                  display: 'block',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#0f172a',
                  wordBreak: 'break-all',
                  marginTop: '6px',
                  backgroundColor: '#ffffff',
                  padding: '8px 10px',
                  borderRadius: '6px',
                  border: '1px solid #e2e8f0',
                }}
              >
                {zkpAudit.manifestDigest || 'N/A'}
              </code>
            </div>
          </div>
        </div>

        {/* Read-Only SHA-256 Ballot Batch Manifest Table */}
        <div className="ls-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div
            className="ls-card-header"
            style={{ padding: '18px 22px', marginBottom: 0, flexWrap: 'wrap', gap: '12px' }}
          >
            <div>
              <h2 className="ls-card-title">SHA-256 Ballot Batch Manifest ({batchManifest.length})</h2>
              <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
                Immutable cryptographic fingerprint of every tabulated ballot batch
              </p>
            </div>
            {batchManifest.length > 0 && (
              <div style={{ position: 'relative', width: '250px' }}>
                <input
                  type="text"
                  className="ls-input"
                  placeholder="Filter filename or SHA-256..."
                  value={manifestSearch}
                  onChange={(e) => setManifestSearch(e.target.value)}
                  style={{ paddingLeft: '32px', height: '34px', fontSize: '13px', borderRadius: '9999px' }}
                />
                <i
                  className="ri-search-line"
                  style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: '#64748b', fontSize: '14px' }}
                />
              </div>
            )}
          </div>

          {filteredBatches.length === 0 ? (
            <div className="ls-empty-state">
              <i className="ri-file-list-3-line ls-empty-icon" />
              <p>No ballot batches match the current filter.</p>
            </div>
          ) : (
            <div className="ls-table-container" style={{ border: 'none', borderRadius: 0 }}>
              <table className="ls-table">
                <thead>
                  <tr>
                    <th>Batch File &amp; Format</th>
                    <th>SHA-256 Digest</th>
                    <th style={{ textAlign: 'center' }}>Ballots</th>
                    <th style={{ textAlign: 'center' }}>Valid / Under / Over</th>
                    <th>Status</th>
                    <th>Tabulated At</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBatches.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>{u.originalFilename}</div>
                        <span className="ls-mono-chip" style={{ fontSize: '10.5px' }}>
                          {String(u.fileFormat || '').toUpperCase()}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <code className="ls-mono-chip" title={u.sha256Hash} style={{ fontSize: '11px' }}>
                            {u.sha256Hash.slice(0, 18)}...
                          </code>
                          <button
                            type="button"
                            onClick={() => handleCopyHash(u.sha256Hash, 'Batch SHA-256')}
                            title="Copy full SHA-256 digest"
                            aria-label={`Copy SHA-256 digest for ${u.originalFilename}`}
                            style={{
                              background: 'none',
                              border: 'none',
                              cursor: 'pointer',
                              color: '#64748b',
                              padding: '2px 4px',
                            }}
                          >
                            <i className="ri-file-copy-line" />
                          </button>
                        </div>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{u.ballotsExtracted}</td>
                      <td style={{ textAlign: 'center', fontSize: '12.5px', color: '#475569' }}>
                        <strong>{u.validCount}</strong> / {u.undervoteCount} / {u.overvoteCount}
                      </td>
                      <td>
                        <span
                          className="ls-badge ls-badge-success"
                          style={{ textTransform: 'none' }}
                        >
                          {u.aggregateStatus}
                        </span>
                      </td>
                      <td style={{ fontSize: '12.5px', color: '#64748b', whiteSpace: 'nowrap' }}>
                        {new Date(u.uploadedAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Official Jurisdiction Coat of Arms Banner */}
      <JurisdictionEmblemBanner country={election.country} style={{ marginTop: '24px' }} />
    </div>
  );
};
