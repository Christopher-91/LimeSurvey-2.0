import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiClient } from '../api/apiClient.js';
import { AdjudicationModal } from '../components/AdjudicationModal.jsx';
import { InstantRunoffBreakdown } from '../components/InstantRunoffBreakdown.jsx';
import { JurisdictionEmblemBanner } from '../components/JurisdictionEmblemBanner.jsx';
import { JurisdictionSelector } from '../components/JurisdictionSelector.jsx';
import { PartyBrandingModal } from '../components/PartyBrandingModal.jsx';
import { useToast } from '../context/ToastContext.jsx';

const PARTY_COLOR_PALETTE = [
  '#2563eb',
  '#dc2626',
  '#16a34a',
  '#d97706',
  '#6d28d9',
  '#0891b2',
  '#db2777',
  '#0f172a',
];

const DEFAULT_PARTIES = [
  { name: '', shortCode: '', candidateName: '', colorHex: PARTY_COLOR_PALETTE[0], logoUrl: '' },
  { name: '', shortCode: '', candidateName: '', colorHex: PARTY_COLOR_PALETTE[1], logoUrl: '' },
];

export const BallotWorkspace = ({ initialTab = null }) => {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { showToast } = useToast();

  // Workflow Steps: 1 = Setup, 2 = Review & Lock/Templates, 3 = Upload & Adjudicate, 4 = Tallies & Results
  const [step, setStep] = useState(isNew ? 1 : initialTab === 'results' ? 4 : 3);
  const [step3SubTab, setStep3SubTab] = useState('upload'); // 'upload' | 'adjudicate'

  // Jurisdiction Hierarchy
  const [regions, setRegions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Step 1 Setup Form State (for /new)
  const [title, setTitle] = useState('');
  const [electionDate, setElectionDate] = useState('');
  const [country, setCountry] = useState('');
  const [stateRegion, setStateRegion] = useState('');
  const [district, setDistrict] = useState('');
  const [votingRule, setVotingRule] = useState('PLURALITY'); // 'PLURALITY' | 'RANKED_CHOICE'
  const [maxSelections, setMaxSelections] = useState(1);
  const [zeroKnowledgeEnabled, setZeroKnowledgeEnabled] = useState(true);
  const [parties, setParties] = useState(DEFAULT_PARTIES);
  const [isLocking, setIsLocking] = useState(false);

  // Locked Election Details State (for /:id)
  const [details, setDetails] = useState(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [duplicateWarnings, setDuplicateWarnings] = useState([]);
  const [wrongElectionWarnings, setWrongElectionWarnings] = useState([]);
  const [adjudicatingVote, setAdjudicatingVote] = useState(null);
  const [isAdjudicating, setIsAdjudicating] = useState(false);
  const [previewUpload, setPreviewUpload] = useState(null);
  const [editingPartyIdx, setEditingPartyIdx] = useState(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isCertifying, setIsCertifying] = useState(false);
  const [showCertifyModal, setShowCertifyModal] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const init = async () => {
      try {
        const jurRes = await apiClient.get('/ballots/jurisdictions');
        if (jurRes.success) {
          setRegions(jurRes.data.regions || []);
        }

        if (!isNew) {
          const detRes = await apiClient.get(`/ballots/${id}`);
          if (detRes.success) {
            setDetails(detRes.data);
            setStep(
              initialTab === 'results'
                ? 4
                : (detRes.data.summary?.pendingAdjudication || 0) > 0 && initialTab !== 'upload'
                ? 3
                : initialTab === 'results'
                ? 4
                : 3
            );
            if ((detRes.data.summary?.pendingAdjudication || 0) > 0 && initialTab !== 'results') {
              setStep3SubTab('adjudicate');
            }
          }
        }
      } catch (err) {
        showToast(err.message || 'Failed to load ballot election workspace.', 'error');
      } finally {
        setIsLoading(false);
      }
    };
    init();
  }, [id, isNew, initialTab]);

  const refreshDetails = async (targetId = id) => {
    const detRes = await apiClient.get(`/ballots/${targetId}`);
    if (detRes.success) {
      setDetails(detRes.data);
    }
  };

  // Party builder handlers
  const handleAddParty = () => {
    setParties((prev) => [
      ...prev,
      {
        name: '',
        shortCode: '',
        candidateName: '',
        colorHex: PARTY_COLOR_PALETTE[prev.length % PARTY_COLOR_PALETTE.length],
        logoUrl: '',
      },
    ]);
  };

  const handleRemoveParty = (idx) => {
    if (parties.length <= 2) {
      showToast('An election requires at least 2 competing parties.', 'error');
      return;
    }
    setParties((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePartyChange = (idx, field, val) => {
    setParties((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: val } : p)));
  };

  const validateStep1 = () => {
    if (!title.trim()) {
      showToast('Please enter an Election Title.', 'error');
      return false;
    }
    if (!country || !stateRegion || !district) {
      showToast('Please select Country, State/Region, and District.', 'error');
      return false;
    }
    const cleanParties = parties.filter((p) => p.name.trim().length > 0);
    if (cleanParties.length < 2) {
      showToast('Please enter at least 2 official competing parties.', 'error');
      return false;
    }
    return true;
  };

  const handleGoToReview = () => {
    if (validateStep1()) {
      setStep(2);
    }
  };

  const handleLockElection = async () => {
    if (!validateStep1()) return;
    setIsLocking(true);
    try {
      const cleanParties = parties
        .filter((p) => p.name.trim().length > 0)
        .map((p, idx) => ({
          name: p.name.trim(),
          shortCode: p.shortCode.trim().toUpperCase(),
          candidateName: p.candidateName.trim(),
          colorHex: p.colorHex,
          logoUrl: p.logoUrl || null,
          displayOrder: idx + 1,
        }));

      const res = await apiClient.post('/ballots', {
        title: title.trim(),
        electionDate: electionDate || null,
        country,
        stateRegion,
        district,
        votingRule,
        maxSelections:
          votingRule === 'RANKED_CHOICE'
            ? Math.min(cleanParties.length, Math.max(2, Number(maxSelections) || cleanParties.length))
            : Number(maxSelections) || 1,
        zeroKnowledgeEnabled,
        parties: cleanParties,
      });

      if (res.success && res.data?.election) {
        const newId = res.data.election.id;
        showToast(
          `Election locked (${res.data.election.electionCode}). Ready for templates & ballot upload.`,
          'success'
        );
        await refreshDetails(newId);
        navigate(`/admin/ballots/${newId}`, { replace: true });
        setStep(2);
      }
    } catch (err) {
      showToast(err.message || 'Failed to lock election setup.', 'error');
    } finally {
      setIsLocking(false);
    }
  };

  // File Upload Handlers (.csv, .png, .pdf)
  const handleFilesSelected = async (fileList) => {
    if (!details?.election?.id) return;
    const filesArr = Array.from(fileList || []);
    if (filesArr.length === 0) return;

    const validFiles = [];
    for (const f of filesArr) {
      const ext = f.name.split('.').pop()?.toLowerCase();
      if (!['csv', 'png', 'pdf'].includes(ext)) {
        showToast(`Skipped "${f.name}": only .csv, .png, and .pdf files are supported.`, 'error');
      } else {
        validFiles.push(f);
      }
    }
    if (validFiles.length === 0) return;

    setIsUploading(true);
    setDuplicateWarnings([]);
    setWrongElectionWarnings([]);

    try {
      const formData = new FormData();
      validFiles.forEach((f) => formData.append('ballots', f));

      const res = await apiClient.post(`/ballots/${details.election.id}/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      if (res.success && res.data) {
        setDetails(res.data);
        const dupes = res.data.rejectedDuplicates || [];
        if (dupes.length > 0) {
          setDuplicateWarnings(dupes);
        }
        const mismatches = res.data.wrongElectionWarnings || [];
        if (mismatches.length > 0) {
          setWrongElectionWarnings(mismatches);
        }
        const uploadedCount = res.data.processedUploads?.length || 0;
        const flaggedCount = (res.data.newlyFlaggedVotes || []).reduce(
          (acc, x) => acc + x.flaggedCount,
          0
        );
        if (mismatches.length > 0) {
          showToast(
            `Wrong-Election Guard flagged ${mismatches.length} mismatched ballot(s) for adjudication!`,
            'error'
          );
        } else {
          showToast(
            `Processed ${uploadedCount} ballot file(s).${flaggedCount > 0 ? ` ${flaggedCount} item(s) flagged for adjudication.` : ''}`,
            flaggedCount > 0 ? 'info' : 'success'
          );
        }
        if (flaggedCount > 0) {
          setStep3SubTab('adjudicate');
        }
      }
    } catch (err) {
      if (err.code === 'DUPLICATE_BALLOT_FILE' && err.details) {
        setDuplicateWarnings(err.details);
      }
      showToast(err.message || 'Ballot upload failed.', 'error');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAdjudicateSubmit = async (voteId, payload) => {
    setIsAdjudicating(true);
    try {
      const res = await apiClient.patch(
        `/ballots/${details.election.id}/votes/${voteId}/adjudicate`,
        payload
      );
      if (res.success && res.data) {
        setDetails(res.data);
        setAdjudicatingVote(null);
        showToast('Ballot adjudication recorded & tally recalculated.', 'success');
      }
    } catch (err) {
      showToast(err.message || 'Failed to record adjudication.', 'error');
    } finally {
      setIsAdjudicating(false);
    }
  };

  const handleDeleteUpload = async (upload) => {
    if (!window.confirm(`Remove "${upload.originalFilename}" and its extracted votes from the tally?`)) {
      return;
    }
    try {
      const res = await apiClient.delete(
        `/ballots/${details.election.id}/uploads/${upload.id}`
      );
      if (res.success && res.data) {
        setDetails(res.data);
        showToast(`Removed "${upload.originalFilename}" and updated tally.`, 'success');
      }
    } catch (err) {
      showToast(err.message || 'Failed to remove upload.', 'error');
    }
  };

  const handleTogglePublish = async (nextPublish) => {
    if (!details?.election?.id || isPublishing) return;
    setIsPublishing(true);
    try {
      const res = await apiClient.patch(`/ballots/${details.election.id}/publish`, {
        publish: nextPublish,
      });
      if (res.success && res.data) {
        setDetails(res.data);
        showToast(
          nextPublish
            ? 'Certified election results published to public read-only link!'
            : 'Election results unpublished. You may now modify or upload batches.',
          'success'
        );
      }
    } catch (err) {
      showToast(err.message || 'Failed to update public results status.', 'error');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleCopyPublicLink = async () => {
    if (!election?.electionCode) return;
    const url = `${window.location.origin}/ballots/results/${election.electionCode}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Public results link copied to clipboard.', 'success');
    } catch {
      showToast(`Public link: ${url}`, 'info');
    }
  };

  const handleCertifyElection = async () => {
    if (!details?.election?.id || isCertifying) return;
    setIsCertifying(true);
    try {
      const res = await apiClient.post(`/ballots/${details.election.id}/certify`);
      if (res.success && res.data) {
        setDetails(res.data);
        setShowCertifyModal(false);
        showToast(
          'Election certified and permanently closed. Official tally PDFs are now stamped CERTIFIED FINAL.',
          'success'
        );
      }
    } catch (err) {
      showToast(err.message || 'Failed to certify and close election.', 'error');
    } finally {
      setIsCertifying(false);
    }
  };

  const isLocked = Boolean(details?.election?.id);
  const election = details?.election;
  const isClosed = election?.status === 'CLOSED';
  const activeParties = isLocked ? details?.parties || [] : parties.filter((p) => p.name.trim());
  const summary = details?.summary || {
    totalBallotsCast: 0,
    validVotes: 0,
    undervotes: 0,
    overvotes: 0,
    pendingAdjudication: 0,
    isOfficial: false,
    leadingPartyId: null,
  };
  const partyTally = details?.partyTally || [];
  const uploads = details?.uploads || [];
  const reviewQueue = details?.reviewQueue || [];

  const stepsMeta = [
    { num: 1, label: '1. Setup & Parties', unlocked: !isLocked },
    { num: 2, label: '2. Lock & Templates', unlocked: isLocked || step === 2 },
    { num: 3, label: '3. Upload & Adjudicate', unlocked: isLocked },
    { num: 4, label: '4. Tallies & Results', unlocked: isLocked },
  ];

  if (isLoading) {
    return (
      <div className="ls-container ls-animate-in">
        <div className="ls-card">
          <div className="ls-skeleton" style={{ width: '45%', marginBottom: '16px' }} />
          <div className="ls-skeleton" style={{ width: '90%', marginBottom: '12px' }} />
          <div className="ls-skeleton" style={{ width: '65%' }} />
        </div>
      </div>
    );
  }

  return (
    <div className="ls-container ls-animate-in" style={{ paddingBottom: '64px' }}>
      {/* Page Header */}
      <div className="ls-page-header" style={{ marginBottom: '20px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <Link
              to="/admin/ballots"
              style={{ fontSize: '13px', color: '#475569', textDecoration: 'none', fontWeight: 500 }}
            >
              &larr; Ballot Elections
            </Link>
            {isLocked && (
              <span className="ls-mono-chip" style={{ fontSize: '11.5px', fontWeight: 600 }}>
                {election.electionCode}
              </span>
            )}
            {isLocked && (
              <span
                className="ls-badge ls-badge-success"
                style={{
                  textTransform: 'none',
                  backgroundColor: isClosed ? '#064e3b' : undefined,
                  color: isClosed ? '#ffffff' : undefined,
                }}
              >
                <i className={isClosed ? 'ri-lock-2-fill' : 'ri-lock-line'} />{' '}
                {isClosed ? 'Certified & Closed' : 'Setup Locked'}
              </span>
            )}
          </div>
          <h1 className="ls-page-title" style={{ letterSpacing: '-0.03em' }}>
            {isLocked ? election.title : 'Create Ballot Voting'}
          </h1>
          <p className="ls-page-subtitle">
            {isLocked
              ? `${election.country} › ${election.stateRegion} › ${election.district}`
              : 'Configure jurisdictional boundaries, competing parties, ballot templates, and multi-format vote tabulation.'}
          </p>
        </div>

        {isLocked && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <a
              href={`/api/v1/ballots/${election.id}/export?format=csv`}
              className="ls-btn ls-btn-outline ls-btn-sm"
              style={{ borderRadius: '9999px' }}
            >
              <i className="ri-file-excel-2-line" /> Export Tally CSV
            </a>
            <a
              href={`/api/v1/ballots/${election.id}/export?format=pdf`}
              className="ls-btn ls-btn-primary ls-btn-sm"
              style={{ borderRadius: '9999px', backgroundColor: '#6d28d9', borderColor: '#6d28d9' }}
            >
              <i className="ri-file-pdf-2-line" /> Export Official Tally PDF
            </a>
          </div>
        )}
      </div>

      {/* 4-Step Workflow Navigation Bar */}
      <div
        className="ls-card"
        style={{
          padding: '10px 14px',
          marginBottom: '24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {stepsMeta.map((st) => {
            const isActive = step === st.num;
            const canClick =
              (st.num === 1 && !isLocked) ||
              (st.num === 2 && (isLocked || step === 2)) ||
              ((st.num === 3 || st.num === 4) && isLocked);

            return (
              <button
                key={st.num}
                type="button"
                disabled={!canClick}
                onClick={() => canClick && setStep(st.num)}
                className="ls-btn ls-btn-sm"
                style={{
                  borderRadius: '9999px',
                  padding: '0 14px',
                  height: '34px',
                  backgroundColor: isActive ? '#6d28d9' : canClick ? '#f8fafc' : '#f1f5f9',
                  color: isActive ? '#ffffff' : canClick ? '#0f172a' : '#94a3b8',
                  border: isActive ? '1px solid #6d28d9' : '1px solid rgba(15, 23, 42, 0.1)',
                  cursor: canClick ? 'pointer' : 'not-allowed',
                  opacity: canClick ? 1 : 0.65,
                }}
              >
                <span>{st.label}</span>
                {st.num === 3 && summary.pendingAdjudication > 0 && (
                  <span
                    style={{
                      backgroundColor: isActive ? '#fef3c7' : '#f59e0b',
                      color: isActive ? '#92400e' : '#ffffff',
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '1px 6px',
                      borderRadius: '9999px',
                      marginLeft: '4px',
                    }}
                  >
                    {summary.pendingAdjudication}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {isLocked && (
          <div style={{ fontSize: '12.5px', color: '#475569', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span>
              Rule:{' '}
              <strong>
                {election.votingRule === 'RANKED_CHOICE'
                  ? `Ranked-Choice (Up to ${election.maxSelections})`
                  : `Vote for ${election.maxSelections}`}
              </strong>
            </span>
            <span>&bull;</span>
            <span>Ballots Cast: <strong>{summary.totalBallotsCast}</strong></span>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* STEP 1: JURISDICTION, ELECTION & PARTY SETUP                        */}
      {/* =================================================================== */}
      {step === 1 && !isLocked && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Election Metadata Card */}
          <div className="ls-card">
            <div className="ls-card-header">
              <h2 className="ls-card-title">Election Metadata &amp; Audit Rules</h2>
              <span className="ls-badge ls-badge-info" style={{ textTransform: 'none' }}>Step 1 of 4</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
              <div className="ls-form-group" style={{ marginBottom: 0 }}>
                <label className="ls-label" htmlFor="ballot-title">Election Title *</label>
                <input
                  id="ballot-title"
                  type="text"
                  className="ls-input"
                  placeholder="e.g. 2026 General District Election"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="ls-form-group" style={{ marginBottom: 0 }}>
                <label className="ls-label" htmlFor="ballot-date">Election Date</label>
                <input
                  id="ballot-date"
                  type="date"
                  className="ls-input"
                  value={electionDate}
                  onChange={(e) => setElectionDate(e.target.value)}
                />
              </div>

              <div className="ls-form-group" style={{ marginBottom: 0 }}>
                <label className="ls-label" htmlFor="ballot-voting-rule">Voting Rule</label>
                <select
                  id="ballot-voting-rule"
                  className="ls-select"
                  value={votingRule}
                  onChange={(e) => {
                    const nextRule = e.target.value;
                    setVotingRule(nextRule);
                    if (nextRule === 'RANKED_CHOICE') {
                      setMaxSelections(Math.max(2, parties.filter((p) => p.name.trim()).length || parties.length));
                    } else {
                      setMaxSelections(1);
                    }
                  }}
                >
                  <option value="PLURALITY">Vote for N (Plurality / Standard)</option>
                  <option value="RANKED_CHOICE">Ranked-Choice Voting (Instant-Runoff)</option>
                </select>
                <p className="ls-helper-text">
                  {votingRule === 'RANKED_CHOICE'
                    ? 'Voters rank preferences (1st, 2nd, 3rd...). Automatic runoff rounds until >50% majority.'
                    : 'Selections exceeding limit count as Overvote; 0 selections count as Undervote.'}
                </p>
              </div>

              <div className="ls-form-group" style={{ marginBottom: 0 }}>
                <label className="ls-label" htmlFor="ballot-max-sel">
                  {votingRule === 'RANKED_CHOICE' ? 'Max Ranked Choices' : 'Selection Limit'}
                </label>
                {votingRule === 'RANKED_CHOICE' ? (
                  <select
                    id="ballot-max-sel"
                    className="ls-select"
                    value={maxSelections}
                    onChange={(e) => setMaxSelections(Number(e.target.value))}
                  >
                    <option value={Math.max(2, parties.length)}>
                      Rank all candidates (up to {Math.max(2, parties.length)})
                    </option>
                    {parties.length > 2 && <option value={2}>Top 2 Ranks</option>}
                    {parties.length > 3 && <option value={3}>Top 3 Ranks</option>}
                    {parties.length > 4 && <option value={4}>Top 4 Ranks</option>}
                  </select>
                ) : (
                  <select
                    id="ballot-max-sel"
                    className="ls-select"
                    value={maxSelections}
                    onChange={(e) => setMaxSelections(Number(e.target.value))}
                  >
                    <option value={1}>Vote for 1 (Standard Single Choice)</option>
                    <option value={2}>Vote for up to 2</option>
                    <option value={3}>Vote for up to 3</option>
                  </select>
                )}
                <p className="ls-helper-text">
                  {votingRule === 'RANKED_CHOICE'
                    ? 'Supports ranked CSV columns (rank_1, rank_2...) and numbered PDF/PNG ballots.'
                    : 'Maximum selections allowed per valid ballot.'}
                </p>
              </div>
            </div>

            {/* Zero-Knowledge Audit Mode Toggle */}
            <div
              style={{
                marginTop: '18px',
                padding: '14px 16px',
                borderRadius: '10px',
                backgroundColor: zeroKnowledgeEnabled ? '#f5f3ff' : '#f8fafc',
                border: zeroKnowledgeEnabled ? '1px solid #c4b5fd' : '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '14px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <i
                  className="ri-shield-keyhole-line"
                  style={{ fontSize: '22px', color: zeroKnowledgeEnabled ? '#6d28d9' : '#64748b' }}
                />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '14px', color: '#0f172a' }}>
                    Zero-Knowledge Audit Mode
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#64748b' }}>
                    Enforces SHA-256 batch manifest verification and decouples uploaded ballots from respondent identities.
                  </div>
                </div>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '13px' }}>
                <input
                  type="checkbox"
                  checked={zeroKnowledgeEnabled}
                  onChange={(e) => setZeroKnowledgeEnabled(e.target.checked)}
                  style={{ accentColor: '#6d28d9', width: '17px', height: '17px' }}
                />
                <span>{zeroKnowledgeEnabled ? 'Enabled' : 'Disabled'}</span>
              </label>
            </div>
          </div>

          {/* Cascading Jurisdiction Card */}
          <div className="ls-card">
            <div className="ls-card-header">
              <h2 className="ls-card-title">Cascading Electoral Jurisdiction</h2>
              {country && (
                <span className="ls-mono-chip" style={{ fontSize: '11.5px' }}>
                  {country} {stateRegion ? `› ${stateRegion}` : ''} {district ? `› ${district}` : ''}
                </span>
              )}
            </div>

            <JurisdictionSelector
              regions={regions}
              country={country}
              stateRegion={stateRegion}
              district={district}
              onChange={({ country: c, stateRegion: s, district: d }) => {
                setCountry(c);
                setStateRegion(s);
                setDistrict(d);
              }}
            />
          </div>

          {/* Competing Parties Builder Card */}
          <div className="ls-card">
            <div className="ls-card-header">
              <div>
                <h2 className="ls-card-title">Official Competing Parties / Candidates</h2>
                <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
                  Minimum 2 official parties required. Short codes (e.g., DEM, CDU, LAB) improve CSV &amp; OCR matching accuracy.
                </p>
              </div>
              <button
                type="button"
                className="ls-btn ls-btn-outline ls-btn-sm"
                onClick={handleAddParty}
                style={{ borderRadius: '9999px' }}
              >
                <i className="ri-add-line" /> Add Party
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {parties.map((p, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '44px minmax(180px, 1.4fr) minmax(90px, 0.6fr) minmax(150px, 1.1fr) 40px',
                    gap: '10px',
                    alignItems: 'center',
                    padding: '12px',
                    borderRadius: '10px',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Customize color or logo for party ${idx + 1}`}
                    title="Click to choose color or attach party logo"
                    onClick={() => setEditingPartyIdx(idx)}
                    style={{
                      width: '38px',
                      height: '38px',
                      border: `2px solid ${p.colorHex || '#cbd5e1'}`,
                      borderRadius: '8px',
                      padding: p.logoUrl ? '2px' : 0,
                      cursor: 'pointer',
                      backgroundColor: p.logoUrl ? '#ffffff' : p.colorHex,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      position: 'relative',
                    }}
                  >
                    {p.logoUrl ? (
                      <img
                        src={p.logoUrl}
                        alt={p.name || `Party ${idx + 1} logo`}
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    ) : null}
                  </button>
                  <input
                    type="text"
                    className="ls-input"
                    placeholder={`Official Party Name * (e.g. Party ${idx + 1})`}
                    value={p.name}
                    onChange={(e) => handlePartyChange(idx, 'name', e.target.value)}
                  />
                  <input
                    type="text"
                    className="ls-input"
                    placeholder="Code (e.g. CDU)"
                    value={p.shortCode}
                    onChange={(e) => handlePartyChange(idx, 'shortCode', e.target.value.toUpperCase())}
                    style={{ fontFamily: 'var(--ls-font-mono)', fontSize: '13.5px' }}
                  />
                  <input
                    type="text"
                    className="ls-input"
                    placeholder="Candidate Name (optional)"
                    value={p.candidateName}
                    onChange={(e) => handlePartyChange(idx, 'candidateName', e.target.value)}
                  />
                  <button
                    type="button"
                    className="ls-btn ls-btn-outline ls-btn-sm"
                    onClick={() => handleRemoveParty(idx)}
                    aria-label={`Remove party ${idx + 1}`}
                    style={{ color: '#ef4444', borderColor: '#fecaca', padding: 0, width: '36px' }}
                  >
                    <i className="ri-delete-bin-line" />
                  </button>
                </div>
              ))}
            </div>

            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                className="ls-btn ls-btn-primary ls-btn-lg"
                onClick={handleGoToReview}
                style={{ borderRadius: '9999px', backgroundColor: '#6d28d9', borderColor: '#6d28d9' }}
              >
                <span>Review Election Definition</span>
                <i className="ri-arrow-right-line" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 2: REVIEW, LOCK & DOWNLOAD TEMPLATES                           */}
      {/* =================================================================== */}
      {step === 2 && (
        <div className="ls-card">
          <div className="ls-card-header">
            <div>
              <h2 className="ls-card-title">Election Definition Summary</h2>
              <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
                {isLocked
                  ? 'Election definition is permanently locked for ballot tabulation integrity.'
                  : 'Review jurisdiction and competing parties before locking setup.'}
              </p>
            </div>
            <span
              className={`ls-badge ${isLocked ? 'ls-badge-success' : 'ls-badge-info'}`}
              style={{ textTransform: 'none' }}
            >
              {isLocked ? 'Locked & Ready for Upload' : 'Pending Confirmation'}
            </span>
          </div>

          <div
            style={{
              padding: '18px 20px',
              borderRadius: '12px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              marginBottom: '20px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#6d28d9', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '6px' }}>
              {(isLocked ? election.country : country)} &rsaquo; {(isLocked ? election.stateRegion : stateRegion)} &rsaquo; {(isLocked ? election.district : district)}
            </div>
            <h3 style={{ fontSize: '20px', fontWeight: 700, color: '#0f172a', margin: '0 0 8px 0' }}>
              {isLocked ? election.title : title}
            </h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '13.5px', color: '#475569' }}>
              <span>
                <strong>Date:</strong>{' '}
                {isLocked
                  ? election.electionDate
                    ? new Date(election.electionDate).toISOString().split('T')[0]
                    : 'Not specified'
                  : electionDate || 'Not specified'}
              </span>
              <span>
                <strong>Rule:</strong>{' '}
                {(isLocked ? election.votingRule : votingRule) === 'RANKED_CHOICE'
                  ? `Ranked-Choice / Instant-Runoff (Rank up to ${isLocked ? election.maxSelections : maxSelections})`
                  : `Vote for at most ${isLocked ? election.maxSelections : maxSelections}`}
              </span>
              <span>
                <strong>Audit Mode:</strong>{' '}
                {(isLocked ? election.zeroKnowledgeEnabled : zeroKnowledgeEnabled) ? 'Zero-Knowledge Audit' : 'Standard'}
              </span>
              {isLocked && (
                <span>
                  <strong>Election Code:</strong>{' '}
                  <span className="ls-mono-chip">{election.electionCode}</span>
                </span>
              )}
            </div>
          </div>

          <h4 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '10px', color: '#0f172a' }}>
            Locked Competing Parties ({activeParties.length})
          </h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '10px', marginBottom: '24px' }}>
            {activeParties.map((p, idx) => (
              <div
                key={p.id || idx}
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#ffffff',
                  borderLeft: `4px solid ${p.colorHex || '#4f46e5'}`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    {p.logoUrl && (
                      <img
                        src={p.logoUrl}
                        alt={p.name}
                        style={{ width: '24px', height: '24px', objectFit: 'contain', borderRadius: '4px', flexShrink: 0 }}
                      />
                    )}
                    <span style={{ fontWeight: 600, fontSize: '14px', color: '#0f172a' }}>{p.name}</span>
                  </div>
                  {p.shortCode && <span className="ls-mono-chip" style={{ fontSize: '11px' }}>{p.shortCode}</span>}
                </div>
                {p.candidateName && (
                  <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '4px' }}>
                    {p.candidateName}
                  </div>
                )}
              </div>
            ))}
          </div>

          {!isLocked ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
              <button
                type="button"
                className="ls-btn ls-btn-outline"
                onClick={() => setStep(1)}
                style={{ borderRadius: '9999px' }}
              >
                &larr; Back to Edit
              </button>
              <button
                type="button"
                className="ls-btn ls-btn-primary ls-btn-lg"
                disabled={isLocking}
                onClick={handleLockElection}
                style={{ borderRadius: '9999px', backgroundColor: '#6d28d9', borderColor: '#6d28d9' }}
              >
                {isLocking ? (
                  <>
                    <i className="ri-loader-4-line ri-spin" /> Locking Election...
                  </>
                ) : (
                  <>
                    <i className="ri-lock-line" /> Confirm &amp; Lock Election Setup
                  </>
                )}
              </button>
            </div>
          ) : (
            <div
              style={{
                paddingTop: '18px',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <a
                  href={`/api/v1/ballots/${election.id}/template?format=csv`}
                  className="ls-btn ls-btn-outline"
                  style={{ borderRadius: '9999px' }}
                >
                  <i className="ri-file-excel-2-line" /> Download Sample CSV Template
                </a>
                <a
                  href={`/api/v1/ballots/${election.id}/template?format=pdf`}
                  className="ls-btn ls-btn-outline"
                  style={{ borderRadius: '9999px' }}
                >
                  <i className="ri-printer-line" /> Download Printable PDF Ballot
                </a>
              </div>

              <button
                type="button"
                className="ls-btn ls-btn-primary"
                onClick={() => setStep(3)}
                style={{ borderRadius: '9999px', backgroundColor: '#6d28d9', borderColor: '#6d28d9' }}
              >
                <span>Proceed to Ballot Upload Center</span>
                <i className="ri-arrow-right-line" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 3: MULTI-FORMAT BALLOT UPLOAD & ADJUDICATION ENGINE            */}
      {/* =================================================================== */}
      {step === 3 && isLocked && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Sub-tabs: Batch Upload Center vs Adjudication Queue */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'inline-flex', backgroundColor: '#f1f5f9', padding: '4px', borderRadius: '9999px', gap: '4px' }}>
              <button
                type="button"
                onClick={() => setStep3SubTab('upload')}
                className="ls-btn ls-btn-sm"
                style={{
                  border: 'none',
                  borderRadius: '9999px',
                  backgroundColor: step3SubTab === 'upload' ? '#ffffff' : 'transparent',
                  color: step3SubTab === 'upload' ? '#0f172a' : '#64748b',
                  fontWeight: 600,
                }}
              >
                <i className="ri-upload-cloud-2-line" /> Ballot Import Center
              </button>
              <button
                type="button"
                onClick={() => setStep3SubTab('adjudicate')}
                className="ls-btn ls-btn-sm"
                style={{
                  border: 'none',
                  borderRadius: '9999px',
                  backgroundColor: step3SubTab === 'adjudicate' ? '#ffffff' : 'transparent',
                  color: step3SubTab === 'adjudicate' ? '#b45309' : '#64748b',
                  fontWeight: 600,
                }}
              >
                <i className="ri-scales-3-line" /> Needs Review / Adjudication ({reviewQueue.length})
              </button>
            </div>

            <button
              type="button"
              className="ls-btn ls-btn-outline ls-btn-sm"
              onClick={() => setStep(4)}
              style={{ borderRadius: '9999px' }}
            >
              View Live Tallies ({summary.totalBallotsCast}) &rarr;
            </button>
          </div>

          {step3SubTab === 'upload' && (
            <div className="ls-card">
              <div className="ls-card-header">
                <div>
                  <h2 className="ls-card-title">Ballot Import &amp; Processing Center</h2>
                  <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
                    Upload <code>.csv</code> Cast Vote Records, <code>.pdf</code> digital/scanned ballots, or <code>.png</code> scanned ballots (Tesseract OCR). Duplicate files are blocked via SHA-256.
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <a
                    href={`/api/v1/ballots/${election.id}/template?format=csv`}
                    className="ls-btn ls-btn-outline ls-btn-sm"
                  >
                    CSV Template
                  </a>
                  <a
                    href={`/api/v1/ballots/${election.id}/template?format=pdf`}
                    className="ls-btn ls-btn-outline ls-btn-sm"
                  >
                    PDF Ballot
                  </a>
                </div>
              </div>

              {/* Dropzone */}
              {isClosed && (
                <div
                  role="status"
                  style={{
                    marginBottom: '16px',
                    padding: '12px 16px',
                    borderRadius: '10px',
                    backgroundColor: '#ecfdf5',
                    border: '1px solid #6ee7b7',
                    color: '#065f46',
                    fontSize: '13px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px',
                  }}
                >
                  <span>
                    <i className="ri-lock-2-fill" /> <strong>Election Certified &amp; Closed:</strong> Further ballot uploads, edits, and batch removals are permanently locked.
                  </span>
                  <button
                    type="button"
                    className="ls-btn ls-btn-outline ls-btn-sm"
                    onClick={() => setStep(4)}
                    style={{ borderRadius: '9999px' }}
                  >
                    View Certified Final Tallies &rarr;
                  </button>
                </div>
              )}
              <div
                role="button"
                tabIndex={isClosed ? -1 : 0}
                aria-disabled={isClosed}
                onClick={() => !isUploading && !isClosed && fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !isUploading && !isClosed) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isClosed) setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  if (!isClosed) handleFilesSelected(e.dataTransfer.files);
                }}
                style={{
                  padding: '38px 24px',
                  borderRadius: '14px',
                  border: `2px dashed ${isDragOver ? '#6d28d9' : '#cbd5e1'}`,
                  backgroundColor: isDragOver ? '#f5f3ff' : '#f8fafc',
                  textAlign: 'center',
                  cursor: isClosed ? 'not-allowed' : isUploading ? 'wait' : 'pointer',
                  opacity: isClosed ? 0.5 : 1,
                  pointerEvents: isClosed ? 'none' : 'auto',
                  transition: 'all 0.15s ease',
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".csv,.png,.pdf,text/csv,image/png,application/pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => handleFilesSelected(e.target.files)}
                />
                <div
                  style={{
                    width: '52px',
                    height: '52px',
                    borderRadius: '14px',
                    backgroundColor: '#ede9fe',
                    color: '#6d28d9',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '26px',
                    marginBottom: '12px',
                  }}
                >
                  <i className={isUploading ? 'ri-loader-4-line ri-spin' : 'ri-upload-cloud-2-line'} />
                </div>
                <div style={{ fontSize: '15.5px', fontWeight: 600, color: '#0f172a', marginBottom: '4px' }}>
                  {isUploading
                    ? 'Parsing & Hashing Uploaded Ballots...'
                    : 'Drag & drop .csv, .png, or .pdf ballots here, or click to browse'}
                </div>
                <div style={{ fontSize: '13px', color: '#64748b' }}>
                  Supports single or multi-file batch uploads (max 25 files, 20 MB each)
                </div>
              </div>

              {/* Wrong-Election Guard Warning Banner */}
              {wrongElectionWarnings.length > 0 && (
                <div
                  role="alert"
                  style={{
                    marginTop: '16px',
                    padding: '12px 16px',
                    borderRadius: '10px',
                    backgroundColor: '#fef2f2',
                    border: '1.5px solid #ef4444',
                    color: '#991b1b',
                    fontSize: '13px',
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <i className="ri-qr-scan-2-line" /> Wrong-Election Guard Triggered ({wrongElectionWarnings.length})
                  </div>
                  {wrongElectionWarnings.map((w, i) => (
                    <div key={i}>
                      &bull; <strong>{w.filename}</strong>: Detected code{' '}
                      <code>{(w.detectedCodes || []).join(', ')}</code> (expected{' '}
                      <code>{w.expectedElectionCode}</code>) via {w.method}. Routed to Adjudication.
                    </div>
                  ))}
                </div>
              )}

              {/* Duplicate SHA-256 Warning Banner */}
              {duplicateWarnings.length > 0 && (
                <div
                  role="alert"
                  style={{
                    marginTop: '16px',
                    padding: '12px 16px',
                    borderRadius: '10px',
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    fontSize: '13px',
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <i className="ri-shield-cross-line" /> Duplicate Ballot Protection Triggered
                  </div>
                  {duplicateWarnings.map((d, i) => (
                    <div key={i}>&bull; {d.filename}: {d.reason}</div>
                  ))}
                </div>
              )}

              {/* Quick Live Summary Strip */}
              <div
                style={{
                  marginTop: '20px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '12px',
                }}
              >
                <div style={{ padding: '12px 14px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Ballots Cast</div>
                  <div style={{ fontSize: '22px', fontWeight: 700, color: '#0f172a' }}>{summary.totalBallotsCast}</div>
                </div>
                <div style={{ padding: '12px 14px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Valid Votes</div>
                  <div style={{ fontSize: '22px', fontWeight: 700, color: '#059669' }}>{summary.validVotes}</div>
                </div>
                <div style={{ padding: '12px 14px', borderRadius: '10px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Under / Overvotes</div>
                  <div style={{ fontSize: '22px', fontWeight: 700, color: '#334155' }}>
                    {summary.undervotes} / {summary.overvotes}
                  </div>
                </div>
                <div style={{ padding: '12px 14px', borderRadius: '10px', backgroundColor: summary.pendingAdjudication > 0 ? '#fffbeb' : '#f8fafc', border: `1px solid ${summary.pendingAdjudication > 0 ? '#fde68a' : '#e2e8f0'}` }}>
                  <div style={{ fontSize: '11.5px', fontWeight: 600, color: summary.pendingAdjudication > 0 ? '#92400e' : '#64748b', textTransform: 'uppercase' }}>Pending Review</div>
                  <div style={{ fontSize: '22px', fontWeight: 700, color: summary.pendingAdjudication > 0 ? '#b45309' : '#0f172a' }}>
                    {summary.pendingAdjudication}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Adjudication Queue View */}
          {step3SubTab === 'adjudicate' && (
            <div className="ls-card">
              <div className="ls-card-header">
                <div>
                  <h2 className="ls-card-title">Ballot Adjudication Queue</h2>
                  <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
                    Inspect flagged <code>.png</code>, <code>.pdf</code>, or malformed <code>.csv</code> ballots side-by-side to determine official voter intent.
                  </p>
                </div>
              </div>

              {reviewQueue.length === 0 ? (
                <div className="ls-empty-state" style={{ padding: '40px 20px' }}>
                  <i className="ri-checkbox-circle-line ls-empty-icon" style={{ color: '#10b981' }} />
                  <h3>Adjudication Queue Clear</h3>
                  <p style={{ marginTop: '6px' }}>
                    All uploaded ballots have been definitively tabulated. You can proceed to Official Results.
                  </p>
                </div>
              ) : (
                <div className="ls-table-container">
                  <table className="ls-table">
                    <thead>
                      <tr>
                        <th>Vote ID</th>
                        <th>Source File</th>
                        <th>Method</th>
                        <th>Flagged Status</th>
                        <th>Reason / Snippet</th>
                        <th style={{ textAlign: 'right' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reviewQueue.map((item) => (
                        <tr key={item.id}>
                          <td style={{ fontWeight: 600 }}>#{item.id}</td>
                          <td>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{item.upload?.originalFilename}</div>
                            <div style={{ fontSize: '12px', color: '#64748b' }}>
                              Row {item.rowIndex} &bull; {item.upload?.fileFormat?.toUpperCase()}
                            </div>
                          </td>
                          <td>
                            <span className="ls-mono-chip" style={{ fontSize: '11px' }}>
                              {item.extractionMethod}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span
                                className="ls-badge"
                                style={{
                                  backgroundColor:
                                    item.auditMetadata?.wrongElectionMismatch || item.auditMetadata?.electionGuard?.mismatch
                                      ? '#fef2f2'
                                      : item.status === 'OVERVOTE'
                                      ? '#fee2e2'
                                      : '#fef3c7',
                                  color:
                                    item.auditMetadata?.wrongElectionMismatch || item.auditMetadata?.electionGuard?.mismatch || item.status === 'OVERVOTE'
                                      ? '#991b1b'
                                      : '#92400e',
                                  border: `1px solid ${
                                    item.auditMetadata?.wrongElectionMismatch || item.auditMetadata?.electionGuard?.mismatch || item.status === 'OVERVOTE'
                                      ? '#fecaca'
                                      : '#fde68a'
                                  }`,
                                  textTransform: 'none',
                                }}
                              >
                                {item.auditMetadata?.wrongElectionMismatch || item.auditMetadata?.electionGuard?.mismatch
                                  ? 'Wrong Election'
                                  : item.status === 'OVERVOTE'
                                  ? 'Overvote (Review)'
                                  : 'Needs Adjudication'}
                              </span>
                            </div>
                          </td>
                          <td style={{ maxWidth: '300px', fontSize: '12.5px', color: '#475569' }}>
                            {item.auditMetadata?.reason || 'Ambiguous selection'}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="ls-btn ls-btn-primary ls-btn-sm"
                              onClick={() => setAdjudicatingVote(item)}
                              style={{ borderRadius: '9999px', backgroundColor: '#6d28d9', borderColor: '#6d28d9' }}
                            >
                              <i className="ri-scales-3-line" /> Review Side-by-Side
                            </button>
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

      {/* =================================================================== */}
      {/* STEP 4: LIVE PARTY TALLY & RESULTS DASHBOARD                        */}
      {/* =================================================================== */}
      {step === 4 && isLocked && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {summary.pendingAdjudication > 0 && (
            <div
              role="alert"
              style={{
                padding: '14px 18px',
                borderRadius: '12px',
                backgroundColor: '#fffbeb',
                border: '1px solid #fcd34d',
                color: '#92400e',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13.5px', fontWeight: 500 }}>
                <i className="ri-alert-fill" style={{ fontSize: '18px', color: '#d97706' }} />
                <span>
                  <strong>Unofficial Tally:</strong> {summary.pendingAdjudication} ballot(s) require manual adjudication before results become official.
                </span>
              </div>
              <button
                type="button"
                className="ls-btn ls-btn-sm"
                onClick={() => {
                  setStep(3);
                  setStep3SubTab('adjudicate');
                }}
                style={{ backgroundColor: '#d97706', color: '#ffffff', borderRadius: '9999px' }}
              >
                Adjudicate Now ({summary.pendingAdjudication})
              </button>
            </div>
          )}

          {/* Top KPI Summary Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '16px' }}>
            <div className="ls-card" style={{ padding: '18px 20px' }}>
              <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                Total Ballots Cast
              </span>
              <div style={{ fontSize: '30px', fontWeight: 700, color: '#0f172a', marginTop: '4px' }}>
                {summary.totalBallotsCast}
              </div>
              <span style={{ fontSize: '12px', color: '#64748b' }}>
                Across {uploads.length} uploaded file(s)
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
                Blank vs. invalid over-limit
              </span>
            </div>

            <div className="ls-card" style={{ padding: '18px 20px' }}>
              <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
                Pending Adjudication
              </span>
              <div style={{ fontSize: '30px', fontWeight: 700, color: summary.pendingAdjudication > 0 ? '#d97706' : '#059669', marginTop: '4px' }}>
                {summary.pendingAdjudication}
              </div>
              <span style={{ fontSize: '12px', color: summary.pendingAdjudication > 0 ? '#b45309' : '#059669', fontWeight: 600 }}>
                {isClosed
                  ? 'Certified Final (Closed)'
                  : summary.isOfficial
                  ? 'Official Final Tally'
                  : summary.pendingAdjudication > 0
                  ? 'Unofficial until resolved'
                  : 'Awaiting ballots'}
              </span>
            </div>
          </div>

          {/* Certify & Close Election (CLOSED Status) Panel */}
          <div
            className="ls-card"
            style={{
              border: isClosed ? '1.5px solid #059669' : '1px solid #e2e8f0',
              background: isClosed
                ? 'linear-gradient(180deg, #ecfdf5 0%, #ffffff 75%)'
                : '#ffffff',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '16px',
              }}
            >
              <div style={{ flex: '1 1 380px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
                  <h2 className="ls-card-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <i
                      className={isClosed ? 'ri-shield-check-fill' : 'ri-lock-2-line'}
                      style={{ color: isClosed ? '#059669' : '#0f172a' }}
                    />
                    <span>
                      {isClosed ? 'Election Certified & Closed' : 'Certify & Close Election'}
                    </span>
                  </h2>
                  {isClosed && (
                    <span
                      className="ls-badge"
                      style={{
                        backgroundColor: '#064e3b',
                        color: '#34d399',
                        border: '1px solid #059669',
                        fontSize: '11px',
                        letterSpacing: '0.05em',
                      }}
                    >
                      CERTIFIED FINAL
                    </span>
                  )}
                </div>
                <p style={{ fontSize: '13.5px', color: '#475569', margin: 0, lineHeight: 1.5 }}>
                  {isClosed
                    ? `Certified final${election.certifiedAt ? ` on ${new Date(election.certifiedAt).toLocaleString()}` : ''}${election.certifiedBy ? ` by ${election.certifiedBy}` : ''}. Uploads, vote modifications, and batch removals are permanently locked and logged in Audit Logs.`
                    : 'Finalize tabulation by locking against any further uploads or removals, logging certification to Audit Logs, and stamping exported tally PDFs as CERTIFIED FINAL.'}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {isClosed ? (
                  <a
                    href={`/api/v1/ballots/${election.id}/export?format=pdf`}
                    className="ls-btn ls-btn-primary"
                    style={{ borderRadius: '9999px', backgroundColor: '#059669', borderColor: '#059669' }}
                  >
                    <i className="ri-file-pdf-2-line" /> Download CERTIFIED FINAL PDF
                  </a>
                ) : (
                  <button
                    type="button"
                    className="ls-btn ls-btn-primary"
                    disabled={summary.pendingAdjudication > 0 || isCertifying}
                    onClick={() => setShowCertifyModal(true)}
                    style={{
                      borderRadius: '9999px',
                      backgroundColor: summary.pendingAdjudication === 0 ? '#0f172a' : '#94a3b8',
                      borderColor: summary.pendingAdjudication === 0 ? '#0f172a' : '#94a3b8',
                    }}
                  >
                    <i className="ri-shield-check-line" /> Certify &amp; Close Election
                  </button>
                )}
              </div>
            </div>

            {!isClosed && summary.pendingAdjudication > 0 && (
              <div style={{ marginTop: '10px', fontSize: '12.5px', color: '#b45309' }}>
                <i className="ri-alert-line" /> Resolve all {summary.pendingAdjudication} pending adjudication item(s) before certifying and closing this election.
              </div>
            )}
          </div>

          {/* Public Read-Only Certified Results Publishing Panel */}
          <div
            className="ls-card"
            style={{
              border: election.resultsPublished ? '1.5px solid #10b981' : '1px solid #e2e8f0',
              background: election.resultsPublished
                ? 'linear-gradient(180deg, #ecfdf5 0%, #ffffff 70%)'
                : '#ffffff',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: '16px',
              }}
            >
              <div style={{ flex: '1 1 380px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                  <h2 className="ls-card-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <i
                      className={election.resultsPublished ? 'ri-verified-badge-fill' : 'ri-global-line'}
                      style={{ color: election.resultsPublished ? '#059669' : '#6d28d9' }}
                    />
                    <span>
                      {election.resultsPublished
                        ? 'Certified Election Results Published'
                        : 'Publish Certified Results to Public Portal'}
                    </span>
                  </h2>
                  {election.resultsPublished && (
                    <span className="ls-badge ls-badge-success" style={{ textTransform: 'none' }}>
                      Live Public Link
                    </span>
                  )}
                </div>
                <p style={{ fontSize: '13.5px', color: '#475569', margin: 0, lineHeight: 1.5 }}>
                  {election.resultsPublished
                    ? `Certified${election.certifiedAt ? ` on ${new Date(election.certifiedAt).toLocaleString()}` : ''}${election.certifiedBy ? ` by ${election.certifiedBy}` : ''}. Observers and voters can verify tallies, ZKP audit status, and the SHA-256 batch manifest.`
                    : 'Make official party tallies, ZKP audit status, and the SHA-256 ballot batch manifest accessible via a public read-only observer link.'}
                </p>
                {summary.manifestDigest && (
                  <div style={{ marginTop: '8px', fontSize: '12px', color: '#64748b', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <span>Manifest Root SHA-256:</span>
                    <code className="ls-mono-chip" style={{ fontSize: '11px' }} title={summary.manifestDigest}>
                      {summary.manifestDigest.slice(0, 20)}...
                    </code>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {election.resultsPublished ? (
                  <>
                    <button
                      type="button"
                      className="ls-btn ls-btn-outline ls-btn-sm"
                      onClick={handleCopyPublicLink}
                      style={{ borderRadius: '9999px' }}
                    >
                      <i className="ri-file-copy-line" /> Copy Public Link
                    </button>
                    <Link
                      to={`/ballots/results/${election.electionCode}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ls-btn ls-btn-primary ls-btn-sm"
                      style={{ borderRadius: '9999px', backgroundColor: '#059669', borderColor: '#059669' }}
                    >
                      <i className="ri-external-link-line" /> Open Public Page
                    </Link>
                    <button
                      type="button"
                      className="ls-btn ls-btn-outline ls-btn-sm"
                      disabled={isPublishing}
                      onClick={() => handleTogglePublish(false)}
                      style={{ borderRadius: '9999px', color: '#b45309', borderColor: '#fde68a' }}
                    >
                      {isPublishing ? 'Updating...' : 'Unpublish'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="ls-btn ls-btn-primary"
                    disabled={!summary.isOfficial || isPublishing}
                    onClick={() => handleTogglePublish(true)}
                    style={{
                      borderRadius: '9999px',
                      backgroundColor: summary.isOfficial ? '#6d28d9' : '#94a3b8',
                      borderColor: summary.isOfficial ? '#6d28d9' : '#94a3b8',
                    }}
                  >
                    {isPublishing ? (
                      <>
                        <i className="ri-loader-4-line ri-spin" /> Publishing...
                      </>
                    ) : (
                      <>
                        <i className="ri-verified-badge-line" /> Certify &amp; Publish Public Results
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {election.resultsPublished && (
              <div
                style={{
                  marginTop: '14px',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #a7f3d0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                  fontSize: '12.5px',
                }}
              >
                <span style={{ color: '#065f46', fontWeight: 600 }}>Public Read-Only Observer URL:</span>
                <code style={{ color: '#0f172a', wordBreak: 'break-all' }}>
                  {`${typeof window !== 'undefined' ? window.location.origin : ''}/ballots/results/${election.electionCode}`}
                </code>
              </div>
            )}

            {!election.resultsPublished && !summary.isOfficial && (
              <div style={{ marginTop: '10px', fontSize: '12.5px', color: '#b45309' }}>
                <i className="ri-information-line" />{' '}
                {summary.totalBallotsCast === 0
                  ? 'Upload and count at least one ballot batch in Step 3 before publishing.'
                  : `Resolve ${summary.pendingAdjudication} pending adjudication item(s) in Step 3 before certifying and publishing.`}
              </div>
            )}
          </div>

          {/* Official Party Tally Breakdown */}
          <div className="ls-card">
            <div className="ls-card-header">
              <div>
                <h2 className="ls-card-title">Official Party Tally Breakdown</h2>
                <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
                  Ranked results for {election.country} &rsaquo; {election.stateRegion} &rsaquo; {election.district}
                </p>
              </div>
              {summary.isOfficial && (
                <span className="ls-badge ls-badge-success" style={{ textTransform: 'none' }}>
                  <i className="ri-verified-badge-line" /> Official Verified Tally
                </span>
              )}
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

          {/* Instant-Runoff Round-by-Round Elimination & Transfers (Ranked-Choice Mode) */}
          {election.votingRule === 'RANKED_CHOICE' && (
            <InstantRunoffBreakdown irv={summary.irv} isOfficial={summary.isOfficial} />
          )}

          {/* Uploaded Ballots Audit Table */}
          <div className="ls-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="ls-card-header" style={{ padding: '18px 22px', marginBottom: 0 }}>
              <div>
                <h2 className="ls-card-title">Uploaded Ballots Audit Table ({uploads.length})</h2>
                <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
                  Cryptographic SHA-256 manifest of all processed ballot batches
                </p>
              </div>
              {!isClosed && (
                <button
                  type="button"
                  className="ls-btn ls-btn-outline ls-btn-sm"
                  onClick={() => {
                    setStep(3);
                    setStep3SubTab('upload');
                  }}
                  style={{ borderRadius: '9999px' }}
                >
                  <i className="ri-upload-cloud-2-line" /> Upload More Ballots
                </button>
              )}
            </div>

            {uploads.length === 0 ? (
              <div className="ls-empty-state">
                <i className="ri-file-upload-line ls-empty-icon" />
                <h3>No ballot batches uploaded yet</h3>
                <p style={{ marginTop: '6px' }}>Upload .csv, .png, or .pdf ballots in Step 3 to populate tallies.</p>
              </div>
            ) : (
              <div className="ls-table-container" style={{ border: 'none', borderRadius: 0 }}>
                <table className="ls-table">
                  <thead>
                    <tr>
                      <th>File &amp; Format</th>
                      <th>SHA-256 Digest</th>
                      <th style={{ textAlign: 'center' }}>Votes Extracted</th>
                      <th>Status</th>
                      <th>Uploaded</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {uploads.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>{u.originalFilename}</div>
                          <span className="ls-mono-chip" style={{ fontSize: '10.5px' }}>
                            {u.fileFormat.toUpperCase()}
                          </span>
                        </td>
                        <td>
                          <code className="ls-mono-chip" title={u.sha256Hash} style={{ fontSize: '11.5px' }}>
                            {u.sha256Hash.slice(0, 14)}...
                          </code>
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 600 }}>{u.ballotsExtracted}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span
                              className="ls-badge"
                              style={{
                                backgroundColor:
                                  u.aggregateStatus === 'Wrong Election'
                                    ? '#fef2f2'
                                    : u.aggregateStatus.includes('Needs')
                                    ? '#fef3c7'
                                    : u.aggregateStatus === 'Overvote'
                                    ? '#fee2e2'
                                    : '#eef2ff',
                                color:
                                  u.aggregateStatus === 'Wrong Election' || u.aggregateStatus === 'Overvote'
                                    ? '#991b1b'
                                    : u.aggregateStatus.includes('Needs')
                                    ? '#92400e'
                                    : '#3730a3',
                                textTransform: 'none',
                              }}
                            >
                              {u.aggregateStatus}
                            </span>
                            {u.electionGuard?.verified && (
                              <span
                                className="ls-badge ls-badge-success"
                                title={`Verified via ${u.electionGuard.method}`}
                                style={{ textTransform: 'none', fontSize: '10.5px' }}
                              >
                                <i className="ri-qr-scan-2-line" /> Guard Verified
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ fontSize: '12.5px', color: '#64748b', whiteSpace: 'nowrap' }}>
                          {new Date(u.uploadedAt).toLocaleString()}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '6px' }}>
                            <button
                              type="button"
                              className="ls-btn ls-btn-outline ls-btn-sm"
                              onClick={() => setPreviewUpload(u)}
                            >
                              <i className="ri-eye-line" /> Preview
                            </button>
                            {!isClosed && (
                              <button
                                type="button"
                                className="ls-btn ls-btn-outline ls-btn-sm"
                                onClick={() => handleDeleteUpload(u)}
                                style={{ color: '#ef4444', borderColor: '#fecaca' }}
                              >
                                <i className="ri-delete-bin-line" /> Remove
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Official Jurisdiction Coat of Arms Banner (Steps 2, 3, and 4 only) */}
      {step !== 1 && (
        <JurisdictionEmblemBanner
          country={isLocked ? election?.country : country}
          style={{ marginTop: '24px' }}
        />
      )}

      {/* Side-by-Side Adjudication Modal */}
      {adjudicatingVote && (
        <AdjudicationModal
          electionId={election.id}
          voteItem={adjudicatingVote}
          parties={activeParties}
          votingRule={election.votingRule || 'PLURALITY'}
          maxSelections={election.maxSelections || 1}
          onClose={() => !isAdjudicating && setAdjudicatingVote(null)}
          onAdjudicate={handleAdjudicateSubmit}
          isSubmitting={isAdjudicating}
        />
      )}

      {/* Party Color & Logo Popup Modal */}
      {editingPartyIdx !== null && parties[editingPartyIdx] && (
        <PartyBrandingModal
          party={parties[editingPartyIdx]}
          partyIndex={editingPartyIdx}
          onClose={() => setEditingPartyIdx(null)}
          onSave={({ colorHex, logoUrl }) => {
            setParties((prev) =>
              prev.map((item, i) =>
                i === editingPartyIdx ? { ...item, colorHex, logoUrl } : item
              )
            );
          }}
        />
      )}

      {/* Simple File Preview Modal for Audit Table */}
      {previewUpload && (
        <div
          className="ls-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewUpload(null);
          }}
        >
          <div className="ls-modal" style={{ maxWidth: '780px', width: '94vw' }}>
            <div className="ls-modal-header">
              <div className="ls-modal-title">
                <i className="ri-file-search-line" />
                <span>{previewUpload.originalFilename}</span>
              </div>
              <button
                type="button"
                className="ls-modal-close-btn"
                onClick={() => setPreviewUpload(null)}
                aria-label="Close preview"
              >
                <i className="ri-close-line" />
              </button>
            </div>
            <div className="ls-modal-body">
              <div style={{ marginBottom: '12px', fontSize: '12.5px', color: '#475569' }}>
                <strong>SHA-256:</strong> <code className="ls-mono-chip">{previewUpload.sha256Hash}</code>
              </div>

              {previewUpload.fileFormat === 'png' && (
                <div style={{ textAlign: 'center', backgroundColor: '#f8fafc', padding: '12px', borderRadius: '8px' }}>
                  <img
                    src={`/api/v1/ballots/${election.id}/uploads/${previewUpload.id}/file`}
                    alt={previewUpload.originalFilename}
                    style={{ maxWidth: '100%', maxHeight: '420px', borderRadius: '6px' }}
                  />
                </div>
              )}

              {previewUpload.fileFormat === 'pdf' && (
                <iframe
                  src={`/api/v1/ballots/${election.id}/uploads/${previewUpload.id}/file`}
                  title={previewUpload.originalFilename}
                  style={{ width: '100%', height: '420px', border: '1px solid #e2e8f0', borderRadius: '8px' }}
                />
              )}

              {previewUpload.rawExtractedText && (
                <div style={{ marginTop: '12px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>
                    Extracted Text / Raw Content:
                  </div>
                  <pre
                    style={{
                      margin: 0,
                      padding: '12px',
                      borderRadius: '8px',
                      backgroundColor: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                      fontFamily: 'var(--ls-font-mono)',
                      maxHeight: '220px',
                      overflow: 'auto',
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {previewUpload.rawExtractedText}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Certify & Close Confirmation Modal */}
      {showCertifyModal &&
        isLocked &&
        createPortal(
          <div
            className="ls-modal-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="certify-close-modal-title"
            style={{
              backgroundColor: 'rgba(15, 23, 42, 0.28)',
              backdropFilter: 'blur(3px)',
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget && !isCertifying) setShowCertifyModal(false);
            }}
          >
            <div className="ls-modal" style={{ maxWidth: '490px', width: '94vw' }}>
              <div className="ls-modal-header">
                <h3 id="certify-close-modal-title" className="ls-modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <i className="ri-shield-check-line" style={{ color: '#059669' }} />
                  <span>Certify &amp; Close Election</span>
                </h3>
                <button
                  type="button"
                  className="ls-modal-close-btn"
                  onClick={() => !isCertifying && setShowCertifyModal(false)}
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
                    {election.title}
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#475569', marginBottom: '8px' }}>
                    {election.country} &rsaquo; {election.stateRegion} &rsaquo; {election.district}
                  </div>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', fontSize: '12px', color: '#64748b' }}>
                    <span className="ls-mono-chip" style={{ fontSize: '11px' }}>{election.electionCode}</span>
                    <span>&bull;</span>
                    <span><strong>{summary.totalBallotsCast}</strong> Ballots Cast</span>
                    <span>&bull;</span>
                    <span><strong>{summary.validVotes}</strong> Valid Votes</span>
                  </div>
                </div>
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    backgroundColor: '#ecfdf5',
                    border: '1px solid #a7f3d0',
                    color: '#065f46',
                    fontSize: '13px',
                    lineHeight: 1.5,
                  }}
                >
                  <strong>Permanent Certification Effects:</strong>
                  <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
                    <li>Locks election against all further uploads, removals, and adjudications.</li>
                    <li>Records an immutable certification entry in Administrator Audit Logs.</li>
                    <li>Stamps exported tally PDFs as <strong>CERTIFIED FINAL</strong>.</li>
                  </ul>
                </div>
              </div>
              <div className="ls-modal-footer">
                <button
                  type="button"
                  className="ls-btn ls-btn-outline ls-btn-sm"
                  onClick={() => setShowCertifyModal(false)}
                  disabled={isCertifying}
                  style={{ borderRadius: '9999px' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ls-btn ls-btn-primary ls-btn-sm"
                  onClick={handleCertifyElection}
                  disabled={isCertifying}
                  style={{ borderRadius: '9999px', backgroundColor: '#059669', borderColor: '#059669' }}
                >
                  {isCertifying ? (
                    <>
                      <i className="ri-loader-4-line ri-spin" /> Certifying...
                    </>
                  ) : (
                    <>
                      <i className="ri-shield-check-fill" /> Confirm &amp; Certify Final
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
