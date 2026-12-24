import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import csvParser from 'csv-parser';
import jsQR from 'jsqr';
import { PDFParse } from 'pdf-parse';
import { PNG } from 'pngjs';
import { createWorker } from 'tesseract.js';

const TESSERACT_CACHE_DIR = path.join(os.tmpdir(), 'limesurvey-tesseract-cache');

/**
 * Decodes a QR code embedded in a PNG ballot image buffer (returns payload string or null).
 */
export function decodeQrFromPng(buffer) {
  try {
    const png = PNG.sync.read(buffer);
    if (!png || !png.data || !png.width || !png.height) return null;
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height, {
      inversionAttempts: 'attemptBoth',
    });
    return decoded?.data ? String(decoded.data).trim() : null;
  } catch {
    return null;
  }
}

/**
 * Extracts machine-readable election codes from QR payloads or header/footer text.
 */
export function extractElectionCodesFromText(text) {
  const src = String(text || '');
  if (!src.trim()) return [];

  const found = new Set();
  const patterns = [
    /LS-BALLOT[:|\s]+([A-Z0-9-]{6,32})/gi,
    /(?:ELECTION[-_\s]*CODE|VERIFICATION\s+CODE)\s*[:=]\s*([A-Z0-9-]{6,32})/gi,
    /\b((?:LS|VX)-\d{4}-[A-Z0-9]{2,4}-[A-Z0-9]{4,10})\b/gi,
  ];

  for (const rx of patterns) {
    let m;
    while ((m = rx.exec(src)) !== null) {
      if (m[1]) {
        found.add(m[1].trim().toUpperCase());
      }
    }
  }
  return Array.from(found);
}

/**
 * Verifies decoded QR payload and extracted ballot text against the expected electionCode.
 */
export function verifyElectionCodeGuard({ expectedElectionCode, qrPayload = null, rawText = '' }) {
  if (!expectedElectionCode) {
    return {
      verified: false,
      mismatch: false,
      status: 'SKIPPED',
      expectedElectionCode: null,
      detectedCodes: [],
      method: null,
      qrPayload: qrPayload || null,
    };
  }

  const expected = String(expectedElectionCode).trim().toUpperCase();
  const qrCodes = qrPayload ? extractElectionCodesFromText(qrPayload) : [];
  const textCodes = rawText ? extractElectionCodesFromText(rawText) : [];
  const detectedCodes = Array.from(new Set([...qrCodes, ...textCodes]));

  if (detectedCodes.length === 0) {
    return {
      verified: false,
      mismatch: false,
      status: 'NO_HEADER_CODE',
      expectedElectionCode: expected,
      detectedCodes: [],
      method: null,
      qrPayload: qrPayload || null,
    };
  }

  const qrMatches = qrCodes.includes(expected);
  const textMatches = textCodes.includes(expected);
  const hasOtherCode = detectedCodes.some((c) => c !== expected);

  if (detectedCodes.includes(expected) && !hasOtherCode) {
    return {
      verified: true,
      mismatch: false,
      status: 'VERIFIED_MATCH',
      expectedElectionCode: expected,
      detectedCodes,
      method: qrMatches && textMatches ? 'QR_AND_HEADER' : qrMatches ? 'QR_CODE' : 'HEADER_TEXT',
      qrPayload: qrPayload || null,
    };
  }

  return {
    verified: false,
    mismatch: true,
    status: 'WRONG_ELECTION_MISMATCH',
    expectedElectionCode: expected,
    detectedCodes,
    method: qrCodes.length > 0 && !qrMatches ? 'QR_CODE' : 'HEADER_TEXT',
    qrPayload: qrPayload || null,
  };
}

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
 * Extracts ordered numbered preferences (e.g. "1. DEM", "Rank 1: Party", "[1] Party", "1st: Party")
 * from PDF text or OCR output for Ranked-Choice elections.
 */
