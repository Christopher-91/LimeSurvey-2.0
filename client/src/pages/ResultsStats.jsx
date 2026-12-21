import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { apiClient } from '../api/apiClient.js';
import { useToast } from '../context/ToastContext.jsx';
import { formatFileSize, getFileIcon, isImageFile } from '../utils/fileUtils.js';

/**
 * Extracts voter initials for the attendance avatar circle
 */
const getInitials = (name) => {
  if (!name) return 'V';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
};

/**
 * Formats JSONB answer values for human-readable display on feedback cards
 */
const formatAnswerValue = (val, question) => {
  if (val === undefined || val === null || val === '') {
    return <span style={{ color: 'var(--ls-color-g-600)', fontStyle: 'italic' }}>No answer provided</span>;
  }

  // Multi-choice array
  if (Array.isArray(val)) {
    if (val.length === 0) {
      return <span style={{ color: 'var(--ls-color-g-600)', fontStyle: 'italic' }}>None selected</span>;
    }

    // Check if array of uploaded file objects
    if (typeof val[0] === 'object' && val[0] !== null && val[0].name) {
      return (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '4px' }}>
          {val.map((file, fIdx) => (
            <a
              key={fIdx}
              href={file.dataUrl || '#'}
              download={file.name}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 12px',
                borderRadius: '6px',
                backgroundColor: '#f8fafc',
                border: '1px solid #cbd5e1',
                color: '#0f172a',
                textDecoration: 'none',
                fontSize: '12.5px',
                fontWeight: 500,
                boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                transition: 'all 0.15s ease',
              }}
            >
              <i className={getFileIcon(file.type, file.name)} style={{ color: 'var(--ls-color-primary, #4f46e5)', fontSize: '15px' }} />
              <span style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {file.name}
              </span>
              {file.size ? (
                <span style={{ color: 'var(--ls-color-g-600, #64748b)', fontSize: '11px' }}>
                  ({formatFileSize(file.size)})
                </span>
              ) : null}
              <i className="ri-download-2-line" style={{ color: '#94a3b8', fontSize: '13px' }} />
            </a>
          ))}
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {val.map((item, idx) => {
          const opt = question?.options?.find((o) => o.code === item);
          return (
            <span key={idx} className="ls-badge ls-badge-secondary">
              {opt ? opt.text : item}
            </span>
          );
        })}
      </div>
    );
  }

  // Single file object
  if (typeof val === 'object' && val !== null && val.name) {
    return (
      <a
        href={val.dataUrl || '#'}
        download={val.name}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '6px 12px',
          borderRadius: '6px',
          backgroundColor: '#f8fafc',
          border: '1px solid #cbd5e1',
          color: '#0f172a',
          textDecoration: 'none',
          fontSize: '12.5px',
          fontWeight: 500,
          boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
        }}
      >
        <i className={getFileIcon(val.type, val.name)} style={{ color: 'var(--ls-color-primary, #4f46e5)', fontSize: '15px' }} />
        <span style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {val.name}
        </span>
        {val.size ? (
          <span style={{ color: 'var(--ls-color-g-600, #64748b)', fontSize: '11px' }}>
            ({formatFileSize(val.size)})
          </span>
        ) : null}
        <i className="ri-download-2-line" style={{ color: '#94a3b8', fontSize: '13px' }} />
      </a>
    );
  }

  // Single choice lookup
  if (question?.options && question.options.length > 0) {
    const opt = question.options.find((o) => o.code === String(val));
    if (opt) {
      return (
        <span className="ls-badge ls-badge-secondary" style={{ fontSize: '13px', padding: '4px 10px' }}>
          {opt.text}
        </span>
      );
    }
  }

  // Rating display
  if (question?.type === 'rating') {
    return (
      <span className="ls-badge" style={{ backgroundColor: 'var(--ls-color-banana)', color: '#000', fontSize: '13px' }}>
        ★ {val} / 5 Stars
      </span>
    );
  }

  // Long text / comments
  return (
    <div
      style={{
        padding: '12px 16px',
        backgroundColor: 'var(--ls-color-g-100)',
        borderRadius: 'var(--ls-radius-sm)',
        fontSize: '14px',
        borderLeft: '3px solid var(--ls-color-primary)',
        color: 'var(--ls-color-g-900)',
        lineHeight: 1.5,
        whiteSpace: 'pre-wrap',
      }}
    >
      "{val}"
    </div>
  );
};

