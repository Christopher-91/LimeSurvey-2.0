import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/apiClient.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export const AdminDashboard = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [surveys, setSurveys] = useState([]);
  const [ballots, setBallots] = useState([]);
  const [dashboardTab, setDashboardTab] = useState('surveys'); // 'surveys' | 'ballots'
  const [isLoading, setIsLoading] = useState(true);
  const [surveyToDelete, setSurveyToDelete] = useState(null);
  const [permanentDelete, setPermanentDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const fetchAdminData = async () => {
      try {
        const [surveysRes, ballotsRes] = await Promise.all([
          apiClient.get('/surveys'),
          apiClient.get('/ballots').catch(() => ({ success: false })),
        ]);
        if (surveysRes.success) {
          setSurveys(surveysRes.data.surveys || []);
        }
        if (ballotsRes.success) {
          setBallots(ballotsRes.data.elections || []);
        }
      } catch (err) {
        console.error('Error fetching admin dashboard data:', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchAdminData();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && surveyToDelete && !isDeleting) {
        setSurveyToDelete(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [surveyToDelete, isDeleting]);

  const handleConfirmDelete = async () => {
    if (!surveyToDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      const url = permanentDelete
        ? `/surveys/${surveyToDelete.id}?permanent=true`
        : `/surveys/${surveyToDelete.id}`;
      const res = await apiClient.delete(url);
      if (res.success) {
        showToast(res.data?.message || 'Survey successfully deleted.', 'success');
        setSurveys((prev) => prev.filter((item) => item.id !== surveyToDelete.id));
        setSurveyToDelete(null);
        setPermanentDelete(false);
      }
    } catch (err) {
      showToast(err.message || 'Failed to delete survey', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const totalResponses = surveys.reduce((acc, s) => acc + (s._count?.responses || 0), 0);
  const totalQuestions = surveys.reduce((acc, s) => acc + (s._count?.questions || 0), 0);
  const totalVoters = surveys.reduce((acc, s) => acc + (s._count?.voters || 0), 0);
  const activeSurveys = surveys.filter((s) => s.active).length;
  const zkSurveysCount = surveys.filter(
    (s) => s.zeroKnowledgeEnabled || s.zero_knowledge_enabled
  ).length;

  return (
    <div className="ls-container ls-animate-in">
      {/* Welcome & Page Header */}
      <div className="ls-page-header">
        <div>
          <h1 className="ls-page-title" style={{ letterSpacing: '-0.03em' }}>Administration Dashboard</h1>
          <p className="ls-page-subtitle">
            Logged in as <strong>{user?.fullName || user?.username}</strong>
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <Link
            to="/admin/audit-logs"
            className="ls-btn ls-btn-outline"
            title="Administrator Login and Logout Audit Logs"
            style={{ gap: '6px', borderRadius: '9999px' }}
          >
            <i className="ri-history-line" /> Audit Logs
          </Link>
          <Link to="/admin/surveys" className="ls-btn ls-btn-outline" style={{ borderRadius: '9999px' }}>
            <i className="ri-file-list-3-line" /> All Surveys
          </Link>
          <Link to="/admin/surveys/new" className="ls-btn ls-btn-primary" style={{ borderRadius: '9999px' }}>
            <i className="ri-add-line" /> Create New Survey
          </Link>
          <Link
            to="/admin/ballots/new"
            className="ls-btn ls-btn-primary"
            style={{
              borderRadius: '9999px',
              backgroundColor: '#6d28d9',
              borderColor: '#6d28d9',
              color: '#ffffff',
            }}
          >
            <i className="ri-inbox-archive-line" /> Create Ballot Voting
          </Link>
        </div>
      </div>

      {/* KPI Stats Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: '20px',
          marginBottom: 'var(--ls-space-8)',
        }}
      >
        {/* Card 1: Total Surveys */}
        <div
          className="ls-card"
          style={{
            border: '1px solid #e2e8f0',
            borderRadius: 'var(--ls-radius-lg)',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
            padding: '20px 24px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              marginBottom: '12px',
            }}
          >
            <span
              style={{
                fontSize: '12px',
                color: 'var(--ls-color-g-600)',
                textTransform: 'uppercase',
                fontWeight: 600,
                letterSpacing: '0.5px',
              }}
            >
              Total Surveys
            </span>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--ls-radius-sm)',
                backgroundColor: 'var(--ls-color-primary-subtle)',
                color: 'var(--ls-color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '16px',
                flexShrink: 0,
              }}
            >
              <i className="ri-survey-line" />
            </div>
          </div>
          <div
            style={{
              fontSize: '32px',
              fontWeight: 700,
              color: 'var(--ls-color-g-900)',
              lineHeight: 1.1,
              marginBottom: '10px',
            }}
          >
            {isLoading ? '-' : surveys.length}
          </div>
          <span
            style={{
              fontSize: '13px',
              color: 'var(--ls-color-primary)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              fontWeight: 500,
            }}
          >
            <i className="ri-checkbox-circle-fill" /> {activeSurveys} Active {activeSurveys === 1 ? 'Survey' : 'Surveys'}
          </span>
        </div>

        {/* Card 2: Total Submissions */}
        <div
          className="ls-card"
          style={{
            border: '1px solid #e2e8f0',
            borderRadius: 'var(--ls-radius-lg)',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
            padding: '20px 24px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              marginBottom: '12px',
            }}
          >
            <span
              style={{
                fontSize: '12px',
                color: 'var(--ls-color-g-600)',
                textTransform: 'uppercase',
                fontWeight: 600,
                letterSpacing: '0.5px',
              }}
            >
              Total Submissions
            </span>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--ls-radius-sm)',
                backgroundColor: 'var(--ls-color-primary-subtle)',
                color: 'var(--ls-color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '16px',
                flexShrink: 0,
              }}
            >
              <i className="ri-inbox-archive-line" />
            </div>
          </div>
          <div
            style={{
              fontSize: '32px',
              fontWeight: 700,
              color: 'var(--ls-color-g-900)',
              lineHeight: 1.1,
              marginBottom: '10px',
            }}
          >
            {isLoading ? '-' : totalResponses}
          </div>
          <span style={{ fontSize: '13px', color: 'var(--ls-color-g-600)' }}>
            Across all questionnaires
          </span>
        </div>

        {/* Card 3: Configured Questions */}
        <div
          className="ls-card"
          style={{
            border: '1px solid #e2e8f0',
            borderRadius: 'var(--ls-radius-lg)',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
            padding: '20px 24px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              marginBottom: '12px',
            }}
          >
            <span
              style={{
                fontSize: '12px',
                color: 'var(--ls-color-g-600)',
                textTransform: 'uppercase',
                fontWeight: 600,
                letterSpacing: '0.5px',
              }}
            >
              Configured Questions
            </span>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--ls-radius-sm)',
                backgroundColor: 'var(--ls-color-primary-subtle)',
                color: 'var(--ls-color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '16px',
                flexShrink: 0,
              }}
            >
              <i className="ri-questionnaire-line" />
            </div>
          </div>
          <div
            style={{
              fontSize: '32px',
              fontWeight: 700,
              color: 'var(--ls-color-g-900)',
              lineHeight: 1.1,
              marginBottom: '10px',
            }}
          >
            {isLoading ? '-' : totalQuestions}
          </div>
          <span style={{ fontSize: '13px', color: 'var(--ls-color-g-600)' }}>
            Active & draft surveys
          </span>
        </div>

        {/* Card 4: Total Voters / Secret Ballots */}
        <div
          className="ls-card"
          style={{
            border: '1px solid #e2e8f0',
            borderRadius: 'var(--ls-radius-lg)',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.04)',
            padding: '20px 24px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              marginBottom: '12px',
            }}
          >
            <span
              style={{
                fontSize: '12px',
                color: 'var(--ls-color-g-600)',
                textTransform: 'uppercase',
                fontWeight: 600,
                letterSpacing: '0.5px',
              }}
            >
              Total Voters / Secret Ballots
            </span>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--ls-radius-sm)',
                backgroundColor: 'var(--ls-color-primary-subtle)',
                color: 'var(--ls-color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '16px',
                flexShrink: 0,
              }}
            >
              <i className="ri-shield-keyhole-line" />
            </div>
          </div>
          <div
            style={{
              fontSize: '32px',
              fontWeight: 700,
              color: 'var(--ls-color-g-900)',
              lineHeight: 1.1,
              marginBottom: '10px',
            }}
          >
            {isLoading ? '-' : totalVoters}
          </div>
          <Link
            to="/admin/surveys"
            style={{
              fontSize: '13px',
              color: 'var(--ls-color-primary)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              fontWeight: 500,
              textDecoration: 'none',
            }}
          >
            <i className="ri-shield-keyhole-line" />
            {zkSurveysCount} Secret Ballot {zkSurveysCount === 1 ? 'Survey' : 'Surveys'} &rarr;
          </Link>
        </div>
      </div>

      {/* Recent Surveys / Ballot Elections Section */}
      <div className="ls-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          style={{
            padding: '20px 24px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            borderBottom: '1px solid var(--ls-color-g-300)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--ls-color-g-900)', margin: 0 }}>
                {dashboardTab === 'surveys' ? 'Recent Surveys' : 'Ballot Elections'}
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--ls-color-g-600)', marginTop: '2px', margin: 0 }}>
                {dashboardTab === 'surveys'
                  ? 'Latest questionnaires and live submission activity'
                  : 'Jurisdictional elections & ballot tabulation'}
              </p>
            </div>

            <div
              style={{
                display: 'inline-flex',
                backgroundColor: '#f1f5f9',
                padding: '3px',
                borderRadius: '9999px',
                gap: '4px',
              }}
            >
              <button
                type="button"
                onClick={() => setDashboardTab('surveys')}
                className="ls-btn ls-btn-sm"
                style={{
                  border: 'none',
                  borderRadius: '9999px',
                  backgroundColor: dashboardTab === 'surveys' ? '#ffffff' : 'transparent',
                  color: dashboardTab === 'surveys' ? '#0f172a' : '#64748b',
                  boxShadow: dashboardTab === 'surveys' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                  fontWeight: 600,
                }}
              >
                Surveys ({surveys.length})
              </button>
              <button
                type="button"
                onClick={() => setDashboardTab('ballots')}
                className="ls-btn ls-btn-sm"
                style={{
                  border: 'none',
                  borderRadius: '9999px',
                  backgroundColor: dashboardTab === 'ballots' ? '#ffffff' : 'transparent',
                  color: dashboardTab === 'ballots' ? '#6d28d9' : '#64748b',
                  boxShadow: dashboardTab === 'ballots' ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
                  fontWeight: 600,
                }}
              >
                Ballot Elections ({ballots.length})
              </button>
            </div>
          </div>

          <Link
            to={dashboardTab === 'surveys' ? '/admin/surveys' : '/admin/ballots'}
            className="ls-btn ls-btn-outline ls-btn-sm"
            style={{ borderRadius: '9999px' }}
          >
            View All ({dashboardTab === 'surveys' ? surveys.length : ballots.length}) <i className="ri-arrow-right-line" style={{ marginLeft: '4px' }} />
          </Link>
        </div>

        {isLoading ? (
          <div style={{ padding: '24px' }}>
            <div className="ls-skeleton" style={{ width: '100%', marginBottom: '14px' }} />
            <div className="ls-skeleton" style={{ width: '100%', marginBottom: '14px' }} />
            <div className="ls-skeleton" style={{ width: '100%' }} />
          </div>
        ) : dashboardTab === 'ballots' ? (
          ballots.length === 0 ? (
            <div className="ls-empty-state">
              <i className="ri-inbox-archive-line ls-empty-icon" />
              <h3>No ballot elections configured yet</h3>
              <p style={{ margin: '8px 0 16px 0' }}>
                Set up a country/state/district election, lock parties, and tabulate .csv, .png, or .pdf ballots.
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
            <div className="ls-table-container" style={{ border: 'none', borderRadius: 0 }}>
              <table className="ls-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Election Title &amp; Jurisdiction</th>
                    <th style={{ textAlign: 'center' }}>Parties</th>
                    <th style={{ textAlign: 'center' }}>Ballots</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {ballots.slice(0, 6).map((b) => {
                    const pending = b.summary?.pendingAdjudication || 0;
                    return (
                      <tr key={b.id}>
                        <td>
                          <span className="ls-mono-chip" style={{ fontSize: '11px' }}>{b.electionCode}</span>
                        </td>
                        <td>
                          <Link to={`/admin/ballots/${b.id}`} style={{ fontWeight: 600, color: '#0f172a' }}>
                            {b.title}
                          </Link>
                          <div style={{ fontSize: '12px', color: '#64748b' }}>
                            {b.country} &rsaquo; {b.stateRegion} &rsaquo; {b.district}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>{b.parties?.length || 0}</td>
                        <td style={{ textAlign: 'center', fontWeight: 600 }}>{b.summary?.ballotsCast || 0}</td>
                        <td>
                          {pending > 0 ? (
                            <span
                              className="ls-badge"
                              style={{ backgroundColor: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d', textTransform: 'none' }}
                            >
                              {pending} Adjudication Pending
                            </span>
                          ) : (
                            <span className="ls-badge ls-badge-success" style={{ textTransform: 'none' }}>
                              {(b.summary?.ballotsCast || 0) > 0 ? 'Tabulated' : 'Ready for Upload'}
                            </span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '6px' }}>
                            <Link to={`/admin/ballots/${b.id}`} className="ls-btn ls-btn-outline ls-btn-sm">
                              <i className="ri-upload-cloud-2-line" /> Manage
                            </Link>
                            <Link to={`/admin/ballots/${b.id}/results`} className="ls-btn ls-btn-outline ls-btn-sm">
                              <i className="ri-bar-chart-2-line" /> Tallies
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : surveys.length === 0 ? (
          <div className="ls-empty-state">
            <i className="ri-folder-open-line ls-empty-icon" />
            <h3>No surveys have been created yet</h3>
            <p style={{ margin: '8px 0 16px 0' }}>Get started by creating your very first survey questionnaire.</p>
            <Link to="/admin/surveys/new" className="ls-btn ls-btn-primary">
              <i className="ri-add-line" /> Create First Survey
            </Link>
          </div>
        ) : (
          <div className="ls-table-container" style={{ border: 'none', borderRadius: 0 }}>
            <table className="ls-table">
              <thead>
                <tr>
                  <th style={{ width: '60px' }}>ID</th>
                  <th>Survey Title</th>
                  <th style={{ width: '110px' }}>Status</th>
                  <th style={{ width: '90px', textAlign: 'center' }}>Questions</th>
                  <th style={{ width: '100px', textAlign: 'center' }}>Submissions</th>
                  <th style={{ width: '80px', textAlign: 'center' }}>Voters</th>
                  <th style={{ width: '260px', minWidth: '260px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {surveys.slice(0, 6).map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 600, color: 'var(--ls-color-g-600)', whiteSpace: 'nowrap' }}>
                      #{s.id}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <Link
                          to={`/admin/surveys/${s.id}/edit`}
                          style={{ fontWeight: 600, color: 'var(--ls-color-g-900)' }}
                        >
                          {s.title}
                        </Link>
                        {(s.zeroKnowledgeEnabled || s.zero_knowledge_enabled) && (
                          <span
                            className="ls-badge"
                            style={{
                              backgroundColor: 'var(--ls-color-primary-subtle)',
                              color: 'var(--ls-color-primary-active)',
                              border: '1px solid rgba(20, 174, 92, 0.3)',
                              fontSize: '10px',
                              letterSpacing: '0.5px',
                              padding: '2px 7px',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                            }}
                            title="Zero Knowledge Protocol Active: Voter identities and comments are decoupled"
                          >
                            <i className="ri-shield-keyhole-line" style={{ fontSize: '11px' }} />
                            ZK PROTOCOL
                          </span>
                        )}
                      </div>
                      {s.description && (
                        <div
                          style={{
                            fontSize: '13px',
                            color: 'var(--ls-color-g-600)',
                            marginTop: '2px',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            maxWidth: '380px',
                          }}
                        >
                          {s.description}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className={`ls-badge ${s.active ? 'ls-badge-success' : 'ls-badge-secondary'}`}>
                        <i className={s.active ? 'ri-checkbox-circle-fill' : 'ri-pause-circle-line'} />
                        {s.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>{s._count?.questions || 0}</td>
                    <td style={{ textAlign: 'center' }}>{s._count?.responses || 0}</td>
                    <td style={{ textAlign: 'center' }}>{s._count?.voters || 0}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <Link
                          to={`/admin/surveys/${s.id}/statistics`}
                          className="ls-btn ls-btn-outline ls-btn-sm"
                          title="View Statistics & Results"
                        >
                          <i className="ri-bar-chart-2-line" /> Results
                        </Link>
                        <Link
                          to={`/admin/surveys/${s.id}/edit`}
                          className="ls-btn ls-btn-outline ls-btn-sm"
                          title="Edit Survey & Questions"
                        >
                          <i className="ri-settings-3-line" /> Edit
                        </Link>
                        <Link
                          to={`/surveys/${s.id}/take`}
                          target="_blank"
                          rel="noreferrer"
                          className="ls-btn ls-btn-outline ls-btn-sm"
                          title="Preview Survey"
                        >
                          <i className="ri-external-link-line" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setPermanentDelete(false);
                            setSurveyToDelete(s);
                          }}
                          className="ls-btn ls-btn-outline ls-btn-sm"
                          title="Delete Survey"
                          aria-label={`Delete survey ${s.title}`}
                          style={{
                            color: '#dc2626',
                            borderColor: '#fecaca',
                          }}
                        >
                          <i className="ri-delete-bin-line" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Architecture & Documentation Footer */}
      <footer
        style={{
          marginTop: 'var(--ls-space-10)',
          paddingTop: 'var(--ls-space-6)',
          borderTop: '1px solid var(--ls-color-g-300)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          fontSize: '13px',
          color: 'var(--ls-color-g-600)',
        }}
      >
        <span>
          LimeSurvey &bull; Secure Survey &amp; Private Ballot Tabulation Platform
        </span>
        <a
          href="/api/docs"
          target="_blank"
          rel="noreferrer"
          style={{
            color: 'var(--ls-color-link)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          <i className="ri-external-link-line" /> OpenAPI Documentation &rarr;
        </a>
      </footer>

      {surveyToDelete &&
        createPortal(
          <div
            className="ls-modal-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dashboard-delete-survey-title"
            style={{
              backgroundColor: 'rgba(15, 23, 42, 0.28)',
              backdropFilter: 'blur(3px)',
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget && !isDeleting) {
                setSurveyToDelete(null);
              }
            }}
          >
            <div className="ls-modal" style={{ maxWidth: '480px', width: '94vw' }}>
              <div className="ls-modal-header">
                <h3
                  id="dashboard-delete-survey-title"
                  className="ls-modal-title"
                  style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <i className="ri-delete-bin-line" style={{ color: '#dc2626' }} />
                  <span>Delete Survey</span>
                </h3>
                <button
                  type="button"
                  className="ls-modal-close-btn"
                  onClick={() => !isDeleting && setSurveyToDelete(null)}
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
                    {surveyToDelete.title}
                  </div>
                  {surveyToDelete.description && (
                    <div style={{ fontSize: '12.5px', color: '#64748b', marginBottom: '8px' }}>
                      {surveyToDelete.description}
                    </div>
                  )}
                  <div
                    style={{
                      display: 'flex',
                      gap: '12px',
                      marginTop: '10px',
                      paddingTop: '10px',
                      borderTop: '1px solid #e2e8f0',
                      fontSize: '12px',
                      color: '#475569',
                    }}
                  >
                    <span>
                      <strong style={{ color: '#0f172a' }}>{surveyToDelete._count?.questions || 0}</strong> Questions
                    </span>
                    <span>&bull;</span>
                    <span>
                      <strong style={{ color: '#0f172a' }}>{surveyToDelete._count?.responses || 0}</strong> Submissions
                    </span>
                    <span>&bull;</span>
                    <span>
                      <strong style={{ color: '#0f172a' }}>{surveyToDelete._count?.voters || 0}</strong> Voters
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
                    This will unpublish the survey and remove it from active listings and participant view.
                  </span>
                </div>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    marginTop: '14px',
                    fontSize: '13px',
                    color: '#475569',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={permanentDelete}
                    onChange={(e) => setPermanentDelete(e.target.checked)}
                    disabled={isDeleting}
                  />
                  <span>Permanently purge survey and all associated records from database</span>
                </label>
              </div>

              <div className="ls-modal-footer">
                <button
                  type="button"
                  className="ls-btn ls-btn-outline ls-btn-sm"
                  onClick={() => setSurveyToDelete(null)}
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
                      <i className="ri-delete-bin-line" /> Delete Survey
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
