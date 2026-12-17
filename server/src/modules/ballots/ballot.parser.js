import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import csvParser from 'csv-parser';
import { PDFParse } from 'pdf-parse';
import { createWorker } from 'tesseract.js';

const TESSERACT_CACHE_DIR = path.join(os.tmpdir(), 'limesurvey-tesseract-cache');

function normalize(val) {
  return String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Matches a single token string against locked election parties (by shortCode, name, or candidateName).
 */
export function matchPartyByToken(rawToken, parties) {
  const token = normalize(rawToken);
  if (!token) return null;

  // 1. Exact shortCode match
  const byCodeExact = parties.find(
    (p) => p.shortCode && normalize(p.shortCode) === token
  );
  if (byCodeExact) return byCodeExact;

  // 2. Exact party name match
  const byNameExact = parties.find((p) => normalize(p.name) === token);
  if (byNameExact) return byNameExact;

  // 3. Exact candidate name match
  const byCandidateExact = parties.find(
    (p) => p.candidateName && normalize(p.candidateName) === token
  );
  if (byCandidateExact) return byCandidateExact;

  // 4. Combined string format like "Democratic Party (DEM)"
  const combinedMatch = parties.find((p) => {
    const pName = normalize(p.name);
    const pCode = p.shortCode ? normalize(p.shortCode) : '';
    return token.includes(pName) || (pCode && new RegExp(`\\(${escapeRegExp(pCode)}\\)`, 'i').test(token));
  });
  return combinedMatch || null;
}

/**
 * Matches marked selections inside free/structured text lines (used for PDF text & OCR).
 */
function extractMarkedPartiesFromText(rawText, parties, requireMark = true) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const matchedIds = new Set();
  const matchedLines = [];

  // Checkmark / selected indicators (case-insensitive)
  const markRegex = /(\[x\]|\(x\)|☑|✓|✔|✅|●|■|\[\*\]|\bx\s*[\]|):-]|\bselected\s*:|\bvote\s*:|\bchoice\s*:|\bvoted\s+for\s*:)/i;
  const blankBoxRegex = /\[\s*\]|\(\s*\)|☐/;

  for (const line of lines) {
    const hasMark = markRegex.test(line);
    const isOnlyBlankBox = blankBoxRegex.test(line) && !hasMark;
    if (requireMark && !hasMark) continue;
    if (isOnlyBlankBox) continue;

    // Strip the mark prefix/token so an 'X' mark doesn't affect matching
    const cleanLine = line
      .replace(/\[x\]|\(x\)|☑|✓|✔|✅|●|■|\[\*\]/gi, ' ')
      .replace(/\b(selected|vote|choice|voted\s+for)\s*:/gi, ' ');
    const normLine = normalize(cleanLine);

    for (const party of parties) {
      const pName = normalize(party.name);
      const pCode = party.shortCode ? normalize(party.shortCode) : '';
      const pCand = party.candidateName ? normalize(party.candidateName) : '';

      const matchesName = pName && normLine.includes(pName);
      const matchesCode =
        pCode && new RegExp(`(^|[^a-z0-9])${escapeRegExp(pCode)}([^a-z0-9]|$)`, 'i').test(cleanLine);
      const matchesCand = pCand && normLine.includes(pCand);

      if (matchesName || matchesCode || matchesCand) {
        matchedIds.add(party.id);
        matchedLines.push(line);
      }
    }
  }

  return {
    matchedParties: parties.filter((p) => matchedIds.has(p.id)),
    matchedLines,
  };
}

/**
 * Parses a CSV ballot batch buffer deterministically.
 */