export const ResultsStats = () => {
  const { id } = useParams();
  const [stats, setStats] = useState(null);
  const [responses, setResponses] = useState([]); // Standard non-ZK responses
  const [ghostComments, setGhostComments] = useState([]); // ZK View 1
  const [attendanceData, setAttendanceData] = useState(null); // ZK View 2
  const [zkView, setZkView] = useState('ghost_comments'); // 'ghost_comments' | 'attendance'
  const [isLoading, setIsLoading] = useState(true);
  const [isViewLoading, setIsViewLoading] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  // Live Auto-Refresh & Live Submission Feed State
  const [liveMode, setLiveMode] = useState(false);
  const [pollIntervalSec, setPollIntervalSec] = useState(5);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [sessionNewCount, setSessionNewCount] = useState(0);
  const [newResponseIds, setNewResponseIds] = useState([]);
  const [zkPulseEvents, setZkPulseEvents] = useState([]);
  const prevTotalRef = useRef(null);
  const knownResponseIdsRef = useRef(new Set());

  const { showToast } = useToast();

  const handleDownloadExecutivePdf = async () => {
    try {
      setIsDownloadingPdf(true);
      const res = await fetch(`/api/v1/surveys/${id}/export?format=pdf`, {
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error('Failed to generate executive report');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeTitle = (stats?.title || 'Survey')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 30);
      a.download = `Executive_Summary_${id}_${safeTitle}_${Date.now()}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      showToast('Executive Summary PDF generated and downloaded successfully!', 'success');
    } catch (err) {
      showToast(err.message || 'Error generating executive summary PDF', 'error');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const fetchResults = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) {
        setIsRefreshing(true);
      }
      try {
        const requests = [
          apiClient.get(`/surveys/${id}/statistics`),
          apiClient.get(`/surveys/${id}/responses?view=ghost_comments`),
        ];
        if (zkView === 'attendance') {
          requests.push(apiClient.get(`/surveys/${id}/responses?view=attendance`));
        }

        const [statsRes, respRes, attRes] = await Promise.all(requests);

        if (statsRes.success) {
          const nextStats = statsRes.data.stats;
          setStats(nextStats);

          if (prevTotalRef.current !== null && nextStats.totalResponses > prevTotalRef.current) {
            const delta = nextStats.totalResponses - prevTotalRef.current;
            setSessionNewCount((prev) => prev + delta);
            if (nextStats.zeroKnowledgeEnabled) {
              setZkPulseEvents((prev) => [
                {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  delta,
                  totalAfter: nextStats.totalResponses,
                  detectedAt: new Date(),
                },
                ...prev,
              ].slice(0, 10));
            }
          }
          prevTotalRef.current = nextStats.totalResponses;
        }

        if (respRes.success) {
          const resData = respRes.data;
          if (resData.zeroKnowledgeEnabled) {
            setGhostComments(resData.comments || resData.responses || []);
          } else {
            const nextList = resData.responses || [];
            if (silent && knownResponseIdsRef.current.size > 0) {
              const arrivedIds = nextList
                .filter((r) => !knownResponseIdsRef.current.has(r.id))
                .map((r) => r.id);
              if (arrivedIds.length > 0) {
                setNewResponseIds((prev) => Array.from(new Set([...arrivedIds, ...prev])).slice(0, 30));
              }
            }
            nextList.forEach((r) => knownResponseIdsRef.current.add(r.id));
            setResponses(nextList);
          }
        }

        if (attRes?.success) {
          setAttendanceData(attRes.data);
        }

        setLastUpdatedAt(new Date());
      } catch (err) {
        if (!silent) {
          showToast(err.message || 'Failed to load survey results', 'error');
        }
      } finally {
        if (silent) {
          setIsRefreshing(false);
        } else {
          setIsLoading(false);
        }
      }
    },
    [id, zkView, showToast]
  );

  useEffect(() => {
    prevTotalRef.current = null;
    knownResponseIdsRef.current = new Set();
    setSessionNewCount(0);
    setNewResponseIds([]);
    setZkPulseEvents([]);
    fetchResults({ silent: false });
  }, [id]);

  // Auto-refresh polling loop when Live Mode is active
  useEffect(() => {
    if (!liveMode) return undefined;

    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchResults({ silent: true });
    };

    const timerId = setInterval(tick, pollIntervalSec * 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchResults({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [liveMode, pollIntervalSec, fetchResults]);

  const handleSwitchZkView = async (nextView) => {
    if (nextView === zkView) return;
    setZkView(nextView);

    if (nextView === 'attendance' && !attendanceData) {
      setIsViewLoading(true);
      try {
        const res = await apiClient.get(`/surveys/${id}/responses?view=attendance`);
        if (res.success) {
          setAttendanceData(res.data);
        }
      } catch (err) {
        showToast(err.message || 'Failed to load voter attendance list', 'error');
      } finally {
        setIsViewLoading(false);
      }
    }
  };

  const handleKeyDownToggle = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      handleSwitchZkView(zkView === 'ghost_comments' ? 'attendance' : 'ghost_comments');
    }
  };

  if (isLoading) {
    return (
      <div className="ls-container">
        <div className="ls-card">
          <div className="ls-skeleton" style={{ width: '50%', marginBottom: '20px' }} />
          <div className="ls-skeleton" style={{ width: '80%', marginBottom: '14px' }} />
          <div className="ls-skeleton" style={{ width: '60%' }} />
        </div>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="ls-container">
        <div className="ls-card ls-empty-state">
          <h3>No statistics available for this survey</h3>
        </div>
      </div>
    );
  }

  const isZk = Boolean(stats.zeroKnowledgeEnabled);

  return (
    <div className="ls-container ls-animate-in">
      <style>{`
        @keyframes lsLivePulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.45); opacity: 0.45; }
        }
        .ls-live-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background-color: #10b981;
          display: inline-block;
          animation: lsLivePulse 1.6s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .ls-live-dot { animation: none; }
        }
      `}</style>
      {/* Header with Export buttons, Live Mode Bar, and ZK Pill Badge */}
      <div className="ls-page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <Link to="/admin/surveys" style={{ fontSize: '13px', color: '#475569', fontWeight: 500 }}>
              ← Back to Surveys
            </Link>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 className="ls-page-title" style={{ margin: 0, letterSpacing: '-0.03em' }}>
              Results: {stats.title}
            </h1>
            {isZk && (
              <span
                className="ls-badge"
                style={{
                  backgroundColor: 'var(--ls-color-primary-subtle)',
                  color: 'var(--ls-color-primary-active)',
                  border: '1px solid rgba(20, 174, 92, 0.3)',
                  fontSize: '11px',
                  letterSpacing: '0.6px',
                  padding: '4px 10px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                }}
              >
                <i className="ri-shield-keyhole-line" style={{ fontSize: '13px' }} />
                ZK PROTOCOL
              </span>
            )}
          </div>
          <p className="ls-page-subtitle">
            {isZk
              ? 'Real-time statistical aggregation protected by secret-ballot decoupling.'
              : 'Real-time response aggregation and statistical analysis.'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Live Mode Auto-Refresh Controls */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              backgroundColor: liveMode ? '#ecfdf5' : '#f8fafc',
              border: `1px solid ${liveMode ? '#a7f3d0' : '#e2e8f0'}`,
              borderRadius: '9999px',
              padding: '4px 10px 4px 12px',
              transition: 'all 0.2s ease',
            }}
          >
            <button
              type="button"
              onClick={() => setLiveMode((prev) => !prev)}
              aria-pressed={liveMode}
              style={{
                background: 'none',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                fontSize: '13px',
                fontWeight: 600,
                color: liveMode ? '#065f46' : '#334155',
              }}
            >
              {liveMode ? (
                <span className="ls-live-dot" aria-hidden="true" />
              ) : (
                <i className="ri-pulse-line" style={{ fontSize: '15px', color: '#64748b' }} />
              )}
              <span>{liveMode ? 'Live Feed: ON' : 'Live Mode'}</span>
            </button>

            {liveMode && (
              <select
                aria-label="Live refresh interval"
                value={pollIntervalSec}
                onChange={(e) => setPollIntervalSec(parseInt(e.target.value, 10))}
                style={{
                  border: '1px solid #a7f3d0',
                  borderRadius: '9999px',
                  backgroundColor: '#ffffff',
                  color: '#065f46',
                  fontSize: '12px',
                  fontWeight: 600,
                  padding: '2px 8px',
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                <option value={3}>3s</option>
                <option value={5}>5s</option>
                <option value={10}>10s</option>
                <option value={30}>30s</option>
              </select>
            )}

            <button
              type="button"
              onClick={() => fetchResults({ silent: true })}
              disabled={isRefreshing}
              title={lastUpdatedAt ? `Last synced ${lastUpdatedAt.toLocaleTimeString()}` : 'Refresh now'}
              aria-label="Refresh survey results now"
              style={{
                background: 'none',
                border: 'none',
                padding: '4px',
                cursor: isRefreshing ? 'wait' : 'pointer',
                color: liveMode ? '#059669' : '#64748b',
                display: 'inline-flex',
                alignItems: 'center',
                fontSize: '15px',
              }}
            >
              <i className={isRefreshing ? 'ri-loader-4-line ri-spin' : 'ri-refresh-line'} />
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadExecutivePdf}
            className="ls-btn"
            style={{
              backgroundColor: '#065f46',
              color: '#ffffff',
              border: '1px solid #3730a3',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontWeight: 600,
              boxShadow: '0 2px 4px rgba(6, 95, 70, 0.2)',
              cursor: isDownloadingPdf ? 'not-allowed' : 'pointer',
              opacity: isDownloadingPdf ? 0.8 : 1,
            }}
            disabled={isDownloadingPdf}
          >
            <i className={isDownloadingPdf ? 'ri-loader-4-line ri-spin' : 'ri-file-pdf-2-line'} style={{ fontSize: '16px' }} />
            {isDownloadingPdf ? 'Compiling Report...' : 'Download Executive Report (PDF)'}
          </button>
          <a
            href={`/api/v1/surveys/${id}/export?format=xlsx`}
            className="ls-btn ls-btn-primary"
            download
          >
            <i className="ri-file-excel-2-line" /> Export to Excel (.xlsx)
          </a>
          <a
            href={`/api/v1/surveys/${id}/export?format=csv`}
            className="ls-btn ls-btn-outline"
            download
          >
            <i className="ri-file-text-line" /> Export CSV
          </a>
        </div>
      </div>

      {/* Metrics Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px', marginBottom: 'var(--ls-space-8)' }}>
        <div className="ls-card">
          <span style={{ fontSize: '13px', color: 'var(--ls-color-g-600)', textTransform: 'uppercase', fontWeight: 600 }}>
            Total Submissions
          </span>
          <div style={{ fontSize: '32px', fontWeight: 700, margin: '6px 0', color: 'var(--ls-color-primary)' }}>
            {stats.totalResponses}
          </div>
          <span style={{ fontSize: '12px', color: 'var(--ls-color-g-600)' }}>Total completed responses</span>
        </div>

        <div className="ls-card">
          <span style={{ fontSize: '13px', color: 'var(--ls-color-g-600)', textTransform: 'uppercase', fontWeight: 600 }}>
            Registered Voters
          </span>
          <div style={{ fontSize: '32px', fontWeight: 700, margin: '6px 0', color: 'var(--ls-color-grape)' }}>
            {stats.totalVoters}
          </div>
          <span style={{ fontSize: '12px', color: 'var(--ls-color-g-600)' }}>Access tokens issued</span>
        </div>

        <div className="ls-card">
          <span style={{ fontSize: '13px', color: 'var(--ls-color-g-600)', textTransform: 'uppercase', fontWeight: 600 }}>
            Completion Rate
          </span>
          <div style={{ fontSize: '32px', fontWeight: 700, margin: '6px 0', color: 'var(--ls-color-g-900)' }}>
            {stats.completionRate}%
          </div>
          <span style={{ fontSize: '12px', color: 'var(--ls-color-success)' }}>
            <i className="ri-check-double-line" /> Participation index
          </span>
        </div>

        {(stats.maxResponses || stats.startDate || stats.expires) && (
          <div className="ls-card">
            <span style={{ fontSize: '13px', color: 'var(--ls-color-g-600)', textTransform: 'uppercase', fontWeight: 600 }}>
              Quota &amp; Schedule
            </span>
            <div style={{ fontSize: '26px', fontWeight: 700, margin: '6px 0', color: '#5b21b6' }}>
              {stats.maxResponses ? `${stats.totalResponses} / ${stats.maxResponses}` : stats.active ? 'Open Window' : 'Closed'}
            </div>
            <span style={{ fontSize: '12px', color: 'var(--ls-color-g-600)' }}>
              {stats.expires
                ? `Deadline: ${new Date(stats.expires).toLocaleDateString()}`
                : stats.startDate
                ? `Opened: ${new Date(stats.startDate).toLocaleDateString()}`
                : stats.active
                ? 'Accepting responses'
                : 'Closed at quota cap'}
            </span>
          </div>
        )}
      </div>

      {/* Live Submission Feed Panel (Auto-refresh stream during active sessions) */}
      {liveMode && (
        <div
          className="ls-card"
          style={{
            marginBottom: 'var(--ls-space-8)',
            border: '1px solid #a7f3d0',
            background: 'linear-gradient(180deg, #f0fdf4 0%, #ffffff 60%)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              marginBottom: '14px',
              paddingBottom: '12px',
              borderBottom: '1px solid #d1fae5',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span className="ls-live-dot" aria-hidden="true" />
              <h2 style={{ fontSize: '17px', fontWeight: 700, margin: 0, color: '#064e3b' }}>
                Live Submission Feed
              </h2>
              <span
                className="ls-badge"
                style={{
                  backgroundColor: '#d1fae5',
                  color: '#065f46',
                  border: '1px solid #6ee7b7',
                  textTransform: 'none',
                }}
              >
                Auto-refreshing every {pollIntervalSec}s
              </span>
              {sessionNewCount > 0 && (
                <span
                  className="ls-badge"
                  style={{
                    backgroundColor: '#5b21b6',
                    color: '#ffffff',
                    textTransform: 'none',
                  }}
                >
                  +{sessionNewCount} new in session
                </span>
              )}
            </div>

            <div style={{ fontSize: '12.5px', color: '#047857', fontWeight: 500 }}>
              {isRefreshing ? (
                <span>
                  <i className="ri-loader-4-line ri-spin" /> Syncing...
                </span>
              ) : lastUpdatedAt ? (
                <span>Last synced at {lastUpdatedAt.toLocaleTimeString()}</span>
              ) : null}
            </div>
          </div>

          {isZk ? (
            <div>
              <div style={{ fontSize: '13px', color: '#065f46', marginBottom: zkPulseEvents.length > 0 ? '12px' : 0 }}>
                <i className="ri-shield-keyhole-line" /> <strong>Zero Knowledge Mode:</strong> Charts and total submission counts refresh live ({stats.totalResponses} total) without correlating voter identities or timestamps to answers.
              </div>
              {zkPulseEvents.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {zkPulseEvents.map((ev) => (
                    <div
                      key={ev.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 12px',
                        backgroundColor: '#ffffff',
                        border: '1px solid #d1fae5',
                        borderRadius: '8px',
                        fontSize: '13px',
                      }}
                    >
                      <span style={{ fontWeight: 600, color: '#065f46', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        <span className="ls-badge" style={{ backgroundColor: '#10b981', color: '#ffffff', fontSize: '10px', padding: '1px 6px' }}>
                          NEW
                        </span>
                        +{ev.delta} verified secret ballot{ev.delta > 1 ? 's' : ''} tallied (Total: {ev.totalAfter})
                      </span>
                      <span style={{ fontSize: '12px', color: '#64748b' }}>
                        Detected {ev.detectedAt.toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : responses.length === 0 ? (
            <div style={{ fontSize: '13.5px', color: '#64748b', padding: '10px 0' }}>
              Waiting for incoming submissions... New responses will appear here automatically.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {responses.slice(0, 6).map((r) => {
                const isNewEntry = newResponseIds.includes(r.id);
                const answeredCount = Object.values(r.answers || {}).filter(
                  (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)
                ).length;
                return (
                  <div
                    key={r.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      backgroundColor: isNewEntry ? '#ecfdf5' : '#ffffff',
                      border: `1px solid ${isNewEntry ? '#6ee7b7' : '#e2e8f0'}`,
                      transition: 'all 0.25s ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      {isNewEntry && (
                        <span className="ls-badge" style={{ backgroundColor: '#10b981', color: '#ffffff', fontSize: '10px', padding: '2px 7px' }}>
                          NEW
                        </span>
                      )}
                      <span style={{ fontWeight: 700, fontSize: '13.5px', color: '#0f172a' }}>
                        Submission #{r.id}
                      </span>
                      {r.voter ? (
                        <code className="ls-mono-chip" style={{ fontSize: '11.5px' }}>{r.voter.token}</code>
                      ) : (
                        <span className="ls-badge ls-badge-secondary" style={{ textTransform: 'none', fontSize: '11px' }}>
                          Anonymous
                        </span>
                      )}
                      <span style={{ fontSize: '12.5px', color: '#64748b' }}>
                        {answeredCount} question{answeredCount === 1 ? '' : 's'} answered
                      </span>
                    </div>

                    <div style={{ fontSize: '12.5px', color: '#475569', fontWeight: 500 }}>
                      {new Date(r.submitDate).toLocaleString()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Question Drop-Off / Funnel Analytics */}
      {stats.funnelAnalytics && stats.funnelAnalytics.steps?.length > 0 && (
        <div className="ls-card" style={{ marginBottom: 'var(--ls-space-8)' }}>
          <div
            className="ls-card-header"
            style={{ flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}
          >
            <div>
              <h2 className="ls-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
                <i className="ri-filter-3-line" style={{ color: '#5b21b6' }} />
                <span>Question Drop-Off &amp; Funnel Analytics</span>
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--ls-color-g-600)', margin: '3px 0 0 0' }}>
                Per-question reach, answer completion, and participant abandonment points.
              </p>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="ls-badge ls-badge-secondary" style={{ textTransform: 'none' }}>
                Starts: {stats.funnelAnalytics.totalStarts}
              </span>
              <span className="ls-badge ls-badge-success" style={{ textTransform: 'none' }}>
                Completed: {stats.funnelAnalytics.completedSubmissions} ({stats.funnelAnalytics.overallFunnelCompletionRate}%)
              </span>
              <span
                className="ls-badge"
                style={{
                  backgroundColor: stats.funnelAnalytics.abandonedSessions > 0 ? '#fef3c7' : '#f1f5f9',
                  color: stats.funnelAnalytics.abandonedSessions > 0 ? '#92400e' : '#475569',
                  border: `1px solid ${stats.funnelAnalytics.abandonedSessions > 0 ? '#fde68a' : '#e2e8f0'}`,
                  textTransform: 'none',
                }}
              >
                Abandoned: {stats.funnelAnalytics.abandonedSessions}
              </span>
              {stats.funnelAnalytics.bottleneckQuestion && (
                <span
                  className="ls-badge"
                  style={{
                    backgroundColor: '#fef2f2',
                    color: '#991b1b',
                    border: '1px solid #fecaca',
                    textTransform: 'none',
                  }}
                >
                  <i className="ri-alert-line" /> Highest Drop-Off: Q{stats.funnelAnalytics.bottleneckQuestion.questionNumber} ({stats.funnelAnalytics.bottleneckQuestion.dropOffRate}%)
                </span>
              )}
            </div>
          </div>

          <div className="ls-table-container" style={{ border: 'none' }}>
            <table className="ls-table">
              <thead>
                <tr>
                  <th style={{ width: '70px' }}>Step</th>
                  <th>Question</th>
                  <th style={{ minWidth: '180px' }}>Funnel Reach</th>
                  <th style={{ textAlign: 'center' }}>Answered</th>
                  <th style={{ textAlign: 'center' }}>Abandoned Here</th>
                  <th style={{ textAlign: 'right' }}>Drop-Off Rate</th>
                </tr>
              </thead>
              <tbody>
                {stats.funnelAnalytics.steps.map((stepItem) => {
                  const isHighDrop = stepItem.dropOffRate >= 15 && stepItem.droppedCount > 0;
                  const isWarnDrop = stepItem.dropOffRate > 0 && stepItem.dropOffRate < 15;
                  return (
                    <tr key={stepItem.questionId}>
                      <td style={{ fontWeight: 700, color: '#5b21b6' }}>
                        Q{stepItem.questionNumber}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: '#0f172a', fontSize: '13.5px' }}>
                          {stepItem.text}
                        </div>
                        <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '2px' }}>
                          {stepItem.mandatory ? 'Mandatory' : 'Optional'}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px', color: '#475569' }}>
                          <span>{stepItem.reachedCount} reached</span>
                          <span style={{ fontWeight: 600 }}>{stepItem.reachRate}%</span>
                        </div>
                        <div style={{ width: '100%', height: '8px', backgroundColor: '#e2e8f0', borderRadius: '9999px', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${stepItem.reachRate}%`,
                              height: '100%',
                              backgroundColor: '#5b21b6',
                              borderRadius: '9999px',
                              transition: 'width 0.35s ease',
                            }}
                          />
                        </div>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 600, fontSize: '13px', color: '#0f172a' }}>
                        {stepItem.answeredCount}{' '}
                        <span style={{ fontWeight: 400, color: '#64748b' }}>({stepItem.completionRate}%)</span>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 600, fontSize: '13px', color: stepItem.droppedCount > 0 ? '#b45309' : '#64748b' }}>
                        {stepItem.droppedCount}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <span
                          className="ls-badge"
                          style={{
                            backgroundColor: isHighDrop ? '#fef2f2' : isWarnDrop ? '#fffbeb' : '#f1f5f9',
                            color: isHighDrop ? '#991b1b' : isWarnDrop ? '#92400e' : '#475569',
                            border: `1px solid ${isHighDrop ? '#fecaca' : isWarnDrop ? '#fde68a' : '#e2e8f0'}`,
                            textTransform: 'none',
                            fontWeight: 700,
                          }}
                        >
                          {stepItem.dropOffRate}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Question Distributions */}
      <h2 style={{ fontSize: 'var(--ls-font-size-xl)', marginBottom: 'var(--ls-space-4)' }}>
        Question Breakdowns ({stats.questions?.length || 0})
      </h2>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', marginBottom: 'var(--ls-space-8)' }}>
        {stats.questions?.map((q, idx) => (
          <div key={q.questionId} className="ls-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
              <div>
                <span style={{ fontSize: '13px', color: 'var(--ls-color-primary)', fontWeight: 600 }}>
                  Question {idx + 1}
                </span>
                <h3 style={{ fontSize: '17px', fontWeight: 600, marginTop: '2px' }}>{q.text}</h3>
              </div>
              <span className="ls-badge ls-badge-secondary">
                {q.totalAnswered} Answers
              </span>
            </div>

            {/* Average rating badge */}
            {q.averageRating && (
              <div style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '14px', fontWeight: 600 }}>Average Score:</span>
                <span className="ls-badge" style={{ backgroundColor: 'var(--ls-color-banana)', color: '#000', fontSize: '14px' }}>
                  ★ {q.averageRating} / 5.0
                </span>
              </div>
            )}

            {/* Render Distribution Bars for standard choices */}
            {q.type !== 'ranking' && q.type !== 'file_upload' && q.options && q.options.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {q.options.map((opt) => (
                  <div key={opt.code}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', marginBottom: '4px' }}>
                      <span style={{ fontWeight: 500 }}>{opt.text}</span>
                      <span style={{ color: 'var(--ls-color-g-600)' }}>
                        {opt.count} ({opt.percentage}%)
                      </span>
                    </div>
                    {/* Visual Progress Bar matching LimeSurvey tokens */}
                    <div style={{ width: '100%', height: '10px', backgroundColor: 'var(--ls-color-g-200)', borderRadius: '9999px', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${opt.percentage}%`,
                          height: '100%',
                          backgroundColor: 'var(--ls-color-primary)',
                          borderRadius: '9999px',
                          transition: 'width 0.4s ease-in-out',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Render Ranking Choice Results */}
            {q.type === 'ranking' && q.options && q.options.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Winner Banner if available */}
                {q.rankingSummary?.winner && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '12px 16px',
                      backgroundColor: '#eef2ff',
                      border: '1px solid #c7d2fe',
                      borderRadius: '8px',
                      color: '#065f46',
                    }}
                  >
                    <div
                      style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '50%',
                        backgroundColor: '#4f46e5',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '20px',
                        flexShrink: 0,
                      }}
                    >
                      <i className="ri-trophy-line" />
                    </div>
                    <div>
                      <span style={{ fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>
                        Overall Winner (Top Preference)
                      </span>
                      <div style={{ fontSize: '16px', fontWeight: 700 }}>
                        {q.rankingSummary.winner}
                      </div>
                    </div>
                  </div>
                )}

                {/* Leaderboard Table */}
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid #e2e8f0', textAlign: 'left', color: '#64748b' }}>
                        <th style={{ padding: '8px 12px', width: '60px' }}>Rank</th>
                        <th style={{ padding: '8px 12px' }}>Option / Choice</th>
                        <th style={{ padding: '8px 12px', textAlign: 'center' }}>Avg Rank</th>
                        <th style={{ padding: '8px 12px', textAlign: 'center' }}>1st Choice Votes</th>
                        <th style={{ padding: '8px 12px', textAlign: 'center' }}>Borda Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {q.options.map((opt, oIdx) => (
                        <tr
                          key={opt.code}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            backgroundColor: oIdx === 0 ? '#f5f7ff' : 'transparent',
                          }}
                        >
                          <td style={{ padding: '10px 12px', fontWeight: 700 }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: '32px',
                                height: '26px',
                                borderRadius: '4px',
                                backgroundColor: oIdx === 0 ? '#4f46e5' : '#f1f5f9',
                                color: oIdx === 0 ? '#ffffff' : '#475569',
                                fontSize: '12px',
                              }}
                            >
                              #{oIdx + 1}
                            </span>
                          </td>
                          <td style={{ padding: '10px 12px', fontWeight: 600, color: '#0f172a' }}>
                            {opt.text}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: '#4338ca' }}>
                            {opt.averageRank}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                            <span style={{ fontWeight: 600 }}>{opt.firstChoiceCount || 0}</span>
                            <span style={{ fontSize: '12px', color: '#64748b', marginLeft: '4px' }}>
                              ({opt.firstChoicePercentage || 0}%)
                            </span>
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 600, color: '#334155' }}>
                            {opt.totalScore || 0} pts
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <span style={{ fontSize: '12px', color: '#64748b', fontStyle: 'italic' }}>
                  * Lower Average Rank indicates stronger overall preference. Borda points assign highest weight to 1st choice.
                </span>
              </div>
            )}

            {/* Render File Upload / Media Attachment Results */}
            {q.type === 'file_upload' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {/* Metrics Badges */}
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                  <div
                    style={{
                      padding: '10px 16px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--ls-color-g-100)',
                      border: '1px solid var(--ls-color-g-300)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                    }}
                  >
                    <i className="ri-folder-upload-line" style={{ color: 'var(--ls-color-primary)', fontSize: '20px' }} />
                    <div>
                      <div style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--ls-color-g-600)', fontWeight: 600 }}>
                        Total Files Uploaded
                      </div>
                      <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--ls-color-g-900)' }}>
                        {q.totalFiles || 0}
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '10px 16px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--ls-color-g-100)',
                      border: '1px solid var(--ls-color-g-300)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                    }}
                  >
                    <i className="ri-file-check-line" style={{ color: '#0284c7', fontSize: '20px' }} />
                    <div>
                      <div style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--ls-color-g-600)', fontWeight: 600 }}>
                        Submissions with Files
                      </div>
                      <div style={{ fontSize: '18px', fontWeight: 700, color: 'var(--ls-color-g-900)' }}>
                        {q.totalAnswered}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Uploaded Attachments Gallery */}
                <div>
                  <h4 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--ls-color-g-800)', marginBottom: '10px' }}>
                    Uploaded Attachments ({q.recentFiles?.length || 0}):
                  </h4>

                  {(!q.recentFiles || q.recentFiles.length === 0) ? (
                    <p style={{ color: 'var(--ls-color-g-600)', fontSize: '14px', fontStyle: 'italic' }}>
                      No files or media attachments uploaded yet.
                    </p>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px' }}>
                      {q.recentFiles.map((file, fIdx) => (
                        <div
                          key={fIdx}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '8px',
                            backgroundColor: '#ffffff',
                            border: '1px solid var(--ls-color-g-300)',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                          }}
                        >
                          {isImageFile(file.type, file.name) && file.dataUrl ? (
                            <img
                              src={file.dataUrl}
                              alt={file.name}
                              style={{
                                width: '40px',
                                height: '40px',
                                borderRadius: '4px',
                                objectFit: 'cover',
                                border: '1px solid #cbd5e1',
                                flexShrink: 0,
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: '40px',
                                height: '40px',
                                borderRadius: '4px',
                                backgroundColor: 'var(--ls-color-g-100)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '20px',
                                color: 'var(--ls-color-g-700)',
                                flexShrink: 0,
                              }}
                            >
                              <i className={getFileIcon(file.type, file.name)} />
                            </div>
                          )}

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: '13px',
                                fontWeight: 600,
                                color: 'var(--ls-color-g-900)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                              title={file.name}
                            >
                              {file.name}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--ls-color-g-600)', marginTop: '2px' }}>
                              {formatFileSize(file.size)}
                            </div>
                          </div>

                          {file.dataUrl && (
                            <a
                              href={file.dataUrl}
                              download={file.name}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                padding: '6px',
                                borderRadius: '4px',
                                backgroundColor: 'var(--ls-color-g-100)',
                                color: 'var(--ls-color-primary)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '16px',
                                textDecoration: 'none',
                              }}
                              title="Download File"
                            >
                              <i className="ri-download-2-line" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Render Free Text Recent Responses */}
            {q.recentResponses && (
              <div>
                {q.recentResponses.length === 0 ? (
                  <p style={{ color: 'var(--ls-color-g-600)', fontSize: '14px', fontStyle: 'italic' }}>
                    No responses recorded yet for this question.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {q.recentResponses.map((text, i) => (
                      <div
                        key={i}
                        style={{
                          padding: '10px 14px',
                          backgroundColor: 'var(--ls-color-g-100)',
                          borderRadius: 'var(--ls-radius-sm)',
                          fontSize: '14px',
                          borderLeft: '3px solid var(--ls-color-g-400)',
                        }}
                      >
                        "{text}"
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* ==========================================================================
          ZERO KNOWLEDGE PROTOCOL TOGGLE & MUTUALLY EXCLUSIVE VIEWS
          ========================================================================== */}
      {isZk ? (
        <div>
          {/* Section Header with Segmented Toggle */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '16px',
              marginBottom: 'var(--ls-space-4)',
            }}
          >
            <div>
              <h2 style={{ fontSize: 'var(--ls-font-size-xl)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>Submissions & Attendance</span>
                <span
                  className="ls-badge"
                  style={{
                    backgroundColor: 'var(--ls-color-primary-subtle)',
                    color: 'var(--ls-color-primary-active)',
                    border: '1px solid rgba(20, 174, 92, 0.3)',
                    fontSize: '11px',
                  }}
                >
                  Secret Ballot
                </span>
              </h2>
              <p style={{ color: 'var(--ls-color-g-600)', fontSize: '13px', marginTop: '4px' }}>
                Zero Knowledge Protocol active: feedback comments and voter profiles are completely decoupled.
              </p>
            </div>

            {/* Two-sided Segmented Toggle Switch */}
            <div
              className="ls-segmented-toggle wide"
              role="tablist"
              aria-label="Zero Knowledge View Selection"
              onKeyDown={handleKeyDownToggle}
              style={{ margin: 0 }}
            >
              <div
                className={`ls-toggle-slider ${zkView === 'attendance' ? 'toggled' : ''}`}
                aria-hidden="true"
              />

              <button
                type="button"
                role="tab"
                id="tab-ghost-comments"
                aria-selected={zkView === 'ghost_comments'}
                aria-controls="panel-ghost-comments"
                tabIndex={zkView === 'ghost_comments' ? 0 : -1}
                className={`ls-toggle-btn ${zkView === 'ghost_comments' ? 'active' : ''}`}
                onClick={() => handleSwitchZkView('ghost_comments')}
              >
                <i className="ri-ghost-line" style={{ fontSize: '16px' }} />
                <span>Ghost Comments</span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-attendance"
                aria-selected={zkView === 'attendance'}
                aria-controls="panel-attendance"
                tabIndex={zkView === 'attendance' ? 0 : -1}
                className={`ls-toggle-btn ${zkView === 'attendance' ? 'active' : ''}`}
                onClick={() => handleSwitchZkView('attendance')}
              >
                <i className="ri-team-line" style={{ fontSize: '16px' }} />
                <span>User Profiles</span>
              </button>
            </div>
          </div>

          {/* Clean Info Banner indicating active state */}
          {zkView === 'ghost_comments' ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '12px 18px',
                backgroundColor: 'var(--ls-color-primary-subtle)',
                border: '1px solid rgba(20, 174, 92, 0.25)',
                borderRadius: 'var(--ls-radius-md)',
                color: 'var(--ls-color-g-900)',
                fontSize: '13.5px',
                marginBottom: 'var(--ls-space-6)',
              }}
            >
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: 'var(--ls-radius-full)',
                  backgroundColor: 'var(--ls-color-primary)',
                  color: 'var(--ls-color-white)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  fontSize: '15px',
                }}
              >
                <i className="ri-ghost-line" />
              </div>
              <div>
                <strong>Zero Knowledge Protocol Active:</strong> Voter identities are hidden. Switch to User Profiles to check attendance.
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '12px 18px',
                backgroundColor: 'var(--ls-color-white)',
                border: '1px solid var(--ls-color-g-400)',
                borderRadius: 'var(--ls-radius-md)',
                color: 'var(--ls-color-g-900)',
                fontSize: '13.5px',
                marginBottom: 'var(--ls-space-6)',
              }}
            >
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: 'var(--ls-radius-full)',
                  backgroundColor: 'var(--ls-color-g-800)',
                  color: 'var(--ls-color-white)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  fontSize: '15px',
                }}
              >
                <i className="ri-eye-off-line" />
              </div>
              <div>
                <strong>Zero Knowledge Protocol Active:</strong> Feedback comments are hidden while viewing voter attendance.
              </div>
            </div>
          )}

          {/* VIEW 1: GHOST COMMENTS */}
          {zkView === 'ghost_comments' && (
            <div id="panel-ghost-comments" role="tabpanel" aria-labelledby="tab-ghost-comments">
              {ghostComments.length === 0 ? (
                <div className="ls-card ls-empty-state">
                  <i className="ri-ghost-line ls-empty-icon" />
                  <h3>No feedback comments recorded yet</h3>
                  <p style={{ marginTop: '6px' }}>Responses will appear here anonymously as participants submit their secret ballots.</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  {ghostComments.map((comment, idx) => (
                    <div
                      key={comment.id || idx}
                      className="ls-card"
                      style={{
                        borderLeft: '4px solid var(--ls-color-primary)',
                        transition: 'box-shadow 0.2s ease',
                      }}
                    >
                      {/* Anonymous Header */}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '16px',
                          paddingBottom: '12px',
                          borderBottom: '1px solid var(--ls-color-g-200)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div
                            style={{
                              width: '38px',
                              height: '38px',
                              borderRadius: 'var(--ls-radius-full)',
                              backgroundColor: '#f1f5f9',
                              border: '1px solid var(--ls-color-g-300)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--ls-color-g-700)',
                              fontSize: '18px',
                            }}
                          >
                            <i className="ri-ghost-line" />
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--ls-color-g-900)' }}>
                              Anonymous Voter
                            </div>
                            <div style={{ fontSize: '12px', color: 'var(--ls-color-g-600)' }}>
                              Identity Decoupled by Secret Ballot Protocol • Order randomized
                            </div>
                          </div>
                        </div>

                        <span
                          className="ls-badge"
                          style={{
                            backgroundColor: 'var(--ls-color-primary-subtle)',
                            color: 'var(--ls-color-primary-active)',
                            border: '1px solid rgba(20, 174, 92, 0.25)',
                            fontSize: '11px',
                          }}
                        >
                          <i className="ri-shield-check-line" /> Secret Ballot
                        </span>
                      </div>

                      {/* Answers Map */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        {Object.entries(comment.answers || {}).map(([key, val]) => {
                          const question = stats.questions?.find(
                            (q) => q.code === key || String(q.questionId) === String(key)
                          );
                          return (
                            <div key={key}>
                              <div style={{ fontSize: '12px', color: 'var(--ls-color-primary)', fontWeight: 600, marginBottom: '2px' }}>
                                {question ? question.text : key}
                              </div>
                              <div>{formatAnswerValue(val, question)}</div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* VIEW 2: USER PROFILES (ATTENDANCE) */}
          {zkView === 'attendance' && (
            <div id="panel-attendance" role="tabpanel" aria-labelledby="tab-attendance">
              {isViewLoading ? (
                <div className="ls-card">
                  <div className="ls-skeleton" style={{ width: '40%', marginBottom: '14px' }} />
                  <div className="ls-skeleton" style={{ width: '100%', marginBottom: '10px' }} />
                  <div className="ls-skeleton" style={{ width: '100%', marginBottom: '10px' }} />
                  <div className="ls-skeleton" style={{ width: '100%' }} />
                </div>
              ) : (
                <div className="ls-card">
                  {/* Roster Header with Participation Summary */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '12px',
                      marginBottom: 'var(--ls-space-4)',
                    }}
                  >
                    <div>
                      <h3 style={{ fontSize: '16px', fontWeight: 600 }}>Voter Participation Roster</h3>
                      <p style={{ fontSize: '13px', color: 'var(--ls-color-g-600)', margin: '2px 0 0 0' }}>
                        Sorted alphabetically by name. Individual submission responses are completely decoupled and hidden.
                      </p>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="ls-badge ls-badge-secondary" style={{ fontSize: '12px', padding: '4px 10px' }}>
                        <i className="ri-user-follow-line" />
                        {attendanceData?.participation
                          ? `${attendanceData.participation.totalSubmissions} / ${attendanceData.participation.assignedVoters} Completed (${attendanceData.participation.completionRate}%)`
                          : `${stats.totalResponses} / ${stats.totalVoters} Completed`}
                      </span>
                    </div>
                  </div>

                  {(!attendanceData?.voters || attendanceData.voters.length === 0) ? (
                    <div className="ls-empty-state">
                      <i className="ri-group-line ls-empty-icon" />
                      <h3>No registered voters assigned</h3>
                      <p style={{ marginTop: '6px' }}>Add participant tokens under Survey Settings &gt; Participants.</p>
                    </div>
                  ) : (
                    <div className="ls-table-container">
                      <table className="ls-table">
                        <thead>
                          <tr>
                            <th>Participant Name</th>
                            <th>Email Address</th>
                            <th>Participation Status</th>
                            <th>Completion Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {attendanceData.voters.map((voter) => (
                            <tr key={voter.id || voter.voterId}>
                              <td>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                  <div
                                    style={{
                                      width: '32px',
                                      height: '32px',
                                      borderRadius: 'var(--ls-radius-full)',
                                      backgroundColor: voter.has_completed ? 'var(--ls-color-primary-subtle)' : 'var(--ls-color-g-200)',
                                      color: voter.has_completed ? 'var(--ls-color-primary-active)' : 'var(--ls-color-g-700)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      fontWeight: 600,
                                      fontSize: '12px',
                                      flexShrink: 0,
                                    }}
                                  >
                                    {getInitials(voter.name)}
                                  </div>
                                  <span style={{ fontWeight: 600, color: 'var(--ls-color-g-900)' }}>
                                    {voter.name}
                                  </span>
                                </div>
                              </td>
                              <td style={{ color: 'var(--ls-color-g-700)' }}>{voter.email || '—'}</td>
                              <td>
                                {voter.has_completed ? (
                                  <span className="ls-badge ls-badge-success">
                                    <i className="ri-checkbox-circle-fill" /> Completed
                                  </span>
                                ) : (
                                  <span className="ls-badge ls-badge-secondary">
                                    <i className="ri-time-line" /> Pending
                                  </span>
                                )}
                              </td>
                              <td style={{ color: 'var(--ls-color-g-600)', fontSize: '13px' }}>
                                {voter.completedAt ? new Date(voter.completedAt).toLocaleString() : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* STANDARD RAW SUBMISSION LOG (Non-ZK Surveys) */
        <div className="ls-card">
          <h2 className="ls-card-title" style={{ marginBottom: 'var(--ls-space-4)' }}>
            Raw Submission Log ({responses.length})
          </h2>

          {responses.length === 0 ? (
            <div className="ls-empty-state">
              <i className="ri-inbox-line ls-empty-icon" />
              <p>No answers have been submitted yet.</p>
            </div>
          ) : (
            <div className="ls-table-container">
              <table className="ls-table">
                <thead>
                  <tr>
                    <th>#ID</th>
                    <th>Submit Date</th>
                    <th>Voter Token</th>
                    <th>Submitted Answers</th>
                    <th>IP Address</th>
                  </tr>
                </thead>
                <tbody>
                  {responses.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{r.id}</td>
                      <td>{new Date(r.submitDate).toLocaleString()}</td>
                      <td>
                        {r.voter ? <code>{r.voter.token}</code> : <span className="ls-badge ls-badge-secondary">Anonymous</span>}
                      </td>
                      <td>
                        <code style={{ fontSize: '12px', wordBreak: 'break-all' }}>
                          {JSON.stringify(r.answers)}
                        </code>
                      </td>
                      <td>{r.ipAddress || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
