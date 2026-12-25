import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { prisma } from '../../config/db.js';
import { AuditService } from '../audit/audit.service.js';
import {
  parseCsvBallot,
  parsePdfBallot,
  parsePngBallot,
} from './ballot.parser.js';
import { computeInstantRunoffTally } from './irv.engine.js';
import { JURISDICTIONS_DATASET } from './jurisdictions.data.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_ROOT = path.resolve(__dirname, '../../../uploads/ballots');

function generateElectionCode(countryCode = 'XX') {
  const yr = new Date().getFullYear();
  const rnd = crypto.randomBytes(3).toString('hex').toUpperCase();
  const cc = String(countryCode || 'XX')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase();
  return `LS-${yr}-${cc || 'EL'}-${rnd}`;
}

function getCountryCode(countryName) {
  for (const reg of JURISDICTIONS_DATASET) {
    const found = reg.countries.find(
      (c) => c.name.toLowerCase() === String(countryName || '').toLowerCase()
    );
    if (found) return found.code;
  }
  return String(countryName || 'EL').slice(0, 2).toUpperCase();
}

function computeManifestDigest(electionCode, validVotes, uploads = []) {
  const sortedHashes = [...uploads]
    .sort((a, b) => a.id - b.id)
    .map((u) => `${u.sha256Hash}:${u.ballotsExtracted || 0}`)
    .join('|');
  return crypto
    .createHash('sha256')
    .update(`${electionCode}|${validVotes}|${sortedHashes}`)
    .digest('hex');
}

export class BallotService {
  static getJurisdictions() {
    return JURISDICTIONS_DATASET;
  }

  static async createElection(payload, adminUser = null) {
    const {
      title,
      electionDate,
      country,
      stateRegion,
      district,
      votingRule = 'PLURALITY',
      maxSelections = 1,
      zeroKnowledgeEnabled = false,
      parties = [],
    } = payload || {};

    if (!title || !String(title).trim()) {
      const err = new Error('Election title is required.');
      err.statusCode = 400;
      throw err;
    }
    if (!country || !stateRegion || !district) {
      const err = new Error('Complete jurisdiction (Country, State/Region, and District) is required.');
      err.statusCode = 400;
      throw err;
    }
    if (!Array.isArray(parties) || parties.length < 2) {
      const err = new Error('At least 2 official competing parties are required.');
      err.statusCode = 400;
      throw err;
    }

    const validParties = parties
      .map((p, idx) => ({
        name: String(p.name || '').trim(),
        shortCode: p.shortCode ? String(p.shortCode).trim().toUpperCase().slice(0, 32) : null,
        candidateName: p.candidateName ? String(p.candidateName).trim().slice(0, 192) : null,
        colorHex: p.colorHex ? String(p.colorHex).trim().slice(0, 16) : '#4f46e5',
        logoUrl: p.logoUrl ? String(p.logoUrl).trim() : null,
        displayOrder: typeof p.displayOrder === 'number' ? p.displayOrder : idx + 1,
      }))
      .filter((p) => p.name.length > 0);

    if (validParties.length < 2) {
      const err = new Error('At least 2 parties must have non-empty names.');
      err.statusCode = 400;
      throw err;
    }

    const normalizedRule =
      String(votingRule || 'PLURALITY').toUpperCase() === 'RANKED_CHOICE'
        ? 'RANKED_CHOICE'
        : 'PLURALITY';
    const parsedMaxSelections =
      normalizedRule === 'RANKED_CHOICE'
        ? Math.min(
            validParties.length,
            Math.max(2, parseInt(maxSelections, 10) || validParties.length)
          )
        : Math.max(1, parseInt(maxSelections, 10) || 1);
    const electionCode = generateElectionCode(getCountryCode(country));
    const parsedDate = electionDate ? new Date(electionDate) : null;

    const created = await prisma.$transaction(async (tx) => {
      const election = await tx.ballotElection.create({
        data: {
          title: String(title).trim(),
          electionDate: parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate : null,
          country: String(country).trim(),
          stateRegion: String(stateRegion).trim(),
          district: String(district).trim(),
          electionCode,
          votingRule: normalizedRule,
          maxSelections: parsedMaxSelections,
          zeroKnowledgeEnabled: Boolean(zeroKnowledgeEnabled),
          status: 'READY_FOR_UPLOAD',
          createdBy: adminUser?.id ? parseInt(adminUser.id, 10) : null,
          parties: {
            create: validParties,
          },
        },
        include: {
          parties: {
            orderBy: { displayOrder: 'asc' },
          },
        },
      });

      return election;
    });

    if (adminUser) {
      await AuditService.log({
        userId: adminUser.id,
        username: adminUser.username,
        email: adminUser.email,
        fullName: adminUser.fullName,
        action: 'BALLOT_ELECTION_LOCKED',
        details: {
          ballotElectionId: created.id,
          electionCode: created.electionCode,
          jurisdiction: `${created.country} > ${created.stateRegion} > ${created.district}`,
        },
      });
    }

    return created;
  }

