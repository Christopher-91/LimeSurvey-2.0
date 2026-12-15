import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient } from '../api/apiClient.js';
import { useAuth } from '../context/AuthContext.jsx';
import ukraineFlag from '../assets/ukraine-flag.svg';
import './LandingPageHero.css';

export const LandingPage = () => {
  const navigate = useNavigate();
  const { login } = useAuth();
  const [surveys, setSurveys] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [privacyFilter, setPrivacyFilter] = useState('all'); // 'all' | 'zkp' | 'standard'
  const [accessCode, setAccessCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [isSubmittingCode, setIsSubmittingCode] = useState(false);

  const handleAccessSubmit = async (e) => {
    e.preventDefault();
    const trimmed = accessCode.trim();
    if (!trimmed) {
      setCodeError('Please enter your access code.');
      return;
    }
    setCodeError('');
    setIsSubmittingCode(true);
    try {
      const data = await login({
        role: 'voter',
        identifier: trimmed,
      });
      navigate(data.redirectTo || '/voter/dashboard');
    } catch (err) {
      setCodeError(err.message || 'Authentication failed. Please check your access code.');
    } finally {
      setIsSubmittingCode(false);
    }
  };

  useEffect(() => {
    const fetchSurveys = async () => {
      try {
        const res = await apiClient.get('/surveys/public');
        if (res.success) {
          setSurveys(res.data.surveys || []);
        }
      } catch (err) {
        console.error('Error fetching public surveys:', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchSurveys();
  }, []);

  const zkpCount = surveys.filter((s) => s.zeroKnowledgeEnabled || s.zero_knowledge_enabled).length;

  const filteredSurveys = surveys.filter((s) => {
    const matchesSearch =
      s.title.toLowerCase().includes(search.toLowerCase()) ||
      (s.description && s.description.toLowerCase().includes(search.toLowerCase()));
    if (!matchesSearch) return false;

    const isZk = Boolean(s.zeroKnowledgeEnabled || s.zero_knowledge_enabled);
    if (privacyFilter === 'zkp') return isZk;
    if (privacyFilter === 'standard') return !isZk;
    return true;
  });

  return (
    <div className="ls-container ls-animate-in" style={{ paddingTop: '20px', paddingBottom: '48px' }}>
      {/* Hero Section */}
      <section className="ls-hero-card" aria-labelledby="hero-heading">
        <div className="ls-hero-layout">
          {/* Left Column */}
          <div className="ls-hero-content">
            <span className="ls-hero-eyebrow-pill">Surveys and secret ballots</span>

            <h1 id="hero-heading" className="ls-hero-heading">
              Collect honest answers. Keep every voter private.
            </h1>

            <p className="ls-hero-subheading">
              Create surveys, run secret-ballot votes and analyse results on one platform, where answers are never linked to voter identities.
            </p>

            <form className="ls-hero-form" onSubmit={handleAccessSubmit} noValidate>
              <div className="ls-hero-form-row">
                <div className="ls-hero-input-wrap">
                  <label htmlFor="hero-access-code" className="ls-sr-only">
                    Access code
                  </label>
                  <span className="ls-hero-input-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="7.5" cy="15.5" r="5.5" />
                      <path d="m21 2-9.6 9.6" />
                      <path d="m15.5 7.5 3 3L22 7l-3-3" />
                    </svg>
                  </span>
                  <input
                    id="hero-access-code"
                    type="text"
                    className={`ls-hero-input ${codeError ? 'is-error' : ''}`}
                    placeholder="Enter your access code"
                    value={accessCode}
                    onChange={(e) => {
                      setAccessCode(e.target.value);
                      if (codeError) setCodeError('');
                    }}
                    disabled={isSubmittingCode}
                    autoComplete="off"
                    aria-invalid={Boolean(codeError)}
                    aria-describedby={codeError ? 'hero-access-error' : undefined}
                  />
                </div>

                <button
                  type="submit"
                  className="ls-btn ls-btn-primary ls-hero-submit-btn"
                  disabled={isSubmittingCode}
                >
                  {isSubmittingCode ? 'Verifying...' : 'Start survey'}
                </button>
              </div>

              {codeError && (
                <div id="hero-access-error" className="ls-hero-error" role="alert">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <span>{codeError}</span>
                </div>
              )}
            </form>

            <div className="ls-hero-secondary-row">
              <Link
                to="/login?role=admin"
                className="ls-btn ls-btn-outline ls-hero-admin-btn"
              >
                Administrator sign in
              </Link>
            </div>

            <div className="ls-hero-proof-row">
              <div className="ls-hero-proof-item">
                <svg className="ls-hero-proof-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
                <span>Zero-knowledge ballots</span>
              </div>

              <div className="ls-hero-proof-item">
                <svg className="ls-hero-proof-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="8" y1="6" x2="21" y2="6" />
                  <line x1="8" y1="12" x2="21" y2="12" />
                  <line x1="8" y1="18" x2="21" y2="18" />
                  <line x1="3" y1="6" x2="3.01" y2="6" />
                  <line x1="3" y1="12" x2="3.01" y2="12" />
                  <line x1="3" y1="18" x2="3.01" y2="18" />
                </svg>
                <span>22 question types</span>
              </div>

              <div className="ls-hero-proof-item">
                <svg className="ls-hero-proof-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
                <span>15+ languages</span>
              </div>
            </div>
          </div>

          {/* Right Column: Decorative Product Preview Card */}
          <div className="ls-hero-preview-col" aria-hidden="true">
            <div className="ls-hero-preview-backdrop">
              <div className="ls-hero-preview-card">
                <div className="ls-hero-preview-header">
                  <div className="ls-hero-preview-title">Annual Governance &amp; Policy Ballot</div>
                  <span className="ls-hero-preview-badge">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    </svg>
                    <span>ZKP Protected</span>
                  </span>
                </div>

                <p className="ls-hero-preview-question">
                  Should quarterly security and treasury audits be published to all members?
                </p>

                <div className="ls-hero-preview-options">
                  <div className="ls-hero-preview-option is-selected">
                    <span className="ls-hero-preview-radio">
                      <span className="ls-hero-preview-radio-dot" />
                    </span>
                    <span>Yes, publish quarterly summaries</span>
                  </div>
                  <div className="ls-hero-preview-option">
                    <span className="ls-hero-preview-radio" />
                    <span>No, maintain annual reporting</span>
                  </div>
                </div>

                <div className="ls-hero-preview-results">
                  <div className="ls-hero-preview-results-label">
                    <span>Anonymous results</span>
                    <span>148 ballots</span>
                  </div>
                  <div className="ls-hero-preview-bars">
                    <div className="ls-hero-preview-bar-row">
                      <span>Yes</span>
                      <div className="ls-hero-preview-bar-track">
                        <div className="ls-hero-preview-bar-fill" style={{ width: '74%' }} />
                      </div>
                      <span className="ls-hero-preview-bar-pct">74%</span>
                    </div>
                    <div className="ls-hero-preview-bar-row">
                      <span>No</span>
                      <div className="ls-hero-preview-bar-track">
                        <div className="ls-hero-preview-bar-fill is-muted" style={{ width: '26%' }} />
                      </div>
                      <span className="ls-hero-preview-bar-pct">26%</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Survey Search & Filter Toolbar */}
      <section aria-labelledby="available-surveys-heading">
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '20px',
            marginBottom: '24px',
          }}
        >
          <div>
            <h2
              id="available-surveys-heading"
              style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.03em', color: '#0f172a' }}
            >
              Public Surveys
              <span
                style={{
                  marginLeft: '10px',
                  fontSize: '13px',
                  fontWeight: 600,
                  color: '#64748b',
                  fontFamily: 'var(--ls-font-mono)',
                }}
              >
                ({filteredSurveys.length})
              </span>
            </h2>
            <p style={{ color: '#64748b', fontSize: '14.5px', marginTop: '4px' }}>
              Select an active questionnaire below to participate.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            {/* Privacy Filter Pills */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }} role="group" aria-label="Filter surveys by privacy mode">
              <button
                type="button"
                className={`ls-filter-pill ${privacyFilter === 'all' ? 'active' : ''}`}
                onClick={() => setPrivacyFilter('all')}
              >
                All ({surveys.length})
              </button>
              <button
                type="button"
                className={`ls-filter-pill ${privacyFilter === 'zkp' ? 'active' : ''}`}
                onClick={() => setPrivacyFilter('zkp')}
              >
                <i className="ri-shield-keyhole-line" />
                <span>ZKP Protected ({zkpCount})</span>
              </button>
              <button
                type="button"
                className={`ls-filter-pill ${privacyFilter === 'standard' ? 'active' : ''}`}
                onClick={() => setPrivacyFilter('standard')}
              >
                Standard ({surveys.length - zkpCount})
              </button>
            </div>

            {/* Search Input */}
            <div style={{ position: 'relative', width: '260px' }}>
              <input
                type="text"
                className="ls-input"
                placeholder="Search surveys..."
                aria-label="Search public surveys"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{
                  paddingLeft: '36px',
                  paddingRight: search ? '32px' : '14px',
                  height: '38px',
                  borderRadius: '9999px',
                  fontSize: '14px',
                  borderColor: 'rgba(15, 23, 42, 0.12)',
                }}
              />
              <i
                className="ri-search-line"
                style={{
                  position: 'absolute',
                  left: '13px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#64748b',
                  fontSize: '15px',
                }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    cursor: 'pointer',
                    padding: '2px',
                    display: 'flex',
                  }}
                >
                  <i className="ri-close-line" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Loading Skeleton */}
        {isLoading ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '20px' }}>
            {[1, 2, 3].map((n) => (
              <div key={n} className="ls-card" style={{ height: '210px' }}>
                <div className="ls-skeleton" style={{ width: '55%', marginBottom: '14px' }} />
                <div className="ls-skeleton" style={{ width: '90%', marginBottom: '10px' }} />
                <div className="ls-skeleton" style={{ width: '40%' }} />
              </div>
            ))}
          </div>
        ) : filteredSurveys.length === 0 ? (
          <div className="ls-card ls-empty-state">
            <i className="ri-inbox-line ls-empty-icon" />
            <h3 style={{ fontSize: '17px', fontWeight: 600, color: '#0f172a' }}>No Public Surveys Found</h3>
            <p style={{ marginTop: '6px', fontSize: '14px', color: '#64748b' }}>
              {search || privacyFilter !== 'all'
                ? 'No surveys matched your current search or filter.'
                : 'There are currently no active public surveys available.'}
            </p>
            {(search || privacyFilter !== 'all') && (
              <button
                type="button"
                className="ls-btn ls-btn-outline ls-btn-sm"
                style={{ marginTop: '14px', borderRadius: '9999px' }}
                onClick={() => {
                  setSearch('');
                  setPrivacyFilter('all');
                }}
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '20px' }}>
            {filteredSurveys.map((survey) => {
              const isZk = Boolean(survey.zeroKnowledgeEnabled || survey.zero_knowledge_enabled);
              return (
                <article
                  key={survey.id}
                  className="ls-card ls-card-interactive"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    padding: '24px',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px' }}>
                      {isZk ? (
                        <span
                          className="ls-badge"
                          style={{
                            backgroundColor: '#eef2ff',
                            color: '#3730a3',
                            border: '1px solid rgba(79, 70, 229, 0.25)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontWeight: 600,
                            fontSize: '11px',
                            textTransform: 'none',
                            letterSpacing: '0',
                          }}
                          title="Zero-Knowledge Protocol active: responses are decoupled from voter identity and IP"
                        >
                          <i className="ri-shield-keyhole-line" /> ZKP Protected
                        </span>
                      ) : (
                        <span
                          className="ls-badge ls-badge-secondary"
                          style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}
                        >
                          Open Survey
                        </span>
                      )}

                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '12px',
                          fontWeight: 500,
                          color: '#4f46e5',
                        }}
                      >
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#4f46e5' }} />
                        Active
                      </span>
                    </div>

                    <h3
                      style={{
                        fontSize: '18px',
                        fontWeight: 600,
                        letterSpacing: '-0.02em',
                        color: '#0f172a',
                        marginBottom: '8px',
                        lineHeight: 1.3,
                      }}
                    >
                      {survey.title}
                    </h3>

                    <p style={{ color: '#64748b', fontSize: '14px', marginBottom: '20px', lineHeight: 1.55 }}>
                      {survey.description || 'No description provided.'}
                    </p>
                  </div>

                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '12.5px',
                        color: '#64748b',
                        marginBottom: '16px',
                        paddingTop: '14px',
                        borderTop: '1px solid rgba(15, 23, 42, 0.06)',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <i className="ri-questionnaire-line" />
                        <span>{survey._count?.questions || 0} Questions</span>
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <i className="ri-chat-check-line" />
                        <span>{survey._count?.responses || 0} Responses</span>
                      </span>
                    </div>

                    <Link
                      to={`/surveys/${survey.id}/take`}
                      className="ls-btn ls-btn-primary"
                      style={{ width: '100%', borderRadius: '10px' }}
                    >
                      <span>Participate</span>
                      <i className="ri-arrow-right-line" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Ukraine Solidarity Banner */}
      <div
        className="ls-card"
        style={{
          width: '100%',
          marginTop: '48px',
          padding: 0,
          overflow: 'hidden',
          borderRadius: '14px',
        }}
      >
        <div
          style={{
            height: '3px',
            width: '100%',
            background: 'linear-gradient(90deg, #0057B7 0%, #0057B7 50%, #FFD700 50%, #FFD700 100%)',
          }}
        />

        <div
          style={{
            padding: '16px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 480px' }}>
            <img
              src={ukraineFlag}
              alt="Flag of Ukraine"
              style={{
                width: '40px',
                height: '27px',
                borderRadius: '4px',
                objectFit: 'cover',
                border: '1px solid rgba(15, 23, 42, 0.08)',
                flexShrink: 0,
              }}
            />

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h3 style={{ fontSize: '14.5px', fontWeight: 600, color: '#0f172a', margin: 0 }}>
                  LimeSurvey supports Ukraine&apos;s right to defend itself
                </h3>
                <span className="ls-mono-chip" style={{ fontSize: '11px' }}>
                  u24.gov.ua
                </span>
              </div>
              <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
                Join the global effort supporting humanitarian and defense assistance via United24.
              </p>
            </div>
          </div>

          <a
            href="https://u24.gov.ua/"
            target="_blank"
            rel="noopener noreferrer"
            className="ls-btn ls-btn-outline ls-btn-sm"
            style={{ borderRadius: '9999px', height: '36px', padding: '0 16px' }}
          >
            <span>Donate to United24</span>
            <i className="ri-arrow-right-up-line" />
          </a>
        </div>
      </div>

      {/* Minimalist LimeSurvey Footer */}
      <footer
        style={{
          marginTop: '32px',
          paddingTop: '20px',
          borderTop: '1px solid rgba(15, 23, 42, 0.06)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          fontSize: '12.5px',
          color: '#64748b',
        }}
      >
        <span>LimeSurvey — Open-source survey &amp; private voting platform. Licensed under GNU GPL v2+.</span>
        <div style={{ display: 'flex', gap: '16px' }}>
          <Link to="/login?role=voter" style={{ color: '#475569' }}>
            Access Code Portal
          </Link>
          <Link to="/login?role=admin" style={{ color: '#475569' }}>
            Administrator Console
          </Link>
        </div>
      </footer>
    </div>
  );
};
