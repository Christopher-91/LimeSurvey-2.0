/**
 * Instant-Runoff Voting (Ranked-Choice) Tabulation Engine
 * Computes round-by-round elimination, vote transfers, exhausted ballots, and majority winner.
 */

/**
 * Computes round-by-round Instant-Runoff Voting tallies.
 * @param {Array} parties - Locked BallotParty records sorted by displayOrder
 * @param {Array} validVotes - Counted/Adjudicated valid BallotVote rows
 */
export function computeInstantRunoffTally(parties = [], validVotes = []) {
  const partyById = new Map(parties.map((p) => [p.id, p]));
  const validPartyIdSet = new Set(parties.map((p) => p.id));

  // Normalize each valid ballot into a deduplicated preference chain of valid party IDs
  const ballots = validVotes
    .map((v) => {
      const rawPrefs = Array.isArray(v.auditMetadata?.rankedPartyIds)
        ? v.auditMetadata.rankedPartyIds
        : v.partyId
        ? [v.partyId]
        : [];
      const prefs = [];
      const seen = new Set();
      for (const idCandidate of rawPrefs) {
        const pid = Number(idCandidate);
        if (validPartyIdSet.has(pid) && !seen.has(pid)) {
          seen.add(pid);
          prefs.push(pid);
        }
      }
      return { voteId: v.id, prefs };
    })
    .filter((b) => b.prefs.length > 0);

  if (parties.length === 0 || ballots.length === 0) {
    return {
      totalValidBallots: ballots.length,
      totalRounds: 0,
      exhaustedBallots: 0,
      winnerPartyId: null,
      isTie: false,
      rounds: [],
      eliminatedInRoundMap: new Map(),
      finalStandingMap: new Map(),
    };
  }

  const activeIds = new Set(parties.map((p) => p.id));
  const eliminatedInRoundMap = new Map(); // partyId -> roundNumber
  const rounds = [];
  let prevCounts = new Map(parties.map((p) => [p.id, 0]));
  let winnerPartyId = null;
  let isTie = false;
  let cumulativeExhausted = 0;

  const maxRounds = Math.max(1, parties.length);
  for (let roundNum = 1; roundNum <= maxRounds; roundNum++) {
    const counts = new Map();
    for (const pid of activeIds) counts.set(pid, 0);

    let activeTotal = 0;
    let roundExhausted = 0;
    const assignedBallotsByParty = new Map();
    for (const pid of activeIds) assignedBallotsByParty.set(pid, []);

    for (const ballot of ballots) {
      const topActivePid = ballot.prefs.find((pid) => activeIds.has(pid));
      if (topActivePid !== undefined) {
        counts.set(topActivePid, (counts.get(topActivePid) || 0) + 1);
        assignedBallotsByParty.get(topActivePid).push(ballot);
        activeTotal += 1;
      } else {
        roundExhausted += 1;
      }
    }

    const newlyExhausted = Math.max(0, roundExhausted - cumulativeExhausted);
    cumulativeExhausted = roundExhausted;
    const majorityThreshold = activeTotal > 0 ? Math.floor(activeTotal / 2) + 1 : 0;

    // Sort active parties by votes desc, tie-breaking deterministically by displayOrder asc
    const activeEntries = Array.from(activeIds)
      .map((pid) => {
        const party = partyById.get(pid);
        const votes = counts.get(pid) || 0;
        const prevVotes = prevCounts.get(pid) || 0;
        return {
          partyId: pid,
          name: party.name,
          shortCode: party.shortCode,
          candidateName: party.candidateName,
          colorHex: party.colorHex || '#4f46e5',
          logoUrl: party.logoUrl || null,
          displayOrder: party.displayOrder,
          votes,
          delta: roundNum === 1 ? 0 : votes - prevVotes,
          percentage: activeTotal > 0 ? Number(((votes / activeTotal) * 100).toFixed(2)) : 0,
        };
      })
      .sort((a, b) => {
        if (b.votes !== a.votes) return b.votes - a.votes;
        return a.displayOrder - b.displayOrder;
      });

    if (activeTotal === 0) {
      break;
    }

    const leader = activeEntries[0];
    const hasSoleSurvivor = activeEntries.length === 1;
    const hasMajority = leader && leader.votes >= majorityThreshold;
    const isFinalTie =
      !hasMajority &&
      activeEntries.length === 2 &&
      activeEntries[0].votes === activeEntries[1].votes;

    if (hasMajority || hasSoleSurvivor) {
      winnerPartyId = leader.partyId;
      rounds.push({
        roundNumber: roundNum,
        activeBallots: activeTotal,
        exhaustedBallots: cumulativeExhausted,
        newlyExhausted,
        majorityThreshold,
        outcome: hasSoleSurvivor ? 'SOLE_SURVIVOR' : 'MAJORITY_WINNER',
        winnerPartyId,
        eliminatedPartyId: null,
        transfers: [],
        standings: activeEntries.map((e) => ({
          ...e,
          status: e.partyId === winnerPartyId ? 'WINNER' : 'RUNNER_UP',
        })),
      });
      break;
    }

    if (isFinalTie) {
      isTie = true;
      rounds.push({
        roundNumber: roundNum,
        activeBallots: activeTotal,
        exhaustedBallots: cumulativeExhausted,
        newlyExhausted,
        majorityThreshold,
        outcome: 'TIE',
        winnerPartyId: null,
        eliminatedPartyId: null,
        transfers: [],
        standings: activeEntries.map((e) => ({
          ...e,
          status: 'TIED',
        })),
      });
      break;
    }

    // Determine lowest candidate to eliminate (deterministic tie-breaker: prior round lowest, then highest displayOrder)
    const minVotes = Math.min(...activeEntries.map((e) => e.votes));
    const lowestTied = activeEntries.filter((e) => e.votes === minVotes);
    lowestTied.sort((a, b) => {
      const prevDiff = (prevCounts.get(a.partyId) || 0) - (prevCounts.get(b.partyId) || 0);
      if (prevDiff !== 0) return prevDiff;
      return b.displayOrder - a.displayOrder;
    });

    const eliminatedParty = lowestTied[0];
    const eliminatedId = eliminatedParty.partyId;
    eliminatedInRoundMap.set(eliminatedId, roundNum);

    // Simulate removal of eliminatedId to track exact vote transfers
    const nextActiveIds = new Set(activeIds);
    nextActiveIds.delete(eliminatedId);

    const transferMap = new Map(); // toPartyId (or 'EXHAUSTED') -> count
    const eliminatedBallots = assignedBallotsByParty.get(eliminatedId) || [];
    for (const ballot of eliminatedBallots) {
      const nextChoice = ballot.prefs.find((pid) => nextActiveIds.has(pid));
      const key = nextChoice !== undefined ? nextChoice : 'EXHAUSTED';
      transferMap.set(key, (transferMap.get(key) || 0) + 1);
    }

    const transfers = Array.from(transferMap.entries())
      .map(([targetKey, count]) => {
        if (targetKey === 'EXHAUSTED') {
          return {
            fromPartyId: eliminatedId,
            fromPartyName: eliminatedParty.name,
            fromColorHex: eliminatedParty.colorHex,
            toPartyId: null,
            toPartyName: 'Exhausted Ballots',
            toShortCode: 'EXH',
            toColorHex: '#94a3b8',
            count,
            isExhausted: true,
          };
        }
        const targetParty = partyById.get(Number(targetKey));
        return {
          fromPartyId: eliminatedId,
          fromPartyName: eliminatedParty.name,
          fromColorHex: eliminatedParty.colorHex,
          toPartyId: targetParty.id,
          toPartyName: targetParty.name,
          toShortCode: targetParty.shortCode || null,
          toColorHex: targetParty.colorHex || '#4f46e5',
          count,
          isExhausted: false,
        };
      })
      .sort((a, b) => {
        if (a.isExhausted !== b.isExhausted) return a.isExhausted ? 1 : -1;
        return b.count - a.count;
      });

    rounds.push({
      roundNumber: roundNum,
      activeBallots: activeTotal,
      exhaustedBallots: cumulativeExhausted,
      newlyExhausted,
      majorityThreshold,
      outcome: 'ELIMINATION',
      winnerPartyId: null,
      eliminatedPartyId: eliminatedId,
      eliminatedPartyName: eliminatedParty.name,
      eliminatedPartyColor: eliminatedParty.colorHex,
      transfers,
      standings: activeEntries.map((e, idx) => ({
        ...e,
        status:
          e.partyId === eliminatedId
            ? 'ELIMINATED'
            : idx === 0
            ? 'LEADING'
            : 'ACTIVE',
      })),
    });

    prevCounts = counts;
    activeIds.delete(eliminatedId);
  }

  // Final standing summary per party (final round votes & percentage for surviving, elimination round votes otherwise)
  const lastRound = rounds[rounds.length - 1];
  const finalStandingMap = new Map();
  if (lastRound) {
    for (const s of lastRound.standings) {
      finalStandingMap.set(s.partyId, {
        finalVotes: s.votes,
        finalPercentage: s.percentage,
        eliminatedInRound: eliminatedInRoundMap.get(s.partyId) || null,
        isWinner: s.partyId === winnerPartyId,
      });
    }
  }
  for (const r of rounds) {
    for (const s of r.standings) {
      if (!finalStandingMap.has(s.partyId) && s.status === 'ELIMINATED') {
        finalStandingMap.set(s.partyId, {
          finalVotes: s.votes,
          finalPercentage: s.percentage,
          eliminatedInRound: r.roundNumber,
          isWinner: false,
        });
      }
    }
  }

  return {
    totalValidBallots: ballots.length,
    totalRounds: rounds.length,
    exhaustedBallots: cumulativeExhausted,
    winnerPartyId,
    isTie,
    rounds,
    eliminatedInRoundMap,
    finalStandingMap,
  };
}
