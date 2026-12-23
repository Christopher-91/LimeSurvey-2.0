import React, { useState } from 'react';

/**
 * Visual Round-by-Round Instant-Runoff (Ranked-Choice) Elimination & Vote Transfer Breakdown.
 * Shared across Admin Step 4 Tallies & Results and Public Read-Only Election Results.
 */
export const InstantRunoffBreakdown = ({ irv, isOfficial = true }) => {
  const [selectedRound, setSelectedRound] = useState('all'); // 'all' | number

  if (!irv || !Array.isArray(irv.rounds) || irv.rounds.length === 0) {
    return (
      <div className="ls-card">
        <div className="ls-card-header">
          <div>
            <h2 className="ls-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <i className="ri-flow-chart" style={{ color: '#6d28d9' }} />
              <span>Instant-Runoff Round-by-Round Breakdown</span>
            </h2>
            <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
              Upload ranked ballots to view automatic elimination rounds and vote transfers.
            </p>
          </div>
        </div>
        <div className="ls-empty-state" style={{ padding: '28px 16px' }}>
          <i className="ri-list-ordered ls-empty-icon" />
          <p>No valid ranked ballots tabulated yet.</p>
        </div>
      </div>
    );
  }

  const visibleRounds =
    selectedRound === 'all'
      ? irv.rounds
      : irv.rounds.filter((r) => r.roundNumber === Number(selectedRound));

  return (
    <div className="ls-card">
      <div className="ls-card-header" style={{ flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 className="ls-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <i className="ri-flow-chart" style={{ color: '#6d28d9' }} />
            <span>Instant-Runoff Round-by-Round Elimination &amp; Transfers</span>
          </h2>
          <p style={{ fontSize: '13px', color: '#64748b', margin: '2px 0 0 0' }}>
            {isOfficial
              ? 'Automatic runoff progression eliminating lowest-ranked candidates until a >50% majority is reached.'
              : 'Preliminary runoff calculation — finalize pending adjudications for official round results.'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span className="ls-badge ls-badge-secondary" style={{ textTransform: 'none' }}>
            {irv.totalRounds} Round{irv.totalRounds === 1 ? '' : 's'}
          </span>
          <span className="ls-badge ls-badge-secondary" style={{ textTransform: 'none' }}>
            Exhausted: {irv.exhaustedBallots}
          </span>
        </div>
      </div>

      {/* Round Filter Bar */}
      {irv.rounds.length > 1 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexWrap: 'wrap',
            marginBottom: '18px',
          }}
        >
          <button
            type="button"
            className={`ls-filter-pill ${selectedRound === 'all' ? 'active' : ''}`}
            onClick={() => setSelectedRound('all')}
          >
            All Rounds ({irv.rounds.length})
          </button>
          {irv.rounds.map((r) => (
            <button
              key={r.roundNumber}
              type="button"
              className={`ls-filter-pill ${Number(selectedRound) === r.roundNumber ? 'active' : ''}`}
              onClick={() => setSelectedRound(r.roundNumber)}
            >
              Round {r.roundNumber}
              {r.winnerPartyId ? ' ★' : ''}
            </button>
          ))}
        </div>
      )}

      {/* Round Cards Timeline */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {visibleRounds.map((round) => {
          const isWinRound = round.outcome === 'MAJORITY_WINNER' || round.outcome === 'SOLE_SURVIVOR';
          const isTieRound = round.outcome === 'TIE';

          return (
            <div
              key={round.roundNumber}
              style={{
                padding: '16px 18px',
                borderRadius: '12px',
                border: isWinRound ? '1.5px solid #10b981' : '1px solid #e2e8f0',
                backgroundColor: isWinRound ? '#f0fdf4' : '#f8fafc',
              }}
            >
              {/* Round Header */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  marginBottom: '14px',
                  paddingBottom: '10px',
                  borderBottom: '1px solid rgba(15, 23, 42, 0.08)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      padding: '4px 11px',
                      borderRadius: '9999px',
                      backgroundColor: isWinRound ? '#059669' : '#6d28d9',
                      color: '#ffffff',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    Round {round.roundNumber}
                  </span>
                  <span style={{ fontSize: '13px', color: '#334155' }}>
                    <strong>{round.activeBallots}</strong> continuing ballots &bull; Majority threshold:{' '}
                    <strong>{round.majorityThreshold}</strong> (&gt;50%)
                  </span>
                  {round.exhaustedBallots > 0 && (
                    <span style={{ fontSize: '12px', color: '#64748b' }}>
                      &bull; {round.exhaustedBallots} exhausted
                    </span>
                  )}
                </div>

                {isWinRound && (
                  <span className="ls-badge ls-badge-success" style={{ textTransform: 'none' }}>
                    <i className="ri-trophy-line" />{' '}
                    {round.outcome === 'SOLE_SURVIVOR' ? 'Final Survivor Declared Winner' : 'Majority (>50%) Reached'}
                  </span>
                )}
                {round.outcome === 'ELIMINATION' && (
                  <span
                    className="ls-badge"
                    style={{
                      backgroundColor: '#fef3c7',
                      color: '#92400e',
                      border: '1px solid #fde68a',
                      textTransform: 'none',
                    }}
                  >
                    <i className="ri-scissors-cut-line" /> Eliminated: {round.eliminatedPartyName}
                  </span>
                )}
                {isTieRound && (
                  <span
                    className="ls-badge"
                    style={{
                      backgroundColor: '#fee2e2',
                      color: '#991b1b',
                      border: '1px solid #fecaca',
                      textTransform: 'none',
                    }}
                  >
                    Final Round Tie
                  </span>
                )}
              </div>

              {/* Candidate Vote Bars with 50% Majority Marker */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {round.standings.map((st) => {
                  const isElim = st.status === 'ELIMINATED';
                  const isWinner = st.status === 'WINNER';
                  return (
                    <div
                      key={st.partyId}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '10px',
                        backgroundColor: '#ffffff',
                        border: isWinner
                          ? '1.5px solid #10b981'
                          : isElim
                          ? '1px dashed #fca5a5'
                          : '1px solid #e2e8f0',
                        opacity: isElim ? 0.92 : 1,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '8px',
                          marginBottom: '6px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              width: '10px',
                              height: '10px',
                              borderRadius: '50%',
                              backgroundColor: st.colorHex,
                              flexShrink: 0,
                            }}
                          />
                          <span
                            style={{
                              fontWeight: 600,
                              fontSize: '14px',
                              color: isElim ? '#64748b' : '#0f172a',
                              textDecoration: isElim ? 'line-through' : 'none',
                            }}
                          >
                            {st.name}
                          </span>
                          {st.shortCode && (
                            <span className="ls-mono-chip" style={{ fontSize: '10.5px' }}>
                              {st.shortCode}
                            </span>
                          )}
                          {isWinner && (
                            <span className="ls-badge ls-badge-success" style={{ fontSize: '10.5px', textTransform: 'none' }}>
                              Winner
                            </span>
                          )}
                          {isElim && (
                            <span
                              className="ls-badge"
                              style={{
                                backgroundColor: '#fef2f2',
                                color: '#991b1b',
                                border: '1px solid #fecaca',
                                fontSize: '10.5px',
                                textTransform: 'none',
                              }}
                            >
                              Eliminated
                            </span>
                          )}
                          {st.delta > 0 && (
                            <span
                              className="ls-badge"
                              style={{
                                backgroundColor: '#ecfdf5',
                                color: '#065f46',
                                border: '1px solid #a7f3d0',
                                fontSize: '10.5px',
                                textTransform: 'none',
                              }}
                            >
                              +{st.delta} transferred
                            </span>
                          )}
                        </div>

                        <div style={{ fontSize: '13.5px', fontWeight: 700, color: '#0f172a' }}>
                          {st.votes}{' '}
                          <span style={{ fontWeight: 500, color: '#64748b', fontFamily: 'var(--ls-font-mono)' }}>
                            ({st.percentage.toFixed(2)}%)
                          </span>
                        </div>
                      </div>

                      {/* Progress track with 50% majority line */}
                      <div
                        style={{
                          position: 'relative',
                          width: '100%',
                          height: '9px',
                          borderRadius: '9999px',
                          backgroundColor: '#f1f5f9',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${Math.min(100, st.percentage)}%`,
                            height: '100%',
                            borderRadius: '9999px',
                            backgroundColor: isElim ? '#cbd5e1' : st.colorHex,
                            transition: 'width 0.35s ease',
                          }}
                        />
                        <div
                          title="50% Majority Threshold"
                          style={{
                            position: 'absolute',
                            left: '50%',
                            top: 0,
                            bottom: 0,
                            width: '1.5px',
                            backgroundColor: 'rgba(15, 23, 42, 0.35)',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Vote Transfer Breakdown Box */}
              {round.transfers && round.transfers.length > 0 && (
                <div
                  style={{
                    marginTop: '12px',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    backgroundColor: '#ffffff',
                    border: '1px solid #fde68a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '10px',
                  }}
                >
                  <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#92400e', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <i className="ri-arrow-right-circle-line" style={{ fontSize: '15px' }} />
                    <span>Ballot Transfers to Round {round.roundNumber + 1}:</span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {round.transfers.map((t, tIdx) => (
                      <span
                        key={tIdx}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '4px 10px',
                          borderRadius: '9999px',
                          fontSize: '12px',
                          fontWeight: 600,
                          backgroundColor: t.isExhausted ? '#f1f5f9' : '#f5f3ff',
                          color: t.isExhausted ? '#475569' : '#0f172a',
                          border: `1px solid ${t.isExhausted ? '#cbd5e1' : '#ddd6fe'}`,
                        }}
                      >
                        <span
                          style={{
                            width: '7px',
                            height: '7px',
                            borderRadius: '50%',
                            backgroundColor: t.toColorHex,
                          }}
                        />
                        <span>+{t.count}</span>
                        <span>&rarr;</span>
                        <span>{t.toPartyName}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