export async function parseCsvBallot(buffer, parties, maxSelections = 1) {
  const rows = await new Promise((resolve, reject) => {
    const parsedRows = [];
    Readable.from(buffer)
      .pipe(
        csvParser({
          mapHeaders: ({ header }) => String(header || '').trim().toLowerCase(),
        })
      )
      .on('data', (row) => parsedRows.push(row))
      .on('end', () => resolve(parsedRows))
      .on('error', (err) => reject(err));
  });

  if (rows.length === 0) {
    return {
      rawExtractedText: buffer.toString('utf8').slice(0, 4000),
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'NEEDS_ADJUDICATION',
          extractionMethod: 'CSV',
          confidenceScore: 0,
          auditMetadata: { reason: 'CSV file contained no data rows.' },
        },
      ],
    };
  }

  const votes = [];
  rows.forEach((row, idx) => {
    const rowIndex = idx + 1;
    const rawVoteField =
      row.selected_party ??
      row.party ??
      row.vote ??
      row.selection ??
      row.choice ??
      row.party_code ??
      row.candidate ??
      '';
    const ballotId = row.ballot_id || row.id || `ROW-${rowIndex}`;
    const trimmed = String(rawVoteField || '').trim();
    const normVal = normalize(trimmed);

    if (!trimmed || normVal === 'blank' || normVal === 'none' || normVal === 'undervote') {
      votes.push({
        rowIndex,
        partyId: null,
        status: 'UNDERVOTE',
        extractionMethod: 'CSV',
        confidenceScore: 100,
        auditMetadata: { ballotId, rawRow: row, reason: 'Blank or explicit undervote selection.' },
      });
      return;
    }

    if (normVal === 'overvote') {
      votes.push({
        rowIndex,
        partyId: null,
        status: 'OVERVOTE',
        extractionMethod: 'CSV',
        confidenceScore: 100,
        auditMetadata: { ballotId, rawRow: row, reason: 'Explicit overvote marker in CSV.' },
      });
      return;
    }

    const parts = trimmed
      .split(/[,;|]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const matched = [];
    const unrecognized = [];
    const seenIds = new Set();

    for (const part of parts) {
      const party = matchPartyByToken(part, parties);
      if (party) {
        if (!seenIds.has(party.id)) {
          seenIds.add(party.id);
          matched.push(party);
        }
      } else {
        unrecognized.push(part);
      }
    }

    if (matched.length > maxSelections) {
      votes.push({
        rowIndex,
        partyId: null,
        status: 'OVERVOTE',
        extractionMethod: 'CSV',
        confidenceScore: 100,
        auditMetadata: {
          ballotId,
          rawRow: row,
          matchedPartyIds: matched.map((m) => m.id),
          reason: `Selected ${matched.length} parties, exceeding max_selections (${maxSelections}).`,
        },
      });
      return;
    }

    if (unrecognized.length > 0 || matched.length === 0) {
      votes.push({
        rowIndex,
        partyId: null,
        status: 'NEEDS_ADJUDICATION',
        extractionMethod: 'CSV',
        confidenceScore: 40,
        auditMetadata: {
          ballotId,
          rawRow: row,
          unrecognizedTokens: unrecognized,
          reason: `Unrecognized party entry: "${trimmed}"`,
        },
      });
      return;
    }

    // Valid selection(s) within maxSelections
    matched.forEach((party, selIdx) => {
      votes.push({
        rowIndex,
        partyId: party.id,
        status: 'COUNTED',
        extractionMethod: 'CSV',
        confidenceScore: 100,
        auditMetadata: {
          ballotId,
          selectionIndex: selIdx + 1,
          rawRow: row,
        },
      });
    });
  });

  return {
    rawExtractedText: buffer.toString('utf8').slice(0, 8000),
    votes,
  };
}

/**
 * Parses an uploaded PDF ballot (embedded text via pdf-parse; routes scanned/ambiguous PDFs safely).
 */
export async function parsePdfBallot(buffer, parties, maxSelections = 1) {
  let rawText = '';
  try {
    const parser = new PDFParse({ data: buffer });
    const parsed = await parser.getText();
    rawText = (parsed?.text || '').trim();
    await parser.destroy();
  } catch (err) {
    return {
      rawExtractedText: '',
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'NEEDS_ADJUDICATION',
          extractionMethod: 'PDF_TEXT',
          confidenceScore: 0,
          auditMetadata: {
            reason: `PDF parsing fallback to manual adjudication: ${err.message}`,
          },
        },
      ],
    };
  }

  // Scanned image PDF without selectable text
  if (!rawText || rawText.length < 5) {
    return {
      rawExtractedText: '',
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'NEEDS_ADJUDICATION',
          extractionMethod: 'PDF_TEXT',
          confidenceScore: 0,
          auditMetadata: {
            reason: 'PDF contains no selectable text (scanned image ballot); routed for visual adjudication.',
          },
        },
      ],
    };
  }

  // Check for explicit undervote / blank ballot marker
  if (/\b(selected\s*:\s*none|undervote|blank\s+ballot)\b/i.test(rawText)) {
    return {
      rawExtractedText: rawText,
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'UNDERVOTE',
          extractionMethod: 'PDF_TEXT',
          confidenceScore: 95,
          auditMetadata: {
            snippet: rawText.slice(0, 600),
            reason: 'Explicit blank / undervote indicator found in PDF text.',
          },
        },
      ],
    };
  }

  const { matchedParties, matchedLines } = extractMarkedPartiesFromText(rawText, parties, true);

  if (matchedParties.length === 0) {
    return {
      rawExtractedText: rawText,
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'NEEDS_ADJUDICATION',
          extractionMethod: 'PDF_TEXT',
          confidenceScore: 30,
          auditMetadata: {
            snippet: rawText.slice(0, 600),
            reason: 'No unambiguous selection mark ([X], ✓, Selected:) matched a locked party in PDF text.',
          },
        },
      ],
    };
  }

  if (matchedParties.length > maxSelections) {
    return {
      rawExtractedText: rawText,
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'OVERVOTE',
          extractionMethod: 'PDF_TEXT',
          confidenceScore: 94,
          auditMetadata: {
            matchedPartyIds: matchedParties.map((p) => p.id),
            matchedLines,
            snippet: rawText.slice(0, 600),
            reason: `Detected ${matchedParties.length} marked parties exceeding max_selections (${maxSelections}).`,
          },
        },
      ],
    };
  }

  return {
    rawExtractedText: rawText,
    votes: matchedParties.map((party, idx) => ({
      rowIndex: 1,
      partyId: party.id,
      status: 'COUNTED',
      extractionMethod: 'PDF_TEXT',
      confidenceScore: 96,
      auditMetadata: {
        selectionIndex: idx + 1,
        matchedLines,
        snippet: rawText.slice(0, 600),
      },
    })),
  };
}