function extractRankedPartiesFromText(rawText, parties) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rankEntries = [];
  const matchedLines = [];
  const duplicateRankNumbers = new Set();
  const seenRankNumbers = new Set();

  // Matches leading rank numbers: "1.", "1)", "[1]", "Rank 1:", "1st:", "#1"
  const rankPrefixRegex = /^(?:\[\s*(\d{1,2})\s*\]|\(\s*(\d{1,2})\s*\)|(?:rank|choice|pref)\s*#?\s*(\d{1,2})\s*[:.\-)]?|#(\d{1,2})\b\s*[:.\-)]?|(\d{1,2})(?:st|nd|rd|th)?\s*[.):\-])\s+(.+)$/i;

  for (const line of lines) {
    const match = line.match(rankPrefixRegex);
    if (!match) continue;

    const rankNum = parseInt(
      match[1] || match[2] || match[3] || match[4] || match[5],
      10
    );
    const remainder = (match[6] || '').trim();
    if (!rankNum || rankNum < 1 || rankNum > 30 || !remainder) continue;

    const party = matchPartyByToken(remainder, parties);
    if (!party) continue;

    if (seenRankNumbers.has(rankNum)) {
      duplicateRankNumbers.add(rankNum);
    }
    seenRankNumbers.add(rankNum);
    rankEntries.push({ rankNum, party, line });
    matchedLines.push(line);
  }

  rankEntries.sort((a, b) => a.rankNum - b.rankNum);

  const rankedParties = [];
  const seenPartyIds = new Set();
  for (const entry of rankEntries) {
    if (!seenPartyIds.has(entry.party.id)) {
      seenPartyIds.add(entry.party.id);
      rankedParties.push(entry.party);
    }
  }

  return {
    rankedParties,
    matchedLines,
    hasDuplicateRankNumbers: duplicateRankNumbers.size > 0,
    duplicateRanks: Array.from(duplicateRankNumbers),
  };
}

function getRankedColumnsFromRow(row) {
  const rankCols = [];
  for (const key of Object.keys(row || {})) {
    const m = key.match(/^(?:rank|choice|pref|preference)[_\s-]*(\d{1,2})$|^(\d{1,2})(?:st|nd|rd|th)?(?:[_\s-]*(?:choice|rank))?$/i);
    if (m) {
      const rankNum = parseInt(m[1] || m[2], 10);
      if (rankNum >= 1 && rankNum <= 30) {
        rankCols.push({ key, rankNum });
      }
    }
  }
  rankCols.sort((a, b) => a.rankNum - b.rankNum);
  return rankCols;
}

/**
 * Parses a CSV ballot batch buffer deterministically.
 */
