import fs from 'fs';
import path from 'path';
import bcrypt from 'bcrypt';
import { PDFParse } from 'pdf-parse';
import PDFDocument from 'pdfkit';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { prisma } from '../src/config/db.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { BallotService } from '../src/modules/ballots/ballot.service.js';

function createPdfBuffer(lines = []) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    lines.forEach((line) => doc.text(line));
    doc.end();
  });
}

describe('Ballot Voting & Tabulation Module', () => {
  let electionId;
  let cduPartyId;
  let spdPartyId;
  let greensPartyId;
  let csvUploadId;
  let needsAdjVoteId;

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    if (electionId) {
      await prisma.ballotElection.delete({ where: { id: electionId } }).catch(() => {});
      const dir = path.resolve(process.cwd(), 'server/uploads/ballots', String(electionId));
      const altDir = path.resolve(process.cwd(), 'uploads/ballots', String(electionId));
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(altDir, { recursive: true, force: true });
    }
  });

  it('serves complete cascading jurisdiction hierarchy across Western Europe, North America, and Asia-Pacific', () => {
    const regions = BallotService.getJurisdictions();
    expect(regions).toHaveLength(3);

    const we = regions.find((r) => r.region === 'Western Europe');
    const na = regions.find((r) => r.region === 'North America');
    const ap = regions.find((r) => r.region === 'Asia-Pacific');

    expect(we.countries.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        'United Kingdom', 'France', 'Germany', 'Netherlands', 'Belgium',
        'Luxembourg', 'Switzerland', 'Austria', 'Ireland', 'Spain', 'Portugal', 'Italy',
      ])
    );

    const usa = na.countries.find((c) => c.name === 'United States');
    const canada = na.countries.find((c) => c.name === 'Canada');
    expect(usa.divisions).toHaveLength(51); // 50 states + DC
    expect(canada.divisions).toHaveLength(13); // 10 provinces + 3 territories

    const japan = ap.countries.find((c) => c.name === 'Japan');
    const southKorea = ap.countries.find((c) => c.name === 'South Korea');
    const australia = ap.countries.find((c) => c.name === 'Australia');
    expect(japan.divisions).toHaveLength(47);
    expect(southKorea.divisions).toHaveLength(17);
    expect(australia.divisions).toHaveLength(8);
  });

  it('creates and locks a ballot election with competing parties inside a transaction', async () => {
    const created = await BallotService.createElection({
      title: '2026 Munich-North General District Election',
      electionDate: '2026-09-20',
      country: 'Germany',
      stateRegion: 'Bavaria',
      district: 'Munich-North',
      maxSelections: 1,
      zeroKnowledgeEnabled: true,
      parties: [
        { name: 'Christian Democratic Union', shortCode: 'CDU', candidateName: 'Hans Weber', colorHex: '#0f172a' },
        { name: 'Social Democratic Party', shortCode: 'SPD', candidateName: 'Anna Schmidt', colorHex: '#dc2626' },
        { name: 'Alliance 90 / The Greens', shortCode: 'GRN', candidateName: 'Lukas Meyer', colorHex: '#16a34a' },
      ],
    });

    expect(created.id).toBeDefined();
    expect(created.status).toBe('READY_FOR_UPLOAD');
    expect(created.electionCode).toMatch(/^LS-\d{4}-DE-/);
    expect(created.parties).toHaveLength(3);

    electionId = created.id;
    cduPartyId = created.parties[0].id;
    spdPartyId = created.parties[1].id;
    greensPartyId = created.parties[2].id;
  });

  it('generates standardized CSV and printable PDF ballot templates', async () => {
    const csvTpl = await BallotService.generateTemplate(electionId, 'csv');
    expect(csvTpl.contentType).toContain('text/csv');
    const csvStr = csvTpl.buffer.toString('utf8');
    expect(csvStr).toContain('ballot_id,selected_party');
    expect(csvStr).toContain('CDU');
    expect(csvStr).toContain('SPD');

    const pdfTpl = await BallotService.generateTemplate(electionId, 'pdf');
    expect(pdfTpl.contentType).toBe('application/pdf');
    expect(pdfTpl.buffer.slice(0, 4).toString('utf8')).toBe('%PDF');
  });

  it('parses CSV ballot batches into COUNTED, UNDERVOTE, OVERVOTE, and NEEDS_ADJUDICATION and blocks SHA-256 duplicates', async () => {
    const csvContent = [
      'ballot_id,selected_party',
      'B-001,CDU',
      'B-002,Social Democratic Party',
      'B-003,',
      'B-004,"CDU, SPD"',
      'B-005,Unknown Write-In Party',
    ].join('\n');

    const csvFile = {
      originalname: 'batch_1.csv',
      mimetype: 'text/csv',
      size: Buffer.byteLength(csvContent),
      buffer: Buffer.from(csvContent, 'utf8'),
    };

    const result = await BallotService.processUploads(electionId, [csvFile]);
    expect(result.processedUploads).toHaveLength(1);
    csvUploadId = result.processedUploads[0].upload.id;

    expect(result.summary.totalBallotsCast).toBe(5);
    expect(result.summary.validVotes).toBe(2); // CDU + SPD
    expect(result.summary.undervotes).toBe(1);
    expect(result.summary.overvotes).toBe(1);
    expect(result.summary.pendingAdjudication).toBe(1);

    const pendingItem = result.reviewQueue.find((v) => v.status === 'NEEDS_ADJUDICATION');
    expect(pendingItem).toBeDefined();
    needsAdjVoteId = pendingItem.id;

    // Duplicate upload with identical SHA-256 must fail cleanly with 409
    await expect(BallotService.processUploads(electionId, [csvFile])).rejects.toMatchObject({
      statusCode: 409,
      code: 'DUPLICATE_BALLOT_FILE',
    });
  });

  it('extracts votes from text PDFs and routes unmarked PDFs to manual adjudication', async () => {
    const markedPdfBuf = await createPdfBuffer([
      'OFFICIAL PAPER BALLOT',
      'Germany > Bavaria > Munich-North',
      '[X] Alliance 90 / The Greens (GRN)',
      '[ ] Christian Democratic Union (CDU)',
    ]);

    const unmarkedPdfBuf = await createPdfBuffer(['   ']);

    const res = await BallotService.processUploads(electionId, [
      {
        originalname: 'voter_marked.pdf',
        mimetype: 'application/pdf',
        size: markedPdfBuf.length,
        buffer: markedPdfBuf,
      },
      {
        originalname: 'scanned_blank.pdf',
        mimetype: 'application/pdf',
        size: unmarkedPdfBuf.length,
        buffer: unmarkedPdfBuf,
      },
    ]);

    expect(res.processedUploads).toHaveLength(2);
    // GRN should now have 1 counted vote from voter_marked.pdf
    const grnTally = res.partyTally.find((p) => p.partyId === greensPartyId);
    expect(grnTally.votes).toBe(1);
    // Pending adjudication increased by 1 (from scanned_blank.pdf)
    expect(res.summary.pendingAdjudication).toBe(2);
  });

  it('adjudicates flagged votes, records audit trail metadata, and updates live SQL tally', async () => {
    const updated = await BallotService.adjudicateVote(
      electionId,
      needsAdjVoteId,
      { action: 'ASSIGN_PARTY', partyId: cduPartyId, notes: 'Verified clear voter intent' },
      { id: null, username: 'test_admin', email: 'admin@test.local', fullName: 'Test Admin' }
    );

    const cduTally = updated.partyTally.find((p) => p.partyId === cduPartyId);
    expect(cduTally.votes).toBe(2);
    expect(updated.summary.validVotes).toBe(4);
    expect(updated.summary.pendingAdjudication).toBe(1);

    const adjRecord = await prisma.ballotVote.findUnique({ where: { id: needsAdjVoteId } });
    expect(adjRecord.status).toBe('ADJUDICATED_VALID');
    expect(adjRecord.extractionMethod).toBe('MANUAL_ADJUDICATION');
    expect(adjRecord.auditMetadata.previousStatus).toBe('NEEDS_ADJUDICATION');
    expect(adjRecord.auditMetadata.adjudicatedBy).toBe('test_admin');
  });

  it('exports official CSV and PDF tally reports', async () => {
    const csvExport = await BallotService.exportTallyReport(electionId, 'csv');
    const csvText = csvExport.buffer.toString('utf8');
    expect(csvText).toContain('OFFICIAL ELECTION TALLY REPORT');
    expect(csvText).toContain('2026 Munich-North General District Election');
    expect(csvText).toContain('Christian Democratic Union');

    const pdfExport = await BallotService.exportTallyReport(electionId, 'pdf');
    expect(pdfExport.contentType).toBe('application/pdf');
    expect(pdfExport.buffer.slice(0, 4).toString('utf8')).toBe('%PDF');
  });

  it('cascades vote removal cleanly when an upload batch is deleted', async () => {
    const afterDelete = await BallotService.deleteUpload(electionId, csvUploadId);
    // Only voter_marked.pdf (1 GRN) and scanned_blank.pdf (1 pending) remain
    expect(afterDelete.summary.totalBallotsCast).toBe(2);
    expect(afterDelete.summary.validVotes).toBe(1);
    const cduTally = afterDelete.partyTally.find((p) => p.partyId === cduPartyId);
    expect(cduTally.votes).toBe(0);
    const grnTally = afterDelete.partyTally.find((p) => p.partyId === greensPartyId);
    expect(grnTally.votes).toBe(1);
  });

  it('enforces admin authentication and serves /api/ballots and /api/v1/ballots HTTP endpoints', async () => {
    // Unauthenticated call must fail with 401
    const unauthRes = await request(app).get('/api/ballots/jurisdictions');
    expect(unauthRes.status).toBe(401);

    // Create temporary admin user & authenticate
    const uniq = Date.now();
    const hashedPassword = await bcrypt.hash('TestAdmin123!', 10);
    const admin = await prisma.user.create({
      data: {
        username: `ballot_admin_${uniq}`,
        email: `ballot_admin_${uniq}@test.local`,
        password: hashedPassword,
        fullName: 'Ballot Admin Tester',
        role: 'admin',
      },
    });

    try {
      const loginData = await AuthService.login({
        role: 'admin',
        identifier: admin.username,
        password: 'TestAdmin123!',
      });
      const authHeader = `Bearer ${loginData.token}`;

      const jurRes = await request(app)
        .get('/api/ballots/jurisdictions')
        .set('Authorization', authHeader);
      expect(jurRes.status).toBe(200);
      expect(jurRes.body.success).toBe(true);
      expect(jurRes.body.data.regions).toHaveLength(3);

      const v1ListRes = await request(app)
        .get('/api/v1/ballots')
        .set('Authorization', authHeader);
      expect(v1ListRes.status).toBe(200);
      expect(Array.isArray(v1ListRes.body.data.elections)).toBe(true);

      const detailsRes = await request(app)
        .get(`/api/ballots/${electionId}`)
        .set('Authorization', authHeader);
      expect(detailsRes.status).toBe(200);
      expect(detailsRes.body.data.election.id).toBe(electionId);

      // Minimal valid 1x1 PNG routed cleanly through Tesseract OCR -> NEEDS_ADJUDICATION
      const minimalPng = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64'
      );
      const pngRes = await request(app)
        .post(`/api/ballots/${electionId}/upload`)
        .set('Authorization', authHeader)
        .attach('ballots', minimalPng, { filename: 'scan_sample.png', contentType: 'image/png' });
      expect(pngRes.status).toBe(201);
      expect(pngRes.body.data.processedUploads).toHaveLength(1);
      expect(pngRes.body.data.summary.pendingAdjudication).toBeGreaterThanOrEqual(2);

      const elCode = detailsRes.body.data.election.electionCode;

      // Publishing must be blocked while adjudications remain pending
      const blockedPublishRes = await request(app)
        .patch(`/api/v1/ballots/${electionId}/publish`)
        .set('Authorization', authHeader)
        .send({ publish: true });
      expect(blockedPublishRes.status).toBe(400);

      // Resolve all remaining queue items so tally becomes official
      for (const qItem of pngRes.body.data.reviewQueue) {
        await request(app)
          .patch(`/api/v1/ballots/${electionId}/votes/${qItem.id}/adjudicate`)
          .set('Authorization', authHeader)
          .send({ action: 'UNDERVOTE' });
      }

      // Now publish certified results
      const publishRes = await request(app)
        .patch(`/api/v1/ballots/${electionId}/publish`)
        .set('Authorization', authHeader)
        .send({ publish: true });
      expect(publishRes.status).toBe(200);
      expect(publishRes.body.data.election.resultsPublished).toBe(true);
      expect(publishRes.body.data.election.status).toBe('CLOSED');

      // Unauthenticated public observers can list and inspect read-only certified results
      const pubListRes = await request(app).get('/api/v1/ballots/public');
      expect(pubListRes.status).toBe(200);
      expect(pubListRes.body.data.elections.some((e) => e.electionCode === elCode)).toBe(true);

      const pubDetailRes = await request(app).get(`/api/v1/ballots/public/${elCode}`);
      expect(pubDetailRes.status).toBe(200);
      expect(pubDetailRes.body.data.election.resultsPublished).toBe(true);
      expect(pubDetailRes.body.data.zkpAudit.manifestDigest).toMatch(/^[a-f0-9]{64}$/);
      expect(pubDetailRes.body.data.batchManifest.length).toBeGreaterThanOrEqual(1);
      expect(pubDetailRes.body.data.batchManifest[0].rawExtractedText).toBeUndefined();

      const pubCsvRes = await request(app).get(`/api/v1/ballots/public/${elCode}/export?format=csv`);
      expect(pubCsvRes.status).toBe(200);
      expect(pubCsvRes.text).toContain('OFFICIAL ELECTION TALLY REPORT');

      // Unpublishing hides the public results endpoint cleanly (404)
      const unpublishRes = await request(app)
        .patch(`/api/v1/ballots/${electionId}/publish`)
        .set('Authorization', authHeader)
        .send({ publish: false });
      expect(unpublishRes.status).toBe(200);
      expect(unpublishRes.body.data.election.resultsPublished).toBe(false);

      const hiddenAfterUnpublish = await request(app).get(`/api/v1/ballots/public/${elCode}`);
      expect(hiddenAfterUnpublish.status).toBe(404);

      // Certify & Close Election once pendingAdjudication === 0
      const certifyRes = await request(app)
        .post(`/api/v1/ballots/${electionId}/certify`)
        .set('Authorization', authHeader);
      expect(certifyRes.status).toBe(200);
      expect(certifyRes.body.data.election.status).toBe('CLOSED');
      expect(certifyRes.body.data.election.certifiedAt).toBeTruthy();

      // Audit Log recorded BALLOT_ELECTION_CERTIFIED
      const certAudit = await prisma.auditLog.findFirst({
        where: { action: 'BALLOT_ELECTION_CERTIFIED', userId: admin.id },
        orderBy: { timestamp: 'desc' },
      });
      expect(certAudit).toBeTruthy();
      expect(certAudit.details?.electionCode).toBe(elCode);

      // Exported Tally PDF is stamped CERTIFIED FINAL
      const certifiedPdfExport = await BallotService.exportTallyReport(electionId, 'pdf');
      const pdfParser = new PDFParse({ data: certifiedPdfExport.buffer });
      const parsedPdf = await pdfParser.getText();
      await pdfParser.destroy();
      expect(parsedPdf.text).toContain('CERTIFIED FINAL');

      // Closed election locks against further uploads and removals
      const blockedUploadAfterClose = await request(app)
        .post(`/api/v1/ballots/${electionId}/upload`)
        .set('Authorization', authHeader)
        .attach('ballots', Buffer.from('ballot_id,selected_party\nB99,CDU', 'utf8'), {
          filename: 'after_close.csv',
          contentType: 'text/csv',
        });
      expect(blockedUploadAfterClose.status).toBe(400);

      const firstUploadId = certifyRes.body.data.uploads[0]?.id;
      const blockedDeleteAfterClose = await request(app)
        .delete(`/api/v1/ballots/${electionId}/uploads/${firstUploadId}`)
        .set('Authorization', authHeader);
      expect(blockedDeleteAfterClose.status).toBe(400);

      // Delete the election via HTTP DELETE endpoint and confirm 404 afterwards
      const delRes = await request(app)
        .delete(`/api/v1/ballots/${electionId}`)
        .set('Authorization', authHeader);
      expect(delRes.status).toBe(200);
      expect(delRes.body.success).toBe(true);
      expect(delRes.body.data.deletedId).toBe(electionId);

      const verifyGoneRes = await request(app)
        .get(`/api/v1/ballots/${electionId}`)
        .set('Authorization', authHeader);
      expect(verifyGoneRes.status).toBe(404);
    } finally {
      await prisma.user.delete({ where: { id: admin.id } }).catch(() => {});
    }
  });
});