  static async listElections() {
    const elections = await prisma.ballotElection.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        parties: {
          orderBy: { displayOrder: 'asc' },
        },
        creator: {
          select: { id: true, username: true, fullName: true },
        },
        _count: {
          select: { uploads: true, votes: true },
        },
      },
    });

    // Aggregate status counts per election using SQL
    const statusRows = await prisma.$queryRaw`
      SELECT
        ballot_election_id AS "electionId",
        COUNT(DISTINCT (ballot_upload_id::text || '-' || row_index::text))::int AS "ballotsCast",
        COUNT(*) FILTER (WHERE status IN ('COUNTED', 'ADJUDICATED_VALID'))::int AS "validVotes",
        COUNT(*) FILTER (WHERE status IN ('NEEDS_ADJUDICATION', 'OVERVOTE'))::int AS "needsReview",
        COUNT(*) FILTER (WHERE status = 'NEEDS_ADJUDICATION')::int AS "pendingAdjudication"
      FROM ballot_votes
      GROUP BY ballot_election_id
    `;

    const statsMap = new Map(statusRows.map((r) => [Number(r.electionId), r]));

    return elections.map((el) => {
      const s = statsMap.get(el.id) || {
        ballotsCast: 0,
        validVotes: 0,
        needsReview: 0,
        pendingAdjudication: 0,
      };
      return {
        ...el,
        summary: {
          uploadsCount: el._count?.uploads || 0,
          ballotsCast: Number(s.ballotsCast || 0),
          validVotes: Number(s.validVotes || 0),
          needsReview: Number(s.needsReview || 0),
          pendingAdjudication: Number(s.pendingAdjudication || 0),
        },
      };
    });
  }

  static async getElectionDetails(electionId) {
    const eId = parseInt(electionId, 10);
    if (isNaN(eId)) {
      const err = new Error('Invalid election ID.');
      err.statusCode = 400;
      throw err;
    }

    const election = await prisma.ballotElection.findUnique({
      where: { id: eId },
      include: {
        parties: { orderBy: { displayOrder: 'asc' } },
        uploads: { orderBy: { uploadedAt: 'desc' } },
        creator: { select: { id: true, username: true, fullName: true } },
      },
    });

    if (!election) {
      const err = new Error('Ballot election not found.');
      err.statusCode = 404;
      throw err;
    }

    // 1. Live SQL-aggregated party tally (GROUP BY party_id)
    const partyCountsRaw = await prisma.$queryRaw`
      SELECT
        party_id AS "partyId",
        COUNT(*)::int AS "votes"
      FROM ballot_votes
      WHERE ballot_election_id = ${eId}
        AND status IN ('COUNTED', 'ADJUDICATED_VALID')
        AND party_id IS NOT NULL
      GROUP BY party_id
    `;
    const partyCountMap = new Map(
      partyCountsRaw.map((row) => [Number(row.partyId), Number(row.votes)])
    );

    // 2. Ballot-level status summary via SQL
    const summaryRaw = await prisma.$queryRaw`
      SELECT
        COUNT(DISTINCT (ballot_upload_id::text || '-' || row_index::text))::int AS "totalBallotsCast",
        COUNT(*) FILTER (WHERE status IN ('COUNTED', 'ADJUDICATED_VALID'))::int AS "validVotes",
        COUNT(DISTINCT (ballot_upload_id::text || '-' || row_index::text)) FILTER (WHERE status = 'UNDERVOTE')::int AS "undervotes",
        COUNT(DISTINCT (ballot_upload_id::text || '-' || row_index::text)) FILTER (WHERE status = 'OVERVOTE')::int AS "overvotes",
        COUNT(*) FILTER (WHERE status = 'NEEDS_ADJUDICATION')::int AS "pendingAdjudication"
      FROM ballot_votes
      WHERE ballot_election_id = ${eId}
    `;

    const summaryRow = summaryRaw[0] || {
      totalBallotsCast: 0,
      validVotes: 0,
      undervotes: 0,
      overvotes: 0,
      pendingAdjudication: 0,
    };

    const validVotesTotal = Number(summaryRow.validVotes || 0);
    const pendingAdjudication = Number(summaryRow.pendingAdjudication || 0);
    const votingRule = election.votingRule || 'PLURALITY';

    // 3. Fetch all votes to build Upload Summaries, Adjudication Queue, and optional IRV rounds
    const allVotes = await prisma.ballotVote.findMany({
      where: { ballotElectionId: eId },
      orderBy: [{ createdAt: 'desc' }, { rowIndex: 'asc' }],
      include: {
        party: { select: { id: true, name: true, shortCode: true, colorHex: true } },
        upload: {
          select: {
            id: true,
            originalFilename: true,
            fileFormat: true,
            mimeType: true,
            sha256Hash: true,
            rawExtractedText: true,
            uploadedAt: true,
          },
        },
      },
    });

    const validVotesList = allVotes.filter(
      (v) => v.status === 'COUNTED' || v.status === 'ADJUDICATED_VALID'
    );

    const irvResult =
      votingRule === 'RANKED_CHOICE'
        ? computeInstantRunoffTally(election.parties, validVotesList)
        : null;

    const partyTally = election.parties
      .map((party) => {
        const firstChoiceVotes = partyCountMap.get(party.id) || 0;
        const firstChoicePct =
          validVotesTotal > 0
            ? Number(((firstChoiceVotes / validVotesTotal) * 100).toFixed(2))
            : 0;

        if (irvResult) {
          const fin = irvResult.finalStandingMap.get(party.id);
          const finalVotes = fin ? fin.finalVotes : firstChoiceVotes;
          const finalPercentage = fin ? fin.finalPercentage : firstChoicePct;
          return {
            partyId: party.id,
            name: party.name,
            shortCode: party.shortCode,
            candidateName: party.candidateName,
            colorHex: party.colorHex || '#4f46e5',
            logoUrl: party.logoUrl || null,
            displayOrder: party.displayOrder,
            firstChoiceVotes,
            firstChoicePercentage: firstChoicePct,
            votes: finalVotes,
            percentage: finalPercentage,
            eliminatedInRound: fin?.eliminatedInRound || null,
            isIrvWinner: Boolean(fin?.isWinner),
          };
        }

        return {
          partyId: party.id,
          name: party.name,
          shortCode: party.shortCode,
          candidateName: party.candidateName,
          colorHex: party.colorHex || '#4f46e5',
          logoUrl: party.logoUrl || null,
          displayOrder: party.displayOrder,
          firstChoiceVotes,
          firstChoicePercentage: firstChoicePct,
          votes: firstChoiceVotes,
          percentage: firstChoicePct,
          eliminatedInRound: null,
          isIrvWinner: false,
        };
      })
      .sort((a, b) => {
        if (irvResult) {
          if (a.isIrvWinner !== b.isIrvWinner) return a.isIrvWinner ? -1 : 1;
          const aElim = a.eliminatedInRound === null ? 9999 : a.eliminatedInRound;
          const bElim = b.eliminatedInRound === null ? 9999 : b.eliminatedInRound;
          if (bElim !== aElim) return bElim - aElim;
        }
        if (b.votes !== a.votes) return b.votes - a.votes;
        return a.displayOrder - b.displayOrder;
      });

    // Determine leading party only if tally has valid votes and zero pending adjudications
    let leadingPartyId = null;
    if (pendingAdjudication === 0 && validVotesTotal > 0 && partyTally.length > 0) {
      if (irvResult) {
        leadingPartyId = irvResult.isTie ? null : irvResult.winnerPartyId;
      } else {
        const top = partyTally[0];
        const second = partyTally[1];
        if (!second || top.votes > second.votes) {
          leadingPartyId = top.partyId;
        }
      }
    }

    const uploadVotesMap = new Map();
    for (const v of allVotes) {
      if (!uploadVotesMap.has(v.ballotUploadId)) uploadVotesMap.set(v.ballotUploadId, []);
      uploadVotesMap.get(v.ballotUploadId).push(v);
    }

    const uploadsWithStatus = election.uploads.map((u) => {
      const uVotes = uploadVotesMap.get(u.id) || [];
      const distinctBallots = new Set(uVotes.map((v) => v.rowIndex)).size;
      const needsAdjCount = uVotes.filter((v) => v.status === 'NEEDS_ADJUDICATION').length;
      const overvoteCount = uVotes.filter((v) => v.status === 'OVERVOTE').length;
      const undervoteCount = uVotes.filter((v) => v.status === 'UNDERVOTE').length;
      const validCount = uVotes.filter(
        (v) => v.status === 'COUNTED' || v.status === 'ADJUDICATED_VALID'
      ).length;

      let aggregateStatus = 'Counted';
      const hasWrongElectionMismatch = uVotes.some(
        (v) => v.auditMetadata?.wrongElectionMismatch || v.auditMetadata?.electionGuard?.mismatch
      );
      const guardVote = uVotes.find((v) => v.auditMetadata?.electionGuard)?.auditMetadata?.electionGuard;

      if (hasWrongElectionMismatch) aggregateStatus = 'Wrong Election';
      else if (needsAdjCount > 0) aggregateStatus = 'Needs Adjudication';
      else if (overvoteCount > 0 && validCount === 0) aggregateStatus = 'Overvote';
      else if (undervoteCount > 0 && validCount === 0) aggregateStatus = 'Undervote';
      else if (overvoteCount > 0 || undervoteCount > 0) aggregateStatus = 'Counted (Mixed)';

      return {
        ...u,
        ballotsExtracted: distinctBallots,
        validCount,
        undervoteCount,
        overvoteCount,
        needsAdjudicationCount: needsAdjCount,
        aggregateStatus,
        electionGuard: guardVote || null,
      };
    });

    // Adjudication Queue: NEEDS_ADJUDICATION or OVERVOTE items
    const reviewQueue = allVotes
      .filter((v) => v.status === 'NEEDS_ADJUDICATION' || v.status === 'OVERVOTE')
      .map((v) => ({
        id: v.id,
        ballotUploadId: v.ballotUploadId,
        rowIndex: v.rowIndex,
        status: v.status,
        extractionMethod: v.extractionMethod,
        confidenceScore: v.confidenceScore !== null ? Number(v.confidenceScore) : null,
        auditMetadata: v.auditMetadata,
        createdAt: v.createdAt,
        upload: v.upload,
      }));

    return {
      election: {
        id: election.id,
        title: election.title,
        electionDate: election.electionDate,
        country: election.country,
        stateRegion: election.stateRegion,
        district: election.district,
        electionCode: election.electionCode,
        votingRule,
        maxSelections: election.maxSelections,
        zeroKnowledgeEnabled: election.zeroKnowledgeEnabled,
        status: election.status,
        resultsPublished: Boolean(election.resultsPublished),
        certifiedAt: election.certifiedAt,
        certifiedBy: election.certifiedBy,
        createdAt: election.createdAt,
        creator: election.creator,
      },
      parties: election.parties,
      summary: {
        votingRule,
        totalBallotsCast: Number(summaryRow.totalBallotsCast || 0),
        validVotes: validVotesTotal,
        undervotes: Number(summaryRow.undervotes || 0),
        overvotes: Number(summaryRow.overvotes || 0),
        pendingAdjudication,
        isOfficial: pendingAdjudication === 0 && Number(summaryRow.totalBallotsCast || 0) > 0,
        leadingPartyId,
        manifestDigest: computeManifestDigest(
          election.electionCode,
          validVotesTotal,
          uploadsWithStatus
        ),
        irv: irvResult
          ? {
              totalValidBallots: irvResult.totalValidBallots,
              totalRounds: irvResult.totalRounds,
              exhaustedBallots: irvResult.exhaustedBallots,
              winnerPartyId: irvResult.winnerPartyId,
              isTie: irvResult.isTie,
              rounds: irvResult.rounds,
            }
          : null,
      },
      partyTally,
      uploads: uploadsWithStatus,
      reviewQueue,
    };
  }

  static async generateTemplate(electionId, format = 'csv') {
    const details = await this.getElectionDetails(electionId);
    const { election, parties } = details;
    const fmt = String(format || 'csv').toLowerCase();

    const isRanked = election.votingRule === 'RANKED_CHOICE';

    if (fmt === 'csv') {
      if (isRanked) {
        const rankCount = Math.min(parties.length, Math.max(2, election.maxSelections || parties.length));
        const headers = ['ballot_id', ...Array.from({ length: rankCount }, (_, i) => `rank_${i + 1}`)];
        const lines = [headers.join(',')];
        parties.forEach((_, idx) => {
          const rotated = Array.from({ length: rankCount }, (__, rIdx) => {
            const p = parties[(idx + rIdx) % parties.length];
            const val = p.shortCode || p.name;
            return `"${val.replace(/"/g, '""')}"`;
          });
          lines.push(`BALLOT-${String(idx + 1).padStart(3, '0')},${rotated.join(',')}`);
        });
        lines.push(`BALLOT-${String(parties.length + 1).padStart(3, '0')},${Array(rankCount).fill('""').join(',')}`);

        return {
          contentType: 'text/csv; charset=utf-8',
          filename: `${election.electionCode}_ranked_ballot_template.csv`,
          buffer: Buffer.from(lines.join('\n'), 'utf8'),
        };
      }

      const lines = ['ballot_id,selected_party'];
      parties.forEach((p, idx) => {
        const val = p.shortCode || p.name;
        lines.push(`BALLOT-${String(idx + 1).padStart(3, '0')},"${val.replace(/"/g, '""')}"`);
      });
      lines.push(`BALLOT-${String(parties.length + 1).padStart(3, '0')},""`);

      return {
        contentType: 'text/csv; charset=utf-8',
        filename: `${election.electionCode}_ballot_template.csv`,
        buffer: Buffer.from(lines.join('\n'), 'utf8'),
      };
    }

    if (fmt === 'pdf') {
      const qrBuffer = await QRCode.toBuffer(`LS-BALLOT:${election.electionCode}`, {
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 148,
        color: { dark: '#0f172a', light: '#ffffff' },
      });

      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));

      const buffer = await new Promise((resolve, reject) => {
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // Header bar with embedded machine-readable Election Code + QR Verification Guard
        doc.rect(50, 45, 495, 86).fill('#0f172a');
        doc
          .fillColor('#ffffff')
          .font('Helvetica-Bold')
          .fontSize(17)
          .text(isRanked ? 'OFFICIAL RANKED-CHOICE PAPER BALLOT' : 'OFFICIAL PAPER BALLOT', 66, 58, {
            width: 382,
          });
        doc
          .font('Helvetica')
          .fontSize(10)
          .fillColor('#cbd5e1')
          .text(
            `${election.country}  >  ${election.stateRegion}  >  ${election.district}`,
            66,
            82,
            { width: 382 }
          );
        doc
          .font('Courier-Bold')
          .fontSize(10.5)
          .fillColor('#a5b4fc')
          .text(`ELECTION-CODE: ${election.electionCode}`, 66, 102, { width: 382 });

        // QR Code Guard Badge (top-right inside header)
        doc.roundedRect(462, 50, 74, 76, 4).fill('#ffffff');
        doc.image(qrBuffer, 467, 53, { width: 64, height: 64 });
        doc
          .fillColor('#0f172a')
          .font('Helvetica-Bold')
          .fontSize(6.5)
          .text('QR GUARD', 462, 118, { width: 74, align: 'center' });

        // Title & Rules
        let y = 148;
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(15).text(election.title, 50, y);
        y += 22;

        const dateStr = election.electionDate
          ? new Date(election.electionDate).toISOString().split('T')[0]
          : 'Unscheduled';
        const ruleText = isRanked
          ? `Voting Rule: Ranked-Choice / Instant-Runoff (Rank up to ${election.maxSelections})`
          : `Selection Limit: Vote for at most ${election.maxSelections}`;
        doc
          .font('Helvetica')
          .fontSize(10)
          .fillColor('#475569')
          .text(
            `Election Date: ${dateStr}   |   ${ruleText}   |   Zero-Knowledge Audit: ${election.zeroKnowledgeEnabled ? 'Enabled' : 'Standard'}`,
            50,
            y
          );
        y += 22;

        doc
          .rect(50, y, 495, 28)
          .fill('#f8fafc')
          .stroke('#cbd5e1');
        doc
          .fillColor('#334155')
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .text(
            isRanked
              ? `INSTRUCTIONS: Number candidates in preference order (1. = 1st choice, 2. = 2nd choice, up to ${election.maxSelections}).`
              : `INSTRUCTIONS: Place an [X] inside one box (up to ${election.maxSelections}) to cast your vote. Leaving all blank records an Undervote.`,
            60,
            y + 9
          );
        y += 44;

        // Contest box
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f172a').text('OFFICIAL COMPETING PARTIES / CANDIDATES', 50, y);
        y += 18;

        parties.forEach((p, idx) => {
          if (y > 730) {
            doc.addPage();
            y = 55;
          }
          doc.rect(50, y, 495, 48).lineWidth(1).strokeColor('#cbd5e1').fillAndStroke('#ffffff', '#cbd5e1');
          // Color stripe
          doc.rect(50, y, 6, 48).fill(p.colorHex || '#4f46e5');
          // Checkbox or Rank square
          doc.rect(70, y + 14, 22, 20).lineWidth(1.5).stroke('#0f172a');
          doc
            .fillColor('#0f172a')
            .font('Helvetica-Bold')
            .fontSize(isRanked ? 9 : 12)
            .text(isRanked ? '#__' : '[   ]', 66, y + 18, { width: 30, align: 'center' });

          let textX = 104;
          if (p.logoUrl && /^data:image\/(png|jpeg|jpg);base64,/i.test(p.logoUrl)) {
            try {
              const base64Data = p.logoUrl.split(',')[1];
              const imgBuf = Buffer.from(base64Data, 'base64');
              doc.image(imgBuf, 102, y + 9, { fit: [30, 30], align: 'center', valign: 'center' });
              textX = 142;
            } catch {
              // Ignore malformed image data in PDF template
            }
          }

          const titleLabel = p.shortCode ? `${p.name} (${p.shortCode})` : p.name;
          doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(12).text(titleLabel, textX, y + 10);

          const subLabel = p.candidateName
            ? `Candidate: ${p.candidateName}`
            : `Official Choice #${idx + 1}`;
          doc.fillColor('#64748b').font('Helvetica').fontSize(9.5).text(subLabel, textX, y + 27);

          y += 58;
        });

        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor('#94a3b8')
          .text(
            `Generated by LimeSurvey Ballot Tabulation Module • Verification Code: ${election.electionCode}`,
            50,
            775,
            { align: 'center', width: 495 }
          );

        doc.end();
      });

      return {
        contentType: 'application/pdf',
        filename: `${election.electionCode}_official_ballot.pdf`,
        buffer,
      };
    }

    const err = new Error('Unsupported template format. Use csv or pdf.');
    err.statusCode = 400;
    throw err;
  }

  static async processUploads(electionId, files = [], adminUser = null) {
    const eId = parseInt(electionId, 10);
    if (isNaN(eId)) {
      const err = new Error('Invalid election ID.');
      err.statusCode = 400;
      throw err;
    }
    if (!Array.isArray(files) || files.length === 0) {
      const err = new Error('No ballot files were uploaded.');
      err.statusCode = 400;
      throw err;
    }

    const election = await prisma.ballotElection.findUnique({
      where: { id: eId },
      include: { parties: { orderBy: { displayOrder: 'asc' } } },
    });
    if (!election) {
      const err = new Error('Ballot election not found.');
      err.statusCode = 404;
      throw err;
    }
    if (election.status === 'CLOSED') {
      const err = new Error('This election is closed and no longer accepts ballot uploads.');
      err.statusCode = 400;
      throw err;
    }

    const electionUploadDir = path.join(UPLOADS_ROOT, String(eId));
    fs.mkdirSync(electionUploadDir, { recursive: true });

    const processedUploads = [];
    const rejectedDuplicates = [];
    const newlyFlaggedVotes = [];
    const wrongElectionWarnings = [];

    for (const file of files) {
      const ext = path.extname(file.originalname || '').toLowerCase().replace('.', '');
      if (!['csv', 'png', 'pdf'].includes(ext)) {
        const err = new Error(
          `Unsupported file format for "${file.originalname}". Allowed formats: .csv, .png, .pdf.`
        );
        err.statusCode = 400;
        throw err;
      }

      const sha256Hash = crypto.createHash('sha256').update(file.buffer).digest('hex');

      // Duplicate check against (ballot_election_id, sha256_hash)
      const existing = await prisma.ballotUpload.findUnique({
        where: {
          ballotElectionId_sha256Hash: {
            ballotElectionId: eId,
            sha256Hash,
          },
        },
      });

      if (existing) {
        rejectedDuplicates.push({
          filename: file.originalname,
          sha256Hash,
          existingUploadId: existing.id,
          reason: `Duplicate ballot file detected (SHA-256 ${sha256Hash.slice(0, 12)}... matches "${existing.originalFilename}"). Rejected to prevent double-counting.`,
        });
        continue;
      }

      // Persist physical file for adjudication previews
      const safeName = `${Date.now()}_${sha256Hash.slice(0, 10)}_${path
        .basename(file.originalname)
        .replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const storedPath = path.join(electionUploadDir, safeName);
      fs.writeFileSync(storedPath, file.buffer);

      // Format-specific extraction (with Wrong-Election Guard verification)
      const elVotingRule = election.votingRule || 'PLURALITY';
      let parsedResult;
      if (ext === 'csv') {
        parsedResult = await parseCsvBallot(
          file.buffer,
          election.parties,
          election.maxSelections,
          elVotingRule,
          election.electionCode
        );
      } else if (ext === 'pdf') {
        parsedResult = await parsePdfBallot(
          file.buffer,
          election.parties,
          election.maxSelections,
          elVotingRule,
          election.electionCode
        );
      } else {
        parsedResult = await parsePngBallot(
          file.buffer,
          election.parties,
          election.maxSelections,
          elVotingRule,
          election.electionCode
        );
      }

      try {
        const createdUpload = await prisma.$transaction(async (tx) => {
          const uploadRec = await tx.ballotUpload.create({
            data: {
              ballotElectionId: eId,
              originalFilename: file.originalname,
              storedFilename: safeName,
              fileFormat: ext,
              mimeType: file.mimetype || (ext === 'csv' ? 'text/csv' : ext === 'pdf' ? 'application/pdf' : 'image/png'),
              fileSize: file.size || file.buffer.length,
              sha256Hash,
              rawExtractedText: parsedResult.rawExtractedText || null,
            },
          });

          if (parsedResult.votes && parsedResult.votes.length > 0) {
            await tx.ballotVote.createMany({
              data: parsedResult.votes.map((v) => ({
                ballotElectionId: eId,
                ballotUploadId: uploadRec.id,
                rowIndex: v.rowIndex || 1,
                partyId: v.partyId || null,
                status: v.status,
                extractionMethod: v.extractionMethod,
                confidenceScore: v.confidenceScore !== undefined ? v.confidenceScore : null,
                auditMetadata: v.auditMetadata || {},
              })),
            });
          }

          return uploadRec;
        });

        processedUploads.push({
          upload: createdUpload,
          votesExtracted: parsedResult.votes.length,
        });

        const flagged = parsedResult.votes.filter(
          (v) => v.status === 'NEEDS_ADJUDICATION' || v.status === 'OVERVOTE'
        );
        if (flagged.length > 0) {
          newlyFlaggedVotes.push({
            filename: file.originalname,
            uploadId: createdUpload.id,
            flaggedCount: flagged.length,
          });
        }

        const guardMismatch = parsedResult.votes.find(
          (v) => v.auditMetadata?.wrongElectionMismatch || v.auditMetadata?.electionGuard?.mismatch
        );
        if (guardMismatch) {
          wrongElectionWarnings.push({
            filename: file.originalname,
            uploadId: createdUpload.id,
            expectedElectionCode: election.electionCode,
            detectedCodes: guardMismatch.auditMetadata?.electionGuard?.detectedCodes || [],
            method: guardMismatch.auditMetadata?.electionGuard?.method || 'HEADER',
            reason: guardMismatch.auditMetadata?.reason,
          });
        }
      } catch (err) {
        // Handle race-condition P2002 duplicate constraint cleanly
        if (err.code === 'P2002') {
          if (fs.existsSync(storedPath)) fs.unlinkSync(storedPath);
          rejectedDuplicates.push({
            filename: file.originalname,
            sha256Hash,
            reason: 'Duplicate ballot file detected (unique SHA-256 constraint enforced).',
          });
        } else {
          throw err;
        }
      }
    }

    if (processedUploads.length === 0 && rejectedDuplicates.length > 0) {
      const err = new Error(rejectedDuplicates[0].reason);
      err.statusCode = 409;
      err.code = 'DUPLICATE_BALLOT_FILE';
      err.details = rejectedDuplicates;
      throw err;
    }

    if (adminUser && processedUploads.length > 0) {
      await AuditService.log({
        userId: adminUser.id,
        username: adminUser.username,
        email: adminUser.email,
        fullName: adminUser.fullName,
        action: 'BALLOT_BATCH_UPLOAD',
        details: {
          ballotElectionId: eId,
          uploadedFiles: processedUploads.map((p) => p.upload.originalFilename),
          rejectedDuplicatesCount: rejectedDuplicates.length,
        },
      });
    }

    const details = await this.getElectionDetails(eId);
    return {
      processedUploads,
      rejectedDuplicates,
      newlyFlaggedVotes,
      wrongElectionWarnings,
      ...details,
    };
  }

  static async adjudicateVote(electionId, voteId, payload, adminUser = null) {
    const eId = parseInt(electionId, 10);
    const vId = parseInt(voteId, 10);
    const { action, partyId, rankedPartyIds, notes } = payload || {};

    if (isNaN(eId) || isNaN(vId)) {
      const err = new Error('Invalid election or vote ID.');
      err.statusCode = 400;
      throw err;
    }

    const vote = await prisma.ballotVote.findFirst({
      where: { id: vId, ballotElectionId: eId },
      include: { election: { select: { status: true } } },
    });

    if (!vote) {
      const err = new Error('Ballot vote record not found for this election.');
      err.statusCode = 404;
      throw err;
    }

    if (vote.election?.status === 'CLOSED') {
      const err = new Error('This election is certified and closed; votes cannot be modified.');
      err.statusCode = 400;
      throw err;
    }

    let newStatus;
    let resolvedPartyId = null;
    let resolvedRankedPartyIds = null;
    let resolvedRankedChoices = null;

    if (action === 'ASSIGN_RANKED_PREFERENCES' || Array.isArray(rankedPartyIds)) {
      const electionParties = await prisma.ballotParty.findMany({
        where: { ballotElectionId: eId },
      });
      const partyMap = new Map(electionParties.map((p) => [p.id, p]));
      const deduped = [];
      const seen = new Set();
      for (const rawPid of rankedPartyIds || []) {
        const pId = parseInt(rawPid, 10);
        if (!partyMap.has(pId)) {
          const err = new Error('One or more ranked parties do not belong to this election.');
          err.statusCode = 400;
          throw err;
        }
        if (!seen.has(pId)) {
          seen.add(pId);
          deduped.push(pId);
        }
      }
      if (deduped.length === 0) {
        const err = new Error('Please rank at least 1 official party.');
        err.statusCode = 400;
        throw err;
      }
      newStatus = 'ADJUDICATED_VALID';
      resolvedPartyId = deduped[0];
      resolvedRankedPartyIds = deduped;
      resolvedRankedChoices = deduped.map((id) => partyMap.get(id).shortCode || partyMap.get(id).name);
    } else if (action === 'ASSIGN_PARTY' || (partyId && !action)) {
      const pId = parseInt(partyId, 10);
      const party = await prisma.ballotParty.findFirst({
        where: { id: pId, ballotElectionId: eId },
      });
      if (!party) {
        const err = new Error('Selected party does not belong to this election.');
        err.statusCode = 400;
        throw err;
      }
      newStatus = 'ADJUDICATED_VALID';
      resolvedPartyId = party.id;
      resolvedRankedPartyIds = [party.id];
      resolvedRankedChoices = [party.shortCode || party.name];
    } else if (action === 'UNDERVOTE') {
      newStatus = 'UNDERVOTE';
      resolvedPartyId = null;
    } else if (action === 'OVERVOTE') {
      newStatus = 'OVERVOTE';
      resolvedPartyId = null;
    } else {
      const err = new Error('Invalid adjudication action. Use ASSIGN_PARTY, ASSIGN_RANKED_PREFERENCES, UNDERVOTE, or OVERVOTE.');
      err.statusCode = 400;
      throw err;
    }

    const existingMeta =
      vote.auditMetadata && typeof vote.auditMetadata === 'object' ? vote.auditMetadata : {};
    const auditEntry = {
      adjudicatedBy: adminUser?.username || adminUser?.email || 'Administrator',
      adjudicatedById: adminUser?.id || null,
      adjudicatedAt: new Date().toISOString(),
      previousStatus: vote.status,
      previousPartyId: vote.partyId,
      newStatus,
      newPartyId: resolvedPartyId,
      rankedPartyIds: resolvedRankedPartyIds || undefined,
      notes: notes || null,
    };

    const history = Array.isArray(existingMeta.adjudicationHistory)
      ? [...existingMeta.adjudicationHistory, auditEntry]
      : [auditEntry];

    const updatedMeta = {
      ...existingMeta,
      ...auditEntry,
      adjudicationHistory: history,
    };
    if (resolvedRankedPartyIds) {
      updatedMeta.rankedPartyIds = resolvedRankedPartyIds;
      updatedMeta.rankedChoices = resolvedRankedChoices;
    }

    await prisma.ballotVote.update({
      where: { id: vId },
      data: {
        partyId: resolvedPartyId,
        status: newStatus,
        extractionMethod: 'MANUAL_ADJUDICATION',
        auditMetadata: updatedMeta,
      },
    });

    // Any ballot tally change invalidates prior certification until republished
    await prisma.ballotElection.updateMany({
      where: { id: eId, resultsPublished: true },
      data: {
        resultsPublished: false,
        certifiedAt: null,
        certifiedBy: null,
        status: 'READY_FOR_UPLOAD',
      },
    });

    if (adminUser) {
      await AuditService.log({
        userId: adminUser.id,
        username: adminUser.username,
        email: adminUser.email,
        fullName: adminUser.fullName,
        action: 'BALLOT_ADJUDICATED',
        details: {
          ballotElectionId: eId,
          voteId: vId,
          previousStatus: vote.status,
          newStatus,
          partyId: resolvedPartyId,
        },
      });
    }

    return this.getElectionDetails(eId);
  }

  static async deleteUpload(electionId, uploadId) {
    const eId = parseInt(electionId, 10);
    const uId = parseInt(uploadId, 10);

    const upload = await prisma.ballotUpload.findFirst({
      where: { id: uId, ballotElectionId: eId },
      include: { election: { select: { status: true } } },
    });
    if (!upload) {
      const err = new Error('Ballot upload not found for this election.');
      err.statusCode = 404;
      throw err;
    }
    if (upload.election?.status === 'CLOSED') {
      const err = new Error('This election is certified and closed; uploaded ballot batches cannot be removed.');
      err.statusCode = 400;
      throw err;
    }

    const filePath = path.join(UPLOADS_ROOT, String(eId), upload.storedFilename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    await prisma.ballotUpload.delete({ where: { id: uId } });
    await prisma.ballotElection.updateMany({
      where: { id: eId, resultsPublished: true },
      data: {
        resultsPublished: false,
        certifiedAt: null,
        certifiedBy: null,
        status: 'READY_FOR_UPLOAD',
      },
    });
    return this.getElectionDetails(eId);
  }

  static async certifyElection(electionId, adminUser = null) {
    const details = await this.getElectionDetails(electionId);
    const eId = details.election.id;

    if (details.election.status === 'CLOSED' && details.election.certifiedAt) {
      const err = new Error('This election is already certified and closed.');
      err.statusCode = 400;
      throw err;
    }

    if (details.summary.pendingAdjudication > 0) {
      const err = new Error(
        `Resolve all ${details.summary.pendingAdjudication} pending adjudication item(s) before certifying and closing this election.`
      );
      err.statusCode = 400;
      throw err;
    }

    const certifiedAt = new Date();
    const certifierName = adminUser?.fullName || adminUser?.username || 'Administrator';

    await prisma.ballotElection.update({
      where: { id: eId },
      data: {
        status: 'CLOSED',
        certifiedAt,
        certifiedBy: certifierName,
      },
    });

    if (adminUser) {
      await AuditService.log({
        userId: adminUser.id,
        username: adminUser.username,
        email: adminUser.email,
        fullName: adminUser.fullName,
        action: 'BALLOT_ELECTION_CERTIFIED',
        details: {
          ballotElectionId: eId,
          title: details.election.title,
          electionCode: details.election.electionCode,
          totalBallotsCast: details.summary.totalBallotsCast,
          validVotes: details.summary.validVotes,
          manifestDigest: details.summary.manifestDigest,
          certifiedAt: certifiedAt.toISOString(),
        },
      });
    }

    return this.getElectionDetails(eId);
  }

  static async publishResults(electionId, publish = true, adminUser = null) {
    const details = await this.getElectionDetails(electionId);
    const eId = details.election.id;
    const shouldPublish = Boolean(publish);

    if (shouldPublish) {
      if (details.summary.totalBallotsCast === 0) {
        const err = new Error('At least one ballot must be tabulated before publishing certified results.');
        err.statusCode = 400;
        throw err;
      }
      if (details.summary.pendingAdjudication > 0) {
        const err = new Error(
          `Resolve all ${details.summary.pendingAdjudication} pending adjudication item(s) before publishing certified results.`
        );
        err.statusCode = 400;
        throw err;
      }

      const certifierName = adminUser?.fullName || adminUser?.username || 'Administrator';
      await prisma.ballotElection.update({
        where: { id: eId },
        data: {
          resultsPublished: true,
          certifiedAt: new Date(),
          certifiedBy: certifierName,
          status: 'CLOSED',
        },
      });

      if (adminUser) {
        await AuditService.log({
          userId: adminUser.id,
          username: adminUser.username,
          email: adminUser.email,
          fullName: adminUser.fullName,
          action: 'BALLOT_RESULTS_PUBLISHED',
          details: {
            ballotElectionId: eId,
            electionCode: details.election.electionCode,
            totalBallotsCast: details.summary.totalBallotsCast,
            validVotes: details.summary.validVotes,
            manifestDigest: details.summary.manifestDigest,
          },
        });
      }
    } else {
      await prisma.ballotElection.update({
        where: { id: eId },
        data: {
          resultsPublished: false,
          certifiedAt: null,
          certifiedBy: null,
          status: 'READY_FOR_UPLOAD',
        },
      });

      if (adminUser) {
        await AuditService.log({
          userId: adminUser.id,
          username: adminUser.username,
          email: adminUser.email,
          fullName: adminUser.fullName,
          action: 'BALLOT_RESULTS_UNPUBLISHED',
          details: {
            ballotElectionId: eId,
            electionCode: details.election.electionCode,
          },
        });
      }
    }

    return this.getElectionDetails(eId);
  }

  static async listPublicPublished() {
    const elections = await prisma.ballotElection.findMany({
      where: { resultsPublished: true },
      orderBy: [{ certifiedAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        parties: { orderBy: { displayOrder: 'asc' } },
        _count: { select: { uploads: true } },
      },
    });

    if (elections.length === 0) {
      return [];
    }

    const ids = elections.map((e) => e.id);
    const voteCounts = await prisma.$queryRaw`
      SELECT
        ballot_election_id AS "electionId",
        party_id AS "partyId",
        COUNT(*)::int AS "votes"
      FROM ballot_votes
      WHERE ballot_election_id = ANY(${ids}::int[])
        AND status IN ('COUNTED', 'ADJUDICATED_VALID')
        AND party_id IS NOT NULL
      GROUP BY ballot_election_id, party_id
    `;

    const ballotTotals = await prisma.$queryRaw`
      SELECT
        ballot_election_id AS "electionId",
        COUNT(DISTINCT (ballot_upload_id::text || '-' || row_index::text))::int AS "totalBallotsCast",
        COUNT(*) FILTER (WHERE status IN ('COUNTED', 'ADJUDICATED_VALID'))::int AS "validVotes"
      FROM ballot_votes
      WHERE ballot_election_id = ANY(${ids}::int[])
      GROUP BY ballot_election_id
    `;

    const totalsMap = new Map(ballotTotals.map((r) => [Number(r.electionId), r]));
    const partyVotesMap = new Map();
    for (const row of voteCounts) {
      partyVotesMap.set(`${row.electionId}:${row.partyId}`, Number(row.votes));
    }

    return Promise.all(
      elections.map(async (el) => {
        const tot = totalsMap.get(el.id) || { totalBallotsCast: 0, validVotes: 0 };
        const validVotes = Number(tot.validVotes || 0);
        let leadingParty = null;

        if (el.votingRule === 'RANKED_CHOICE' && validVotes > 0) {
          const validVoteRows = await prisma.ballotVote.findMany({
            where: {
              ballotElectionId: el.id,
              status: { in: ['COUNTED', 'ADJUDICATED_VALID'] },
            },
            select: { id: true, partyId: true, auditMetadata: true },
          });
          const irv = computeInstantRunoffTally(el.parties, validVoteRows);
          if (!irv.isTie && irv.winnerPartyId) {
            const winSt = irv.finalStandingMap.get(irv.winnerPartyId);
            const winP = el.parties.find((p) => p.id === irv.winnerPartyId);
            if (winP) {
              leadingParty = {
                partyId: winP.id,
                name: winP.name,
                shortCode: winP.shortCode,
                colorHex: winP.colorHex || '#4f46e5',
                votes: winSt?.finalVotes || 0,
                percentage: winSt?.finalPercentage || 0,
              };
            }
          }
        } else {
          const ranked = el.parties
            .map((p) => {
              const votes = partyVotesMap.get(`${el.id}:${p.id}`) || 0;
              return {
                partyId: p.id,
                name: p.name,
                shortCode: p.shortCode,
                colorHex: p.colorHex || '#4f46e5',
                votes,
                percentage: validVotes > 0 ? Number(((votes / validVotes) * 100).toFixed(2)) : 0,
              };
            })
            .sort((a, b) => b.votes - a.votes);

          leadingParty =
            ranked.length > 0 && validVotes > 0 && (!ranked[1] || ranked[0].votes > ranked[1].votes)
              ? ranked[0]
              : null;
        }

        return {
          id: el.id,
          title: el.title,
          electionDate: el.electionDate,
          country: el.country,
          stateRegion: el.stateRegion,
          district: el.district,
          electionCode: el.electionCode,
          votingRule: el.votingRule || 'PLURALITY',
          zeroKnowledgeEnabled: el.zeroKnowledgeEnabled,
          certifiedAt: el.certifiedAt,
          uploadsCount: el._count?.uploads || 0,
          totalBallotsCast: Number(tot.totalBallotsCast || 0),
          validVotes,
          leadingParty,
          partyCount: el.parties.length,
        };
      })
    );
  }

  static async getPublicResults(codeOrId) {
    const raw = String(codeOrId || '').trim();
    if (!raw) {
      const err = new Error('Election code is required.');
      err.statusCode = 400;
      throw err;
    }

    const numericId = /^\d+$/.test(raw) ? parseInt(raw, 10) : null;
    const electionRecord = await prisma.ballotElection.findFirst({
      where: {
        resultsPublished: true,
        OR: [
          { electionCode: raw.toUpperCase() },
          ...(numericId ? [{ id: numericId }] : []),
        ],
      },
      select: { id: true },
    });

    if (!electionRecord) {
      const err = new Error('Published election results not found or not yet certified.');
      err.statusCode = 404;
      throw err;
    }

    const details = await this.getElectionDetails(electionRecord.id);

    return {
      election: {
        id: details.election.id,
        title: details.election.title,
        electionDate: details.election.electionDate,
        country: details.election.country,
        stateRegion: details.election.stateRegion,
        district: details.election.district,
        electionCode: details.election.electionCode,
        votingRule: details.election.votingRule,
        maxSelections: details.election.maxSelections,
        zeroKnowledgeEnabled: details.election.zeroKnowledgeEnabled,
        resultsPublished: details.election.resultsPublished,
        certifiedAt: details.election.certifiedAt,
        certifiedBy: details.election.certifiedBy,
        status: details.election.status,
      },
      summary: details.summary,
      partyTally: details.partyTally,
      zkpAudit: {
        enabled: Boolean(details.election.zeroKnowledgeEnabled),
        protocol: details.election.zeroKnowledgeEnabled
          ? 'Zero-Knowledge Decoupled Ballot Audit'
          : 'Standard Cryptographic Batch Audit',
        manifestDigest: details.summary.manifestDigest,
        totalBatches: details.uploads.length,
        certifiedAt: details.election.certifiedAt,
        certifiedBy: details.election.certifiedBy,
      },
      batchManifest: details.uploads.map((u) => ({
        id: u.id,
        originalFilename: u.originalFilename,
        fileFormat: u.fileFormat,
        fileSize: u.fileSize,
        sha256Hash: u.sha256Hash,
        ballotsExtracted: u.ballotsExtracted,
        validCount: u.validCount,
        undervoteCount: u.undervoteCount,
        overvoteCount: u.overvoteCount,
        aggregateStatus: u.aggregateStatus,
        uploadedAt: u.uploadedAt,
      })),
    };
  }

  static async exportPublicTallyReport(codeOrId, format = 'csv') {
    const pub = await this.getPublicResults(codeOrId);
    return this.exportTallyReport(pub.election.id, format);
  }

  static async deleteElection(electionId, adminUser = null) {
    const eId = parseInt(electionId, 10);
    if (Number.isNaN(eId)) {
      const err = new Error('Invalid ballot election ID.');
      err.statusCode = 400;
      throw err;
    }

    const existing = await prisma.ballotElection.findUnique({
      where: { id: eId },
    });
    if (!existing) {
      const err = new Error('Ballot election not found.');
      err.statusCode = 404;
      throw err;
    }

    const electionUploadDir = path.join(UPLOADS_ROOT, String(eId));
    if (fs.existsSync(electionUploadDir)) {
      fs.rmSync(electionUploadDir, { recursive: true, force: true });
    }

    await prisma.ballotElection.delete({ where: { id: eId } });

    if (adminUser) {
      await AuditService.log({
        userId: adminUser.id,
        username: adminUser.username,
        email: adminUser.email,
        fullName: adminUser.fullName,
        action: 'BALLOT_ELECTION_DELETED',
        details: {
          ballotElectionId: eId,
          title: existing.title,
          electionCode: existing.electionCode,
        },
      });
    }

    return {
      deletedId: eId,
      title: existing.title,
      electionCode: existing.electionCode,
    };
  }

  static async getUploadFile(electionId, uploadId) {
    const eId = parseInt(electionId, 10);
    const uId = parseInt(uploadId, 10);

    const upload = await prisma.ballotUpload.findFirst({
      where: { id: uId, ballotElectionId: eId },
    });
    if (!upload) {
      const err = new Error('Ballot upload not found.');
      err.statusCode = 404;
      throw err;
    }

    const filePath = path.join(UPLOADS_ROOT, String(eId), upload.storedFilename);
    if (!fs.existsSync(filePath)) {
      const err = new Error('Stored ballot file could not be located on disk.');
      err.statusCode = 404;
      throw err;
    }

    return {
      filePath,
      mimeType: upload.mimeType,
      originalFilename: upload.originalFilename,
    };
  }

  static async exportTallyReport(electionId, format = 'csv') {
    const details = await this.getElectionDetails(electionId);
    const { election, summary, partyTally, uploads } = details;
    const fmt = String(format || 'csv').toLowerCase();

    if (fmt === 'csv') {
      const isRanked = election.votingRule === 'RANKED_CHOICE';
      const isCertifiedFinal = election.status === 'CLOSED';
      const lines = [
        `"OFFICIAL ELECTION TALLY REPORT"`,
        `"Election Title","${election.title.replace(/"/g, '""')}"`,
        `"Election Code","${election.electionCode}"`,
        `"Voting Rule","${isRanked ? 'Ranked-Choice (Instant-Runoff)' : `Vote for ${election.maxSelections}`}"`,
        `"Jurisdiction","${election.country} > ${election.stateRegion} > ${election.district}"`,
        `"Generated At","${new Date().toISOString()}"`,
        `"Status","${
          isCertifiedFinal
            ? 'CERTIFIED FINAL (CLOSED)'
            : summary.isOfficial
            ? 'OFFICIAL FINAL TALLY'
            : 'UNOFFICIAL (PENDING ADJUDICATION)'
        }"`,
        ...(isCertifiedFinal && election.certifiedAt
          ? [
              `"Certified At","${new Date(election.certifiedAt).toISOString()}"`,
              `"Certified By","${(election.certifiedBy || 'Administrator').replace(/"/g, '""')}"`,
            ]
          : []),
        ``,
        `"SUMMARY METRICS","COUNT"`,
        `"Total Ballots Cast",${summary.totalBallotsCast}`,
        `"Valid Counted Votes",${summary.validVotes}`,
        `"Undervotes (Blank)",${summary.undervotes}`,
        `"Overvotes (Invalid)",${summary.overvotes}`,
        `"Pending Adjudication",${summary.pendingAdjudication}`,
        ``,
        isRanked
          ? `"Standing","Party Name","Short Code","Candidate","First-Choice Votes","Final Round Votes","Final Share (%)","Eliminated Round"`
          : `"Rank","Party Name","Short Code","Candidate","Votes","Percentage of Valid Votes"`,
      ];

      partyTally.forEach((p, idx) => {
        if (isRanked) {
          lines.push(
            `${idx + 1},"${p.name.replace(/"/g, '""')}","${p.shortCode || ''}","${(p.candidateName || '').replace(/"/g, '""')}",${p.firstChoiceVotes ?? p.votes},${p.votes},${p.percentage.toFixed(2)}%,"${p.eliminatedInRound ? `Round ${p.eliminatedInRound}` : p.isIrvWinner ? 'IRV Winner' : 'Finalist'}"`
          );
        } else {
          lines.push(
            `${idx + 1},"${p.name.replace(/"/g, '""')}","${p.shortCode || ''}","${(p.candidateName || '').replace(/"/g, '""')}",${p.votes},${p.percentage.toFixed(2)}%`
          );
        }
      });

      if (isRanked && summary.irv?.rounds?.length > 0) {
        lines.push('');
        lines.push('"INSTANT-RUNOFF ROUND-BY-ROUND ELIMINATION & VOTE TRANSFERS"');
        lines.push('"Round","Active Ballots","Exhausted Ballots","Majority Threshold","Party","Votes","Share (%)","Round Status","Transfers From Eliminated"');
        summary.irv.rounds.forEach((r) => {
          const transferNote =
            r.transfers && r.transfers.length > 0
              ? r.transfers.map((t) => `${t.count} -> ${t.toPartyName}`).join('; ')
              : r.outcome === 'MAJORITY_WINNER' || r.outcome === 'SOLE_SURVIVOR'
              ? 'Majority Reached'
              : '';
          r.standings.forEach((st, sIdx) => {
            lines.push(
              `${r.roundNumber},${r.activeBallots},${r.exhaustedBallots},${r.majorityThreshold},"${st.name.replace(/"/g, '""')}",${st.votes},${st.percentage.toFixed(2)}%,"${st.status}","${sIdx === 0 ? transferNote.replace(/"/g, '""') : ''}"`
            );
          });
        });
      }

      lines.push('');
      lines.push('"UPLOADED BALLOT BATCH MANIFEST (SHA-256 VERIFIED)"');
      lines.push('"Upload ID","Filename","Format","Ballots","Status","SHA-256 Hash","Uploaded At"');
      uploads.forEach((u) => {
        lines.push(
          `${u.id},"${u.originalFilename.replace(/"/g, '""')}","${u.fileFormat}",${u.ballotsExtracted},"${u.aggregateStatus}","${u.sha256Hash}","${new Date(u.uploadedAt).toISOString()}"`
        );
      });

      return {
        contentType: 'text/csv; charset=utf-8',
        filename: `${election.electionCode}_official_tally.csv`,
        buffer: Buffer.from(lines.join('\n'), 'utf8'),
      };
    }

    if (fmt === 'pdf') {
      const doc = new PDFDocument({ margin: 45, size: 'A4' });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));

      const buffer = await new Promise((resolve, reject) => {
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // Header Banner
        const isCertifiedFinal = election.status === 'CLOSED';
        doc.rect(45, 40, 505, 88).fill('#0f172a');
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(17).text('OFFICIAL ELECTION TABULATION REPORT', 62, 54, { width: 350 });
        doc.font('Helvetica').fontSize(10.5).fillColor('#e2e8f0').text(election.title, 62, 77, { width: 350 });
        doc
          .font('Helvetica')
          .fontSize(9.5)
          .fillColor('#94a3b8')
          .text(
            `${election.country}  >  ${election.stateRegion}  >  ${election.district}   •   Code: ${election.electionCode}`,
            62,
            95,
            { width: 350 }
          );
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor(isCertifiedFinal || summary.isOfficial ? '#34d399' : '#fbbf24')
          .text(
            isCertifiedFinal
              ? `STATUS: CERTIFIED FINAL (CLOSED${election.certifiedBy ? ` BY ${election.certifiedBy.toUpperCase()}` : ''})`
              : summary.isOfficial
              ? 'STATUS: OFFICIAL TALLY (ALL BALLOTS ADJUDICATED)'
              : `STATUS: UNOFFICIAL TALLY (${summary.pendingAdjudication} BALLOTS PENDING ADJUDICATION)`,
            62,
            111,
            { width: 470 }
          );

        if (isCertifiedFinal) {
          doc
            .roundedRect(420, 50, 118, 28, 4)
            .lineWidth(1.5)
            .fillAndStroke('#064e3b', '#34d399');
          doc
            .fillColor('#34d399')
            .font('Helvetica-Bold')
            .fontSize(10)
            .text('CERTIFIED FINAL', 420, 59, { width: 118, align: 'center' });
          if (election.certifiedAt) {
            doc
              .fillColor('#a7f3d0')
              .font('Helvetica')
              .fontSize(7)
              .text(new Date(election.certifiedAt).toISOString().split('T')[0], 420, 82, {
                width: 118,
                align: 'center',
              });
          }
        }

        let y = 144;
        // KPI Summary Row
        const kpis = [
          { label: 'BALLOTS CAST', value: String(summary.totalBallotsCast) },
          { label: 'VALID VOTES', value: String(summary.validVotes) },
          { label: 'UNDERVOTES', value: String(summary.undervotes) },
          { label: 'OVERVOTES', value: String(summary.overvotes) },
          { label: 'PENDING REVIEW', value: String(summary.pendingAdjudication) },
        ];
        const cardW = 95;
        kpis.forEach((k, idx) => {
          const x = 45 + idx * (cardW + 7.5);
          doc.rect(x, y, cardW, 50).lineWidth(1).fillAndStroke('#f8fafc', '#e2e8f0');
          doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7.5).text(k.label, x + 8, y + 10, { width: cardW - 16 });
          doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(15).text(k.value, x + 8, y + 24);
        });
        y += 68;

        // Party Tally Table
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(12).text('Official Party Tally Breakdown', 45, y);
        y += 18;

        doc.rect(45, y, 505, 24).fill('#f1f5f9');
        doc.fillColor('#334155').font('Helvetica-Bold').fontSize(8.5);
        doc.text('#', 54, y + 8);
        doc.text('PARTY / CANDIDATE', 78, y + 8);
        doc.text('CODE', 300, y + 8);
        doc.text('VOTES', 395, y + 8, { width: 55, align: 'right' });
        doc.text('SHARE (%)', 460, y + 8, { width: 80, align: 'right' });
        y += 24;

        partyTally.forEach((p, idx) => {
          if (y > 720) {
            doc.addPage();
            y = 50;
          }
          const isLeader = summary.leadingPartyId === p.partyId;
          doc.rect(45, y, 505, 34).fillAndStroke(isLeader ? '#eef2ff' : '#ffffff', '#e2e8f0');
          doc.rect(45, y, 4, 34).fill(p.colorHex || '#4f46e5');

          doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text(`${idx + 1}`, 54, y + 11);
          doc.text(isLeader ? `${p.name} ★` : p.name, 78, y + 7, { width: 215, ellipsis: true });
          if (p.candidateName) {
            doc.fillColor('#64748b').font('Helvetica').fontSize(8).text(p.candidateName, 78, y + 20, { width: 215, ellipsis: true });
          }

          doc.fillColor('#334155').font('Helvetica-Bold').fontSize(9.5).text(p.shortCode || '—', 300, y + 11);
          doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10.5).text(String(p.votes), 395, y + 11, { width: 55, align: 'right' });
          doc.fillColor('#0f172a').font('Helvetica').fontSize(10).text(`${p.percentage.toFixed(2)}%`, 460, y + 11, { width: 80, align: 'right' });

          y += 34;
        });

        // Instant-Runoff Round-by-Round Table in PDF
        if (election.votingRule === 'RANKED_CHOICE' && summary.irv?.rounds?.length > 0) {
          y += 20;
          if (y > 680) {
            doc.addPage();
            y = 50;
          }
          doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text(`Instant-Runoff Round-by-Round Breakdown (${summary.irv.totalRounds} Rounds)`, 45, y);
          y += 16;

          summary.irv.rounds.forEach((r) => {
            if (y > 700) {
              doc.addPage();
              y = 50;
            }
            doc.fillColor('#5b21b6').font('Helvetica-Bold').fontSize(9.5).text(
              `Round ${r.roundNumber} — Continuing: ${r.activeBallots} | Exhausted: ${r.exhaustedBallots} | Majority Needed: ${r.majorityThreshold}`,
              45,
              y
            );
            y += 13;
            r.standings.forEach((st) => {
              if (y > 750) {
                doc.addPage();
                y = 50;
              }
              const deltaTxt = st.delta > 0 ? ` (+${st.delta})` : '';
              doc.fillColor('#334155').font('Helvetica').fontSize(8.5).text(
                `  • ${st.name}: ${st.votes} votes (${st.percentage.toFixed(2)}%)${deltaTxt} [${st.status}]`,
                52,
                y
              );
              y += 12;
            });
            if (r.transfers && r.transfers.length > 0) {
              const tSummary = r.transfers.map((t) => `${t.count} -> ${t.toPartyName}`).join(', ');
              doc.fillColor('#b45309').font('Helvetica-Oblique').fontSize(8).text(
                `    Eliminated ${r.eliminatedPartyName}; Transfers: ${tSummary}`,
                52,
                y
              );
              y += 13;
            }
            y += 4;
          });
        }

        // SHA-256 Batch Manifest
        y += 22;
        if (y > 680) {
          doc.addPage();
          y = 50;
        }
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text(`SHA-256 Ballot Batch Integrity Manifest (${uploads.length} files)`, 45, y);
        y += 16;

        uploads.slice(0, 25).forEach((u) => {
          if (y > 750) {
            doc.addPage();
            y = 50;
          }
          doc.fillColor('#334155').font('Helvetica-Bold').fontSize(8.5).text(`${u.originalFilename} (${u.fileFormat.toUpperCase()})`, 45, y);
          doc
            .fillColor('#64748b')
            .font('Helvetica')
            .fontSize(8)
            .text(`SHA-256: ${u.sha256Hash}  •  Ballots: ${u.ballotsExtracted}  •  Status: ${u.aggregateStatus}`, 45, y + 11);
          y += 26;
        });

        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor('#94a3b8')
          .text(`Generated ${new Date().toISOString()} • LimeSurvey Ballot Tabulation Engine`, 45, 785, {
            align: 'center',
            width: 505,
          });

        doc.end();
      });

      return {
        contentType: 'application/pdf',
        filename: `${election.electionCode}_official_tally.pdf`,
        buffer,
      };
    }

    const err = new Error('Unsupported export format. Use csv or pdf.');
    err.statusCode = 400;
    throw err;
  }
}
