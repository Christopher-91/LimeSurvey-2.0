import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/apiClient.js';
import { useToast } from '../context/ToastContext.jsx';

export const BallotList = () => {
  const [elections, setElections] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'pending' | 'zkp'
  const [electionToDelete, setElectionToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    const loadElections = async () => {
      try {
        const res = await apiClient.get('/ballots');
        if (res.success) {
          setElections(res.data.elections || []);
        }
      } catch (err) {
        showToast(err.message || 'Failed to load ballot elections.', 'error');
      } finally {
        setIsLoading(false);
      }
    };
    loadElections();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && electionToDelete && !isDeleting) {
        setElectionToDelete(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [electionToDelete, isDeleting]);

  const handleConfirmDelete = async () => {
    if (!electionToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      const res = await apiClient.delete(`/ballots/${electionToDelete.id}`);
      if (res.success) {
        setElections((prev) => prev.filter((item) => item.id !== electionToDelete.id));
        showToast(`Deleted election "${electionToDelete.title}"`, 'success');
        setElectionToDelete(null);
      }
    } catch (err) {
      showToast(err.message || 'Failed to delete ballot election.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const filtered = elections.filter((el) => {
    const q = search.toLowerCase();
    const matchesSearch =
      !q ||
      el.title.toLowerCase().includes(q) ||
      el.electionCode.toLowerCase().includes(q) ||
      el.country.toLowerCase().includes(q) ||
      el.stateRegion.toLowerCase().includes(q) ||
      el.district.toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (filterMode === 'pending') return (el.summary?.pendingAdjudication || 0) > 0;
    if (filterMode === 'zkp') return Boolean(el.zeroKnowledgeEnabled);
    return true;
  });

  const pendingTotal = elections.filter((e) => (e.summary?.pendingAdjudication || 0) > 0).length;

  return (
    <div className="ls-container ls-animate-in">
      <div className="ls-page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
            <Link
              to="/admin/dashboard"
              style={{ fontSize: '13px', textDecoration: 'none', color: '#475569', fontWeight: 500 }}
            >
              &larr; Back to Dashboard
            </Link>
          </div>
          <h1 className="ls-page-title" style={{ margin: 0, letterSpacing: '-0.03em' }}>
            Ballot Elections &amp; Tabulation
          </h1>
          <p className="ls-page-subtitle">
            Manage locked jurisdictional elections, upload scanned or CSV ballot batches, adjudicate exceptions, and audit party tallies.
          </p>
        </div>

        <Link
          to="/admin/ballots/new"
          className="ls-btn ls-btn-primary"
          style={{ borderRadius: '9999px', backgroundColor: '#6d28d9', borderColor: '#6d28d9' }}
        >
          <i className="ri-inbox-archive-line" /> Create Ballot Voting
        </Link>
      </div>

      {/* Filter & Search Bar */}
      <div className="ls-card" style={{ marginBottom: 'var(--ls-space-6)', padding: '16px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`ls-filter-pill ${filterMode === 'all' ? 'active' : ''}`}
              onClick={() => setFilterMode('all')}
            >
              All Elections ({elections.length})
            </button>
            <button
              type="button"
              className={`ls-filter-pill ${filterMode === 'pending' ? 'active' : ''}`}
              onClick={() => setFilterMode('pending')}
            >
              <i className="ri-alert-line" /> Needs Adjudication ({pendingTotal})
            </button>
            <button
              type="button"
              className={`ls-filter-pill ${filterMode === 'zkp' ? 'active' : ''}`}
              onClick={() => setFilterMode('zkp')}
            >
              <i className="ri-shield-keyhole-line" /> ZKP Audit
            </button>
          </div>

          <div style={{ position: 'relative', width: '300px' }}>
            <input
              type="text"
              className="ls-input"
              placeholder="Search election, code, or jurisdiction..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ paddingLeft: '36px', height: '38px', borderRadius: '9999px', fontSize: '14px' }}
            />
            <i
              className="ri-search-line"
              style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
            />
          </div>
        </div>
      </div>

      {/* Elections Table / Empty State */}
      {isLoading ? (
        <div className="ls-card">
          <div className="ls-skeleton" style={{ width: '100%', marginBottom: '12px' }} />
          <div className="ls-skeleton" style={{ width: '100%', marginBottom: '12px' }} />
          <div className="ls-skeleton" style={{ width: '80%' }} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="ls-card ls-empty-state">
          <i className="ri-inbox-archive-line ls-empty-icon" />
          <h3>No Ballot Elections Found</h3>
          <p style={{ marginTop: '8px', marginBottom: '18px' }}>
            {search || filterMode !== 'all'
              ? 'No ballot elections matched your current filters.'
              : 'Launch your first jurisdictional election and ballot tabulation workflow.'}
          </p>
          <Link
            to="/admin/ballots/new"
            className="ls-btn ls-btn-primary"
            style={{ borderRadius: '9999px', backgroundColor: '#6d28d9', borderColor: '#6d28d9' }}
          >
            <i className="ri-inbox-archive-line" /> Create Ballot Voting
          </Link>
        </div>
      ) : (
        <div className="ls-table-container">
          <table className="ls-table">
            <thead>
              <tr>
                <th>Election &amp; Code</th>
                <th>Jurisdiction</th>
                <th>Parties</th>
                <th style={{ textAlign: 'center' }}>Uploads</th>
                <th style={{ textAlign: 'center' }}>Ballots</th>
                <th style={{ textAlign: 'center' }}>Valid Votes</th>
                <th>Adjudication</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((el) => {
                const pending = el.summary?.pendingAdjudication || 0;
                return (
                  <tr key={el.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: '4px' }}>
                        <Link to={`/admin/ballots/${el.id}`} style={{ color: '#0f172a' }}>
                          {el.title}
                        </Link>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span className="ls-mono-chip" style={{ fontSize: '11px' }}>
                          {el.electionCode}
                        </span>
                        {el.votingRule === 'RANKED_CHOICE' && (
                          <span
                            className="ls-badge"
                            style={{
                              backgroundColor: '#faf5ff',
                              color: '#5b21b6',
                              border: '1px solid #ddd6fe',
                              fontSize: '10px',
                              padding: '2px 7px',
                            }}
                          >
                            RANKED-CHOICE
                          </span>
                        )}
                        {el.zeroKnowledgeEnabled && (
                          <span
                            className="ls-badge"
                            style={{
                              backgroundColor: '#eef2ff',
                              color: '#3730a3',
                              border: '1px solid #c7d2fe',
                              fontSize: '10px',
                              padding: '2px 7px',
                            }}
                          >
                            ZKP AUDIT
                          </span>
                        )}
                        {el.resultsPublished && (
                          <span
                            className="ls-badge ls-badge-success"
                            style={{
                              fontSize: '10px',
                              padding: '2px 7px',
                            }}
                          >
                            PUBLISHED
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: '13px', fontWeight: 500, color: '#334155' }}>
                        {el.country} &rsaquo; {el.stateRegion}
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>{el.district}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', maxWidth: '210px' }}>
                        {(el.parties || []).map((p) => (
                          <span
                            key={p.id}
                            style={{
                              fontSize: '11px',
                              fontWeight: 600,
                              padding: '2px 7px',
                              borderRadius: '9999px',
                              backgroundColor: '#f8fafc',
                              border: `1px solid ${p.colorHex || '#cbd5e1'}40`,
                              color: '#0f172a',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <span
                              style={{
                                width: '7px',
                                height: '7px',
                                borderRadius: '50%',
                                backgroundColor: p.colorHex || '#4f46e5',
                              }}
                            />
                            {p.shortCode || p.name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 600 }}>
                      {el.summary?.uploadsCount || 0}
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 600 }}>
                      {el.summary?.ballotsCast || 0}
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 700, color: '#0f172a' }}>
                      {el.summary?.validVotes || 0}
                    </td>
                    <td>
                      {el.status === 'CLOSED' ? (
                        <span
                          className="ls-badge"
                          style={{
                            backgroundColor: '#064e3b',
                            color: '#34d399',
                            border: '1px solid #059669',
                            textTransform: 'none',
                            fontWeight: 600,
                          }}
                        >
                          <i className="ri-lock-2-fill" /> Certified Final
                        </span>
                      ) : pending > 0 ? (
                        <span
                          className="ls-badge"
                          style={{
                            backgroundColor: '#fef3c7',
                            color: '#92400e',
                            border: '1px solid #fcd34d',
                            textTransform: 'none',
                            fontWeight: 600,
                          }}
                        >
                          <i className="ri-alert-line" /> {pending} Needs Review
                        </span>
                      ) : (el.summary?.ballotsCast || 0) > 0 ? (
                        <span className="ls-badge ls-badge-success" style={{ textTransform: 'none' }}>
                          <i className="ri-checkbox-circle-line" /> Official Tally
                        </span>
                      ) : (
                        <span className="ls-badge ls-badge-secondary" style={{ textTransform: 'none' }}>
                          Ready for Upload
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <Link
                          to={`/admin/ballots/${el.id}`}
                          className="ls-btn ls-btn-outline ls-btn-sm"
                          style={{ borderRadius: '9999px' }}
                        >
                          <i className="ri-upload-cloud-2-line" /> Batch / Review
                        </Link>
                        <Link
                          to={`/admin/ballots/${el.id}/results`}
                          className="ls-btn ls-btn-primary ls-btn-sm"
                          style={{ borderRadius: '9999px' }}
                        >
                          <i className="ri-bar-chart-2-line" /> Tallies
                        </Link>
                        {el.resultsPublished && (
                          <Link
                            to={`/ballots/results/${el.electionCode}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ls-btn ls-btn-outline ls-btn-sm"
                            title="Open public certified results page"
                            style={{
                              borderRadius: '9999px',
                              color: '#059669',
                              borderColor: '#a7f3d0',
                              padding: '0 10px',
                            }}
                          >
                            <i className="ri-external-link-line" />
                          </Link>
                        )}
                        <button
                          type="button"
                          className="ls-btn ls-btn-outline ls-btn-sm"
                          onClick={() => setElectionToDelete(el)}
                          aria-label={`Delete election ${el.title}`}
                          title="Delete election"
                          style={{
                            borderRadius: '9999px',
                            color: '#dc2626',
                            borderColor: '#fecaca',
                            padding: '0 10px',
                          }}
                        >
                          <i className="ri-delete-bin-line" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {electionToDelete &&
        createPortal(
          <div
            className="ls-modal-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-election-title"
            style={{
              backgroundColor: 'rgba(15, 23, 42, 0.28)',
              backdropFilter: 'blur(3px)',
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget && !isDeleting) {
                setElectionToDelete(null);
              }
            }}
          >
            <div className="ls-modal" style={{ maxWidth: '480px', width: '94vw' }}>
              <div className="ls-modal-header">
                <h3 id="delete-election-title" className="ls-modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <i className="ri-delete-bin-line" style={{ color: '#dc2626' }} />
                  <span>Delete Ballot Election</span>
                </h3>
                <button
                  type="button"
                  className="ls-modal-close"
                  onClick={() => !isDeleting && setElectionToDelete(null)}
                  aria-label="Close modal"
                >
                  <i className="ri-close-line" />
                </button>
              </div>

              <div className="ls-modal-body">
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: '10px',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    marginBottom: '14px',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '15px', color: '#0f172a', marginBottom: '4px' }}>
                    {electionToDelete.title}
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#475569', marginBottom: '10px' }}>
                    {electionToDelete.country} &rsaquo; {electionToDelete.stateRegion} &rsaquo; {electionToDelete.district}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: '12px', color: '#64748b' }}>
                    <span className="ls-mono-chip" style={{ fontSize: '11px' }}>
                      {electionToDelete.electionCode}
                    </span>
                    <span>&bull;</span>
                    <span>
                      <strong>{electionToDelete.summary?.uploadsCount || 0}</strong> Uploads
                    </span>
                    <span>&bull;</span>
                    <span>
                      <strong>{electionToDelete.summary?.ballotsCast || 0}</strong> Ballots
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fecaca',
                    borderRadius: '10px',
                    padding: '10px 14px',
                    fontSize: '13px',
                    color: '#991b1b',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px',
                  }}
                >
                  <i className="ri-error-warning-line" style={{ fontSize: '16px', marginTop: '1px', flexShrink: 0 }} />
                  <span>
                    This permanently deletes the election, all competing party records, uploaded ballot files, and tabulated votes. This action cannot be undone.
                  </span>
                </div>
              </div>

              <div className="ls-modal-footer">
                <button
                  type="button"
                  className="ls-btn ls-btn-outline ls-btn-sm"
                  onClick={() => setElectionToDelete(null)}
                  disabled={isDeleting}
                  style={{ borderRadius: '9999px' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ls-btn ls-btn-danger ls-btn-sm"
                  onClick={handleConfirmDelete}
                  disabled={isDeleting}
                  style={{ borderRadius: '9999px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  {isDeleting ? (
                    <>
                      <i className="ri-loader-4-line ri-spin" /> Deleting...
                    </>
                  ) : (
                    <>
                      <i className="ri-delete-bin-line" /> Delete Election
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
