import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { prisma } from '../src/config/db.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { BallotService } from '../src/modules/ballots/ballot.service.js';
import { computeInstantRunoffTally } from '../src/modules/ballots/irv.engine.js';

describe('Ranked-Choice Voting (Instant-Runoff) Mode', () => {
  let irvElectionId = null;
  let adminUser = null;
  let authHeader = '';

  beforeAll(async () => {
    await prisma.$connect();

    const uniq = Date.now();
    const hashedPassword = await bcrypt.hash('IrvAdmin123!', 10);
    adminUser = await prisma.user.create({
      data: {
        username: `irv_admin_${uniq}`,
        email: `irv_admin_${uniq}@test.local`,
        password: hashedPassword,
        fullName: 'IRV Test Admin',
        role: 'admin',
      },
    });
    const login = await AuthService.login({
      role: 'admin',
      identifier: adminUser.username,
      password: 'IrvAdmin123!',
    });
    authHeader = `Bearer ${login.token}`;
  });

  afterAll(async () => {
    if (irvElectionId) {
      await prisma.ballotElection.delete({ where: { id: irvElectionId } }).catch(() => {});
    }
    if (adminUser?.id) {
      await prisma.user.delete({ where: { id: adminUser.id } }).catch(() => {});
    }
  });

  it('computes instant-runoff elimination, vote transfers, and exhausted ballots accurately', () => {
    const parties = [
      { id: 1, name: 'Alpha Party', shortCode: 'ALP', colorHex: '#2563eb', displayOrder: 1 },
      { id: 2, name: 'Beta Party', shortCode: 'BET', colorHex: '#16a34a', displayOrder: 2 },
      { id: 3, name: 'Gamma Party', shortCode: 'GAM', colorHex: '#d97706', displayOrder: 3 },
    ];

    // 10 ballots total:
    // Round 1: Alpha = 4, Beta = 3, Gamma = 3? Wait -> make Gamma lowest = 2, Beta = 4, Alpha = 4 -> tie or 4, 3, 2 (9 ballots)
    // Better: 10 ballots -> Alpha=4, Beta=4, Gamma=2 -> Gamma eliminated -> both Gamma ballots transfer to Beta -> Beta wins 6 to 4!
    // Even clearer comeback: Alpha=4, Beta=3, Gamma=3 -> Wait: 11 ballots -> Alpha=5, Beta=4, Gamma=2 -> Gamma eliminated: 2 transfer to Beta -> Beta wins 6 to 5!
    const validVotes = [
      // 5 first-choice Alpha
      ...[1, 2, 3, 4, 5].map((i) => ({ id: i, partyId: 1, auditMetadata: { rankedPartyIds: [1] } })),
      // 4 first-choice Beta
      ...[6, 7, 8, 9].map((i) => ({ id: i, partyId: 2, auditMetadata: { rankedPartyIds: [2, 1] } })),
      // 2 first-choice Gamma (1 transfers to Beta, 1 exhausts? Wait -> if 2 transfer to Beta -> Beta wins 6-5; let's add 1 more Gamma->Beta & 1 Gamma exhausted = 12 ballots: Alpha=5, Beta=4, Gamma=3 -> Gamma eliminated: 2 -> Beta, 1 -> Exhausted -> Beta wins 6 to 5!)
      { id: 10, partyId: 3, auditMetadata: { rankedPartyIds: [3, 2] } },
      { id: 11, partyId: 3, auditMetadata: { rankedPartyIds: [3, 2] } },
      { id: 12, partyId: 3, auditMetadata: { rankedPartyIds: [3] } },
    ];

    const res = computeInstantRunoffTally(parties, validVotes);
    expect(res.totalValidBallots).toBe(12);
    expect(res.totalRounds).toBe(2);
    expect(res.winnerPartyId).toBe(2); // Beta wins despite trailing Alpha in Round 1!
    expect(res.exhaustedBallots).toBe(1);
    expect(res.isTie).toBe(false);

    const round1 = res.rounds[0];
    expect(round1.outcome).toBe('ELIMINATION');
    expect(round1.eliminatedPartyId).toBe(3);
    expect(round1.majorityThreshold).toBe(7); // floor(12/2)+1
    expect(round1.transfers).toHaveLength(2);
    expect(round1.transfers[0]).toMatchObject({ toPartyId: 2, count: 2 });
    expect(round1.transfers[1]).toMatchObject({ isExhausted: true, count: 1 });

    const round2 = res.rounds[1];
    expect(round2.outcome).toBe('MAJORITY_WINNER');
    expect(round2.activeBallots).toBe(11);
    expect(round2.majorityThreshold).toBe(6);
    expect(round2.standings[0]).toMatchObject({ partyId: 2, votes: 6, delta: 2, status: 'WINNER' });
    expect(round2.standings[1]).toMatchObject({ partyId: 1, votes: 5, delta: 0, status: 'RUNNER_UP' });
  });

  it('creates ranked-choice election, parses CSV ranks, adjudicates ranked ballot, and exports IRV breakdown', async () => {
    const created = await BallotService.createElection(
      {
        title: '2026 Melbourne Ranked-Choice Election',
        electionDate: '2026-11-10',
        country: 'Australia',
        stateRegion: 'Victoria',
        district: 'Melbourne',
        votingRule: 'RANKED_CHOICE',
        maxSelections: 3,
        zeroKnowledgeEnabled: true,
        parties: [
          { name: 'Australian Labor Party', shortCode: 'ALP', candidateName: 'Candidate A', colorHex: '#dc2626' },
          { name: 'Liberal Party', shortCode: 'LIB', candidateName: 'Candidate B', colorHex: '#2563eb' },
          { name: 'Australian Greens', shortCode: 'GRN', candidateName: 'Candidate C', colorHex: '#16a34a' },
        ],
      },
      adminUser
    );

    expect(created.votingRule).toBe('RANKED_CHOICE');
    expect(created.maxSelections).toBe(3);
    irvElectionId = created.id;

    // CSV & PDF templates reflect ranked-choice rules
    const csvTpl = await BallotService.generateTemplate(irvElectionId, 'csv');
    expect(csvTpl.buffer.toString('utf8')).toContain('ballot_id,rank_1,rank_2,rank_3');

    const pdfTpl = await BallotService.generateTemplate(irvElectionId, 'pdf');
    expect(pdfTpl.buffer.slice(0, 4).toString()).toBe('%PDF');

    // Upload CSV batch:
    // ALP gets 3 first-choice, LIB gets 2 first-choice, GRN gets 1 + 1 needs adjudication -> after adjudicating to GRN->LIB, LIB wins!
    const csvContent = [
      'ballot_id,rank_1,rank_2,rank_3',
      'B1,ALP,,',
      'B2,ALP,,',
      'B3,ALP,,',
      'B4,LIB,ALP,',
      'B5,LIB,ALP,',
      'B6,GRN,LIB,',
      'B7,UNKNOWN_PARTY,LIB,',
      'B8,,,',
    ].join('\n');

    const uploadRes = await request(app)
      .post(`/api/v1/ballots/${irvElectionId}/upload`)
      .set('Authorization', authHeader)
      .attach('ballots', Buffer.from(csvContent, 'utf8'), {
        filename: 'irv_batch.csv',
        contentType: 'text/csv',
      });

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.data.summary.totalBallotsCast).toBe(8);
    expect(uploadRes.body.data.summary.undervotes).toBe(1);
    expect(uploadRes.body.data.summary.pendingAdjudication).toBe(1);

    const flagged = uploadRes.body.data.reviewQueue[0];
    const grnParty = created.parties.find((p) => p.shortCode === 'GRN');
    const libParty = created.parties.find((p) => p.shortCode === 'LIB');

    // Adjudicate flagged ballot as GRN 1st, LIB 2nd -> GRN=2, LIB=2, ALP=3 -> lowest eliminated (tie broken deterministically)
    // Assign [LIB, GRN] so Round 1: ALP=3, LIB=3, GRN=1 -> GRN eliminated -> 1 transfers to LIB -> LIB wins 4 to 3!
    const adjRes = await request(app)
      .patch(`/api/v1/ballots/${irvElectionId}/votes/${flagged.id}/adjudicate`)
      .set('Authorization', authHeader)
      .send({
        action: 'ASSIGN_RANKED_PREFERENCES',
        rankedPartyIds: [libParty.id, grnParty.id],
        notes: 'Verified numbered 1 LIB, 2 GRN',
      });

    expect(adjRes.status).toBe(200);
    const { summary, partyTally } = adjRes.body.data;
    expect(summary.pendingAdjudication).toBe(0);
    expect(summary.irv.totalRounds).toBe(2);
    expect(summary.irv.winnerPartyId).toBe(libParty.id);
    expect(summary.leadingPartyId).toBe(libParty.id);
    expect(partyTally[0].shortCode).toBe('LIB');
    expect(partyTally[0].isIrvWinner).toBe(true);
    expect(partyTally[0].votes).toBe(4);
    expect(partyTally[0].firstChoiceVotes).toBe(3);

    // Export CSV includes Round-by-Round IRV breakdown
    const csvExport = await BallotService.exportTallyReport(irvElectionId, 'csv');
    const csvText = csvExport.buffer.toString('utf8');
    expect(csvText).toContain('Ranked-Choice (Instant-Runoff)');
    expect(csvText).toContain('INSTANT-RUNOFF ROUND-BY-ROUND ELIMINATION & VOTE TRANSFERS');

    // Publish and inspect public read-only IRV results
    const pubPatch = await request(app)
      .patch(`/api/v1/ballots/${irvElectionId}/publish`)
      .set('Authorization', authHeader)
      .send({ publish: true });
    expect(pubPatch.status).toBe(200);

    const pubGet = await request(app).get(`/api/v1/ballots/public/${created.electionCode}`);
    expect(pubGet.status).toBe(200);
    expect(pubGet.body.data.election.votingRule).toBe('RANKED_CHOICE');
    expect(pubGet.body.data.summary.irv.rounds).toHaveLength(2);
  });
});
