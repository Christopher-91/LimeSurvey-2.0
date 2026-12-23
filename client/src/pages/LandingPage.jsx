import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/apiClient.js';
import { LimeSurveyLogo } from '../components/LimeSurveyLogo.jsx';
import ukraineFlag from '../assets/ukraine-flag.svg';
import './LandingPageHero.css';

export const LandingPage = () => {
  const [surveys, setSurveys] = useState([]);
  const [publishedElections, setPublishedElections] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [privacyFilter, setPrivacyFilter] = useState('all'); // 'all' | 'zkp' | 'standard'

  useEffect(() => {
    const fetchSurveys = async () => {
      try {
        const [surveysRes, electionsRes] = await Promise.all([
          apiClient.get('/surveys/public'),
          apiClient.get('/ballots/public').catch(() => ({ success: false })),
        ]);
        if (surveysRes.success) {
          setSurveys(surveysRes.data.surveys || []);
        }
        if (electionsRes.success) {
          setPublishedElections(electionsRes.data.elections || []);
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
    <div className="ls-container ls-animate-in" style={{ paddingTop: '20px', paddingBottom: '16px' }}>
      {/* Hero Section */}
      <section className="ls-hero-card" aria-labelledby="hero-heading">
        <div className="ls-hero-aura" aria-hidden="true" />

        {/* Concentric Orbital Rings & Dotted Arcs Backdrop */}
        <svg
          className="ls-hero-rings"
          viewBox="0 0 1120 260"
          preserveAspectRatio="xMidYMid slice"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* Solid hairline concentric arcs */}
          <circle cx="560" cy="88" r="145" fill="none" stroke="rgba(15, 23, 42, 0.055)" strokeWidth="1" />
          <circle cx="560" cy="88" r="245" fill="none" stroke="rgba(15, 23, 42, 0.05)" strokeWidth="1" />
          <circle cx="560" cy="88" r="350" fill="none" stroke="rgba(15, 23, 42, 0.045)" strokeWidth="1" />
          <circle cx="560" cy="88" r="465" fill="none" stroke="rgba(15, 23, 42, 0.035)" strokeWidth="1" />

          {/* Dotted concentric rings */}
          <circle cx="560" cy="88" r="195" fill="none" stroke="rgba(15, 23, 42, 0.14)" strokeWidth="1.4" strokeDasharray="1.5 11" strokeLinecap="round" />
          <circle cx="560" cy="88" r="295" fill="none" stroke="rgba(15, 23, 42, 0.12)" strokeWidth="1.4" strokeDasharray="1.5 12" strokeLinecap="round" />
          <circle cx="560" cy="88" r="405" fill="none" stroke="rgba(15, 23, 42, 0.1)" strokeWidth="1.4" strokeDasharray="1.5 13" strokeLinecap="round" />
          <circle cx="560" cy="88" r="520" fill="none" stroke="rgba(15, 23, 42, 0.075)" strokeWidth="1.4" strokeDasharray="1.5 14" strokeLinecap="round" />
        </svg>

        <div className="ls-hero-inner">
          <div className="ls-hero-brand">
            <LimeSurveyLogo size={68} className="ls-hero-logo" />
            <h1 id="hero-heading" className="ls-hero-heading">
              LimeSurvey
            </h1>
          </div>

          <div className="ls-hero-actions">
            <Link to="/login?role=voter" className="ls-hero-btn ls-hero-btn-primary">
              <span>Enter Access Code</span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
            <Link to="/login?role=admin" className="ls-hero-btn ls-hero-btn-secondary">
              Administrator Login
            </Link>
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

                      {survey.scheduleStatus === 'scheduled' ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            fontSize: '12px',
                            fontWeight: 600,
                            color: '#b45309',
                          }}
                          title={`Opens ${survey.startDate ? new Date(survey.startDate).toLocaleString() : ''}`}
                        >
                          <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#f59e0b' }} />
                          Scheduled
                        </span>
                      ) : (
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
                      )}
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

                    <p style={{ color: '#64748b', fontSize: '14px', marginBottom: '14px', lineHeight: 1.55 }}>
                      {survey.description || 'No description provided.'}
                    </p>

                    {(survey.startDate || survey.expires || survey.maxResponses) && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px', fontSize: '11.5px', color: '#475569' }}>
                        {survey.scheduleStatus === 'scheduled' && survey.startDate && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#fffbeb', color: '#92400e', padding: '2px 8px', borderRadius: '9999px', border: '1px solid #fde68a' }}>
                            <i className="ri-time-line" /> Opens {new Date(survey.startDate).toLocaleDateString()}
                          </span>
                        )}
                        {survey.expires && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#f8fafc', padding: '2px 8px', borderRadius: '9999px', border: '1px solid #e2e8f0' }}>
                            <i className="ri-calendar-close-line" /> Closes {new Date(survey.expires).toLocaleDateString()}
                          </span>
                        )}
                        {survey.maxResponses && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#f5f3ff', color: '#5b21b6', padding: '2px 8px', borderRadius: '9999px', border: '1px solid #ddd6fe' }}>
                            <i className="ri-group-line" /> {survey._count?.responses || 0}/{survey.maxResponses} cap
                          </span>
                        )}
                      </div>
                    )}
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
                        <span>
                          {survey._count?.responses || 0}
                          {survey.maxResponses ? ` / ${survey.maxResponses}` : ''} Responses
                        </span>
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

      {/* Public Read-Only Certified Election Results Section */}
      {publishedElections.length > 0 && (
        <section aria-labelledby="certified-elections-heading" style={{ marginTop: '44px' }}>
          <div style={{ marginBottom: '20px' }}>
            <h2
              id="certified-elections-heading"
              style={{ fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.03em', color: '#0f172a' }}
            >
              Certified Election Results
              <span
                style={{
                  marginLeft: '10px',
                  fontSize: '13px',
                  fontWeight: 600,
                  color: '#64748b',
                  fontFamily: 'var(--ls-font-mono)',
                }}
              >
                ({publishedElections.length})
              </span>
            </h2>
            <p style={{ color: '#64748b', fontSize: '14.5px', marginTop: '4px' }}>
              Inspect official tabulated tallies, ZKP audit status, and SHA-256 ballot batch manifests.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '20px' }}>
            {publishedElections.map((el) => (
              <article
                key={el.id}
                className="ls-card ls-card-interactive"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  padding: '24px',
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
                    <span className="ls-badge ls-badge-success" style={{ textTransform: 'none' }}>
                      <i className="ri-verified-badge-fill" /> Certified Tally
                    </span>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {el.votingRule === 'RANKED_CHOICE' && (
                        <span
                          className="ls-badge"
                          style={{
                            backgroundColor: '#faf5ff',
                            color: '#5b21b6',
                            border: '1px solid #ddd6fe',
                            textTransform: 'none',
                            fontSize: '11px',
                          }}
                        >
                          <i className="ri-flow-chart" /> IRV
                        </span>
                      )}
                      {el.zeroKnowledgeEnabled && (
                        <span
                          className="ls-badge"
                          style={{
                            backgroundColor: '#eef2ff',
                            color: '#3730a3',
                            border: '1px solid #c7d2fe',
                            textTransform: 'none',
                            fontSize: '11px',
                          }}
                        >
                          <i className="ri-shield-keyhole-line" /> ZKP Audited
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em', color: '#0f172a', marginBottom: '6px' }}>
                    {el.title}
                  </h3>
                  <p style={{ fontSize: '13.5px', color: '#64748b', marginBottom: '14px' }}>
                    {el.country} &rsaquo; {el.stateRegion} &rsaquo; {el.district}
                  </p>

                  {el.leadingParty && (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        marginBottom: '16px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '13px',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600, color: '#0f172a' }}>
                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: el.leadingParty.colorHex }} />
                        Leader: {el.leadingParty.name}
                      </span>
                      <span style={{ fontWeight: 700, color: '#5b21b6' }}>
                        {el.leadingParty.percentage.toFixed(1)}%
                      </span>
                    </div>
                  )}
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
                    <code className="ls-mono-chip" style={{ fontSize: '11px' }}>{el.electionCode}</code>
                    <span>{el.totalBallotsCast} Ballots &bull; {el.uploadsCount} Batch(es)</span>
                  </div>

                  <Link
                    to={`/ballots/results/${el.electionCode}`}
                    className="ls-btn ls-btn-outline"
                    style={{ width: '100%', borderRadius: '10px', justifyContent: 'center' }}
                  >
                    <span>Inspect Verified Results</span>
                    <i className="ri-arrow-right-line" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Horizontal Divider Separating Public Surveys from Solidarity Banner */}
      <div
        style={{
          width: '100%',
          margin: '40px 0 28px 0',
          borderTop: '1px solid rgba(15, 23, 42, 0.09)',
        }}
      />

      {/* Ukraine Solidarity Banner */}
      <div
        className="ls-card"
        style={{
          width: '100%',
          marginTop: 0,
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
          marginTop: '14px',
          paddingTop: 0,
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
