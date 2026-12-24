import bcrypt from 'bcrypt';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { prisma } from '../src/config/db.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import {
  decodeQrFromPng,
  parsePdfBallot,
  verifyElectionCodeGuard,
} from '../src/modules/ballots/ballot.parser.js';
import { BallotService } from '../src/modules/ballots/ballot.service.js';

function createPdfWithText(lines = []) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    lines.forEach((line, idx) => {
      doc.fontSize(12).text(line, 50, 50 + idx * 24);
    });
    doc.end();
  });
}

describe('Wrong-Election Guard (QR Code & Header Verification)', () => {
  let electionA = null;
  let electionB = null;
  let adminUser = null;
  let authHeader = '';

  beforeAll(async () => {
    await prisma.$connect();

    const uniq = Date.now();
    const hashedPassword = await bcrypt.hash('GuardAdmin123!', 10);
    adminUser = await prisma.user.create({
      data: {
        username: `guard_admin_${uniq}`,
        email: `guard_admin_${uniq}@test.local`,
        password: hashedPassword,
        fullName: 'Guard Test Admin',
        role: 'admin',
      },
    });
    const login = await AuthService.login({
      role: 'admin',
      identifier: adminUser.username,
      password: 'GuardAdmin123!',
    });
    authHeader = `Bearer ${login.token}`;

    electionA = await BallotService.createElection(
      {
        title: 'District A Official Ballot',
        country: 'Germany',
        stateRegion: 'Bavaria',
        district: 'Munich-North',
        parties: [
          { name: 'Christian Social Union', shortCode: 'CSU', colorHex: '#2563eb' },
          { name: 'Social Democratic Party', shortCode: 'SPD', colorHex: '#dc2626' },
        ],
      },
      adminUser
    );

    electionB = await BallotService.createElection(
      {
        title: 'District B Official Ballot',
        country: 'Germany',
        stateRegion: 'Bavaria',
        district: 'Munich-South',
        parties: [
          { name: 'Christian Social Union', shortCode: 'CSU', colorHex: '#2563eb' },
          { name: 'Social Democratic Party', shortCode: 'SPD', colorHex: '#dc2626' },
        ],
      },
      adminUser
    );
  });

  afterAll(async () => {
    if (electionA?.id) {
      await prisma.ballotElection.delete({ where: { id: electionA.id } }).catch(() => {});
    }
    if (electionB?.id) {
      await prisma.ballotElection.delete({ where: { id: electionB.id } }).catch(() => {});
    }
    if (adminUser?.id) {
      await prisma.user.delete({ where: { id: adminUser.id } }).catch(() => {});
    }
  });

  it('embeds machine-readable ELECTION-CODE header and QR image onto Printable PDF Ballot', async () => {
    const pdfRes = await BallotService.generateTemplate(electionA.id, 'pdf');
    expect(pdfRes.buffer.slice(0, 4).toString()).toBe('%PDF');

    // Parse generated PDF back with parsePdfBallot to confirm machine-readable header text matches Election A
    const parsedA = await parsePdfBallot(pdfRes.buffer, electionA.parties, 1, 'PLURALITY', electionA.electionCode);
    expect(parsedA.rawExtractedText).toContain(`ELECTION-CODE: ${electionA.electionCode}`);
    expect(parsedA.votes[0].auditMetadata.electionGuard).toMatchObject({
      verified: true,
      mismatch: false,
      status: 'VERIFIED_MATCH',
    });

    // If Election A's PDF template is parsed under Election B, guard must catch the mismatch immediately
    const parsedUnderB = await parsePdfBallot(pdfRes.buffer, electionB.parties, 1, 'PLURALITY', electionB.electionCode);
    expect(parsedUnderB.votes[0].status).toBe('NEEDS_ADJUDICATION');
    expect(parsedUnderB.votes[0].auditMetadata.wrongElectionMismatch).toBe(true);
    expect(parsedUnderB.votes[0].auditMetadata.electionGuard.detectedCodes).toContain(electionA.electionCode);
  });

  it('decodes QR codes from PNG ballot scans and flags mismatched QR ballots', async () => {
    const qrPayload = `LS-BALLOT:${electionB.electionCode}`;
    const pngBuffer = await QRCode.toBuffer(qrPayload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 220,
    });

    const decoded = decodeQrFromPng(pngBuffer);
    expect(decoded).toBe(qrPayload);

    const guardCheck = verifyElectionCodeGuard({
      expectedElectionCode: electionA.electionCode,
      qrPayload: decoded,
      rawText: '',
    });
    expect(guardCheck.mismatch).toBe(true);
    expect(guardCheck.status).toBe('WRONG_ELECTION_MISMATCH');
    expect(guardCheck.method).toBe('QR_CODE');

    // Upload Election B's QR PNG into Election A via HTTP
    const uploadRes = await request(app)
      .post(`/api/v1/ballots/${electionA.id}/upload`)
      .set('Authorization', authHeader)
      .attach('ballots', pngBuffer, { filename: 'wrong_district_qr.png', contentType: 'image/png' });

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.data.wrongElectionWarnings).toHaveLength(1);
    expect(uploadRes.body.data.wrongElectionWarnings[0].detectedCodes).toContain(electionB.electionCode);
    expect(uploadRes.body.data.summary.validVotes).toBe(0);
    expect(uploadRes.body.data.summary.pendingAdjudication).toBe(1);
    expect(uploadRes.body.data.reviewQueue[0].auditMetadata.wrongElectionMismatch).toBe(true);
  });

  it('blocks mismatched marked PDF votes and verifies matching PDF header votes', async () => {
    // 1. Mismatched PDF with valid party selection [X] CSU but Election B code
    const wrongPdf = await createPdfWithText([
      'OFFICIAL PAPER BALLOT',
      `ELECTION-CODE: ${electionB.electionCode}`,
      '[X] Christian Social Union (CSU)',
    ]);

    const wrongRes = await request(app)
      .post(`/api/v1/ballots/${electionA.id}/upload`)
      .set('Authorization', authHeader)
      .attach('ballots', wrongPdf, { filename: 'mismatched_marked.pdf', contentType: 'application/pdf' });

    expect(wrongRes.status).toBe(201);
    expect(wrongRes.body.data.wrongElectionWarnings).toHaveLength(1);
    expect(wrongRes.body.data.summary.validVotes).toBe(0); // Vote must NOT be counted!

    // 2. Matching PDF with [X] CSU and Election A code
    const validPdf = await createPdfWithText([
      'OFFICIAL PAPER BALLOT',
      `ELECTION-CODE: ${electionA.electionCode}`,
      '[X] Christian Social Union (CSU)',
    ]);

    const validRes = await request(app)
      .post(`/api/v1/ballots/${electionA.id}/upload`)
      .set('Authorization', authHeader)
      .attach('ballots', validPdf, { filename: 'verified_marked.pdf', contentType: 'application/pdf' });

    expect(validRes.status).toBe(201);
    expect(validRes.body.data.wrongElectionWarnings).toHaveLength(0);
    expect(validRes.body.data.summary.validVotes).toBe(1);

    const verifiedUpload = validRes.body.data.uploads.find((u) => u.originalFilename === 'verified_marked.pdf');
    expect(verifiedUpload.electionGuard).toMatchObject({
      verified: true,
      mismatch: false,
      status: 'VERIFIED_MATCH',
      method: 'HEADER_TEXT',
    });
  });
});