export async function parseCsvBallot(
  buffer,
  parties,
  maxSelections = 1,
  votingRule = 'PLURALITY',
  expectedElectionCode = null
) {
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
    const ballotId = row.ballot_id || row.id || `ROW-${rowIndex}`;

    // Optional Wrong-Election Guard check if CSV includes an election_code column
    const rowCodeRaw = row.election_code ?? row.electioncode ?? '';
    const rowCode = String(rowCodeRaw || '').trim().toUpperCase();
    if (expectedElectionCode && rowCode && rowCode !== String(expectedElectionCode).trim().toUpperCase()) {
      votes.push({
        rowIndex,
        partyId: null,
        status: 'NEEDS_ADJUDICATION',
        extractionMethod: 'CSV',
        confidenceScore: 0,
        auditMetadata: {
          ballotId,
          rawRow: row,
          wrongElectionMismatch: true,
          electionGuard: {
            verified: false,
            mismatch: true,
            status: 'WRONG_ELECTION_MISMATCH',
            expectedElectionCode: String(expectedElectionCode).trim().toUpperCase(),
            detectedCodes: [rowCode],
            method: 'CSV_COLUMN',
          },
          reason: `Wrong-Election Guard: CSV row election_code "${rowCode}" does not match expected "${expectedElectionCode}".`,
        },
      });
      return;
    }

    if (votingRule === 'RANKED_CHOICE') {
      const rankCols = getRankedColumnsFromRow(row);
      const rankedParties = [];
      const seenPartyIds = new Set();
      const unrecognized = [];
      let multiInSingleRank = false;

      if (rankCols.length > 0) {
        for (const col of rankCols) {
          const cell = String(row[col.key] || '').trim();
          const normCell = normalize(cell);
          if (!cell || normCell === 'blank' || normCell === 'none' || normCell === 'undervote') {
            continue;
          }
          if (normCell === 'overvote') {
            multiInSingleRank = true;
            break;
          }
          const subTokens = cell.split(/[,;|]+/).map((s) => s.trim()).filter(Boolean);
          if (subTokens.length > 1) {
            multiInSingleRank = true;
            break;
          }
          const party = matchPartyByToken(subTokens[0], parties);
          if (!party) {
            unrecognized.push(cell);
          } else if (!seenPartyIds.has(party.id)) {
            seenPartyIds.add(party.id);
            rankedParties.push(party);
          }
        }
      } else {
        const rawOrder =
          row.ranked_choices ??
          row.rankings ??
          row.preferences ??
          row.selected_party ??
          row.party ??
          row.vote ??
          row.selection ??
          row.choice ??
          '';
        const trimmedOrder = String(rawOrder || '').trim();
        const normOrder = normalize(trimmedOrder);
        if (normOrder === 'overvote') {
          multiInSingleRank = true;
        } else if (trimmedOrder && normOrder !== 'blank' && normOrder !== 'none' && normOrder !== 'undervote') {
          const tokens = trimmedOrder.split(/[>,;|]+/).map((s) => s.trim()).filter(Boolean);
          for (const tok of tokens) {
            const cleanedTok = tok.replace(/^\d+\s*[:.)\-]\s*/, '').trim();
            const party = matchPartyByToken(cleanedTok, parties);
            if (!party) {
              unrecognized.push(tok);
            } else if (!seenPartyIds.has(party.id)) {
              seenPartyIds.add(party.id);
              rankedParties.push(party);
            }
          }
        }
      }

      if (multiInSingleRank || rankedParties.length > maxSelections) {
        votes.push({
          rowIndex,
          partyId: null,
          status: 'OVERVOTE',
          extractionMethod: 'CSV',
          confidenceScore: 100,
          auditMetadata: {
            ballotId,
            rawRow: row,
            reason: multiInSingleRank
              ? 'Multiple parties assigned to the same rank column.'
              : `Ranked ${rankedParties.length} choices, exceeding maximum allowed ranks (${maxSelections}).`,
          },
        });
        return;
      }

      if (unrecognized.length > 0) {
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
            reason: `Unrecognized party in ranked ballot: "${unrecognized.join(', ')}"`,
          },
        });
        return;
      }

      if (rankedParties.length === 0) {
        votes.push({
          rowIndex,
          partyId: null,
          status: 'UNDERVOTE',
          extractionMethod: 'CSV',
          confidenceScore: 100,
          auditMetadata: { ballotId, rawRow: row, reason: 'No ranked preferences provided (Undervote).' },
        });
        return;
      }

      votes.push({
        rowIndex,
        partyId: rankedParties[0].id,
        status: 'COUNTED',
        extractionMethod: 'CSV',
        confidenceScore: 100,
        auditMetadata: {
          ballotId,
          votingRule: 'RANKED_CHOICE',
          rankedPartyIds: rankedParties.map((p) => p.id),
          rankedChoices: rankedParties.map((p) => p.shortCode || p.name),
          rawRow: row,
        },
      });
      return;
    }

    const rawVoteField =
      row.selected_party ??
      row.party ??
      row.vote ??
      row.selection ??
      row.choice ??
      row.party_code ??
      row.candidate ??
      '';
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
export async function parsePdfBallot(
  buffer,
  parties,
  maxSelections = 1,
  votingRule = 'PLURALITY',
  expectedElectionCode = null
) {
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
            electionGuard: verifyElectionCodeGuard({ expectedElectionCode, rawText: '' }),
            reason: 'PDF contains no selectable text (scanned image ballot); routed for visual adjudication.',
          },
        },
      ],
    };
  }

  // Wrong-Election Guard check on machine-readable header/footer code in PDF text
  const guard = verifyElectionCodeGuard({ expectedElectionCode, rawText });
  if (guard.mismatch) {
    return {
      rawExtractedText: rawText,
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'NEEDS_ADJUDICATION',
          extractionMethod: 'PDF_TEXT',
          confidenceScore: 0,
          auditMetadata: {
            wrongElectionMismatch: true,
            electionGuard: guard,
            snippet: rawText.slice(0, 600),
            reason: `Wrong-Election Guard: PDF ballot carries election code "${guard.detectedCodes.join(', ')}" instead of "${guard.expectedElectionCode}".`,
          },
        },
      ],
    };
  }

  const withGuard = (votesList) =>
    votesList.map((v) => ({
      ...v,
      auditMetadata: {
        ...(v.auditMetadata || {}),
        electionGuard: guard,
      },
    }));

  // Check for explicit undervote / blank ballot marker
  if (/\b(selected\s*:\s*none|undervote|blank\s+ballot)\b/i.test(rawText)) {
    return {
      rawExtractedText: rawText,
      votes: withGuard([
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
      ]),
    };
  }

  if (votingRule === 'RANKED_CHOICE') {
    const { rankedParties, matchedLines, hasDuplicateRankNumbers, duplicateRanks } =
      extractRankedPartiesFromText(rawText, parties);

    if (hasDuplicateRankNumbers || rankedParties.length > maxSelections) {
      return {
        rawExtractedText: rawText,
        votes: withGuard([
          {
            rowIndex: 1,
            partyId: null,
            status: 'OVERVOTE',
            extractionMethod: 'PDF_TEXT',
            confidenceScore: 92,
            auditMetadata: {
              matchedLines,
              snippet: rawText.slice(0, 600),
              reason: hasDuplicateRankNumbers
                ? `Duplicate rank assignment detected for rank(s): ${duplicateRanks.join(', ')}.`
                : `Ranked ${rankedParties.length} choices exceeding max allowed (${maxSelections}).`,
            },
          },
        ]),
      };
    }

    if (rankedParties.length === 0) {
      return {
        rawExtractedText: rawText,
        votes: withGuard([
          {
            rowIndex: 1,
            partyId: null,
            status: 'NEEDS_ADJUDICATION',
            extractionMethod: 'PDF_TEXT',
            confidenceScore: 30,
            auditMetadata: {
              snippet: rawText.slice(0, 600),
              reason: 'No unambiguous numbered rank lines (e.g. "1. Party", "Rank 1: Party") detected in PDF.',
            },
          },
        ]),
      };
    }

    return {
      rawExtractedText: rawText,
      votes: withGuard([
        {
          rowIndex: 1,
          partyId: rankedParties[0].id,
          status: 'COUNTED',
          extractionMethod: 'PDF_TEXT',
          confidenceScore: 95,
          auditMetadata: {
            votingRule: 'RANKED_CHOICE',
            rankedPartyIds: rankedParties.map((p) => p.id),
            rankedChoices: rankedParties.map((p) => p.shortCode || p.name),
            matchedLines,
            snippet: rawText.slice(0, 600),
          },
        },
      ]),
    };
  }

  const { matchedParties, matchedLines } = extractMarkedPartiesFromText(rawText, parties, true);

  if (matchedParties.length === 0) {
    return {
      rawExtractedText: rawText,
      votes: withGuard([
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
      ]),
    };
  }

  if (matchedParties.length > maxSelections) {
    return {
      rawExtractedText: rawText,
      votes: withGuard([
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
      ]),
    };
  }

  return {
    rawExtractedText: rawText,
    votes: withGuard(
      matchedParties.map((party, idx) => ({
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
      }))
    ),
  };
}