/**
 * Parses a scanned .png image ballot using Tesseract OCR.js.
 */
export async function parsePngBallot(buffer, parties, maxSelections = 1) {
  let rawText = '';
  let confidence = 0;

  let worker = null;
  try {
    worker = await createWorker('eng', 1, {
      cachePath: TESSERACT_CACHE_DIR,
    });
    const result = await worker.recognize(buffer);
    rawText = (result?.data?.text || '').trim();
    confidence = Number(result?.data?.confidence || 0);
  } catch (err) {
    return {
      rawExtractedText: '',
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'NEEDS_ADJUDICATION',
          extractionMethod: 'OCR',
          confidenceScore: 0,
          auditMetadata: {
            reason: `OCR engine fallback to manual adjudication: ${err.message}`,
          },
        },
      ],
    };
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }

  if (!rawText) {
    return {
      rawExtractedText: '',
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'NEEDS_ADJUDICATION',
          extractionMethod: 'OCR',
          confidenceScore: confidence,
          auditMetadata: {
            ocrConfidence: confidence,
            reason: 'OCR extracted no readable text from image; routed for manual adjudication.',
          },
        },
      ],
    };
  }

  // First try marked-line extraction ([X], ✓, Selected:, X Party)
  const { matchedParties, matchedLines } = extractMarkedPartiesFromText(rawText, parties, true);

  if (matchedParties.length > maxSelections) {
    return {
      rawExtractedText: rawText,
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'OVERVOTE',
          extractionMethod: 'OCR',
          confidenceScore: confidence,
          auditMetadata: {
            ocrConfidence: confidence,
            matchedPartyIds: matchedParties.map((p) => p.id),
            matchedLines,
            ocrSnippet: rawText.slice(0, 600),
            reason: `OCR detected ${matchedParties.length} marked parties exceeding max_selections (${maxSelections}).`,
          },
        },
      ],
    };
  }

  if (matchedParties.length >= 1 && matchedParties.length <= maxSelections && confidence >= 65) {
    return {
      rawExtractedText: rawText,
      votes: matchedParties.map((party, idx) => ({
        rowIndex: 1,
        partyId: party.id,
        status: 'COUNTED',
        extractionMethod: 'OCR',
        confidenceScore: confidence,
        auditMetadata: {
          selectionIndex: idx + 1,
          ocrConfidence: confidence,
          matchedLines,
          ocrSnippet: rawText.slice(0, 600),
        },
      })),
    };
  }

  return {
    rawExtractedText: rawText,
    votes: [
      {
        rowIndex: 1,
        partyId: null,
        status: 'NEEDS_ADJUDICATION',
        extractionMethod: 'OCR',
        confidenceScore: confidence,
        auditMetadata: {
          ocrConfidence: confidence,
          matchedPartiesCandidate: matchedParties.map((p) => ({ id: p.id, name: p.name })),
          matchedLines,
          ocrSnippet: rawText.slice(0, 600),
          reason:
            matchedParties.length === 0
              ? 'No clear mark adjacent to a locked party detected by OCR.'
              : `OCR confidence (${confidence.toFixed(1)}%) below auto-count threshold (65%); requires visual review.`,
        },
      },
    ],
  };
}