/**
 * Parses a scanned .png image ballot using QR decoding (jsQR) + Tesseract OCR.js.
 */
export async function parsePngBallot(
  buffer,
  parties,
  maxSelections = 1,
  votingRule = 'PLURALITY',
  expectedElectionCode = null
) {
  const qrPayload = decodeQrFromPng(buffer);
  const qrEarlyGuard = verifyElectionCodeGuard({
    expectedElectionCode,
    qrPayload,
    rawText: '',
  });

  if (qrEarlyGuard.mismatch) {
    return {
      rawExtractedText: qrPayload ? `[QR] ${qrPayload}` : '',
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'NEEDS_ADJUDICATION',
          extractionMethod: 'OCR',
          confidenceScore: 0,
          auditMetadata: {
            wrongElectionMismatch: true,
            electionGuard: qrEarlyGuard,
            reason: `Wrong-Election Guard (QR): Embedded QR code carries "${qrEarlyGuard.detectedCodes.join(', ')}" instead of "${qrEarlyGuard.expectedElectionCode}".`,
          },
        },
      ],
    };
  }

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
      rawExtractedText: qrPayload ? `[QR] ${qrPayload}` : '',
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'NEEDS_ADJUDICATION',
          extractionMethod: 'OCR',
          confidenceScore: 0,
          auditMetadata: {
            electionGuard: qrEarlyGuard,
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

  const guard = verifyElectionCodeGuard({ expectedElectionCode, qrPayload, rawText });
  if (guard.mismatch) {
    return {
      rawExtractedText: rawText || (qrPayload ? `[QR] ${qrPayload}` : ''),
      votes: [
        {
          rowIndex: 1,
          partyId: null,
          status: 'NEEDS_ADJUDICATION',
          extractionMethod: 'OCR',
          confidenceScore: 0,
          auditMetadata: {
            wrongElectionMismatch: true,
            electionGuard: guard,
            ocrConfidence: confidence,
            ocrSnippet: rawText.slice(0, 600),
            reason: `Wrong-Election Guard: Scanned ballot carries election code "${guard.detectedCodes.join(', ')}" instead of "${guard.expectedElectionCode}".`,
          },
        },
      ],
    };
  }

  const withGuard = (votesList) =>
    votesList.map((v) => ({
      ...v,
      auditMetadata: {
        ...(v.auditMetadata || {}),
        electionGuard: guard,
      },
    }));

  if (!rawText) {
    return {
      rawExtractedText: qrPayload ? `[QR] ${qrPayload}` : '',
      votes: withGuard([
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
      ]),
    };
  }

  if (votingRule === 'RANKED_CHOICE') {
    const { rankedParties, matchedLines, hasDuplicateRankNumbers, duplicateRanks } =
      extractRankedPartiesFromText(rawText, parties);

    if (hasDuplicateRankNumbers || rankedParties.length > maxSelections) {
      return {
        rawExtractedText: rawText,
        votes: withGuard([
          {
            rowIndex: 1,
            partyId: null,
            status: 'OVERVOTE',
            extractionMethod: 'OCR',
            confidenceScore: confidence,
            auditMetadata: {
              ocrConfidence: confidence,
              matchedLines,
              ocrSnippet: rawText.slice(0, 600),
              reason: hasDuplicateRankNumbers
                ? `OCR detected duplicate rank assignment(s): ${duplicateRanks.join(', ')}.`
                : `OCR detected ${rankedParties.length} ranked choices exceeding max allowed (${maxSelections}).`,
            },
          },
        ]),
      };
    }

    if (rankedParties.length >= 1 && confidence >= 65) {
      return {
        rawExtractedText: rawText,
        votes: withGuard([
          {
            rowIndex: 1,
            partyId: rankedParties[0].id,
            status: 'COUNTED',
            extractionMethod: 'OCR',
            confidenceScore: confidence,
            auditMetadata: {
              votingRule: 'RANKED_CHOICE',
              rankedPartyIds: rankedParties.map((p) => p.id),
              rankedChoices: rankedParties.map((p) => p.shortCode || p.name),
              ocrConfidence: confidence,
              matchedLines,
              ocrSnippet: rawText.slice(0, 600),
            },
          },
        ]),
      };
    }

    return {
      rawExtractedText: rawText,
      votes: withGuard([
        {
          rowIndex: 1,
          partyId: null,
          status: 'NEEDS_ADJUDICATION',
          extractionMethod: 'OCR',
          confidenceScore: confidence,
          auditMetadata: {
            ocrConfidence: confidence,
            matchedPartiesCandidate: rankedParties.map((p) => ({ id: p.id, name: p.name })),
            matchedLines,
            ocrSnippet: rawText.slice(0, 600),
            reason:
              rankedParties.length === 0
                ? 'No clear numbered ranks detected next to locked parties by OCR.'
                : `OCR confidence (${confidence.toFixed(1)}%) below auto-count threshold (65%); requires visual review.`,
          },
        },
      ]),
    };
  }

  // First try marked-line extraction ([X], ✓, Selected:, X Party)
  const { matchedParties, matchedLines } = extractMarkedPartiesFromText(rawText, parties, true);

  if (matchedParties.length > maxSelections) {
    return {
      rawExtractedText: rawText,
      votes: withGuard([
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
      ]),
    };
  }

  if (matchedParties.length >= 1 && matchedParties.length <= maxSelections && confidence >= 65) {
    return {
      rawExtractedText: rawText,
      votes: withGuard(
        matchedParties.map((party, idx) => ({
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
        }))
      ),
    };
  }

  return {
    rawExtractedText: rawText,
    votes: withGuard([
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
    ]),
  };
}
