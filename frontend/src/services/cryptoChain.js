import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

export const GENESIS_HASH = 'GENESIS_0000000000000000';

const EXCLUDED_FIELDS = new Set([
  'prev_hash',
  'record_hash',
  'prevHash',
  'hash',
  'evidence_clip_ref',
  'evidenceSnapshot',
  'evidence_snapshot',
  'bus',
  'driver',
  'location',
  'details',
  'severity',
  'timestamp_server',
  'arrived_late',
  'status',
  'time',
  'id',
  'created_at',
  'synced',
  'synced_at',
  'payload_details',
]);

/**
 * Pure JavaScript synchronous SHA-256 hex digest using @noble/hashes.
 * Works everywhere: HTTPS, HTTP, Node, Web Workers, mobile edge browsers.
 *
 * @param {string|Uint8Array} data
 * @returns {string} 64-character lowercase hex string
 */
export function sha256Hex(data) {
  const bytes = typeof data === 'string' ? utf8ToBytes(data) : data;
  return bytesToHex(sha256(bytes));
}

/**
 * Synchronously computes SHA-256 hex digest of an evidence snapshot string / data URL.
 * Returns 'NONE' if no snapshot exists (e.g. simulated events).
 *
 * @param {string|null|undefined} snapshot
 * @returns {string} 64-character lowercase hex digest or 'NONE'
 */
export function computeSnapshotHash(snapshot) {
  if (!snapshot || typeof snapshot !== 'string') return 'NONE';
  return sha256Hex(snapshot);
}

/**
 * Deterministic canonical JSON serialization matching backend/crypto_chain.py:
 * - Excludes chain metadata (prev_hash, record_hash, status, time, id)
 * - Keys sorted alphabetically
 * - Compact separators (no extra whitespace)
 * - Float normalization (rounded to 4 decimal places)
 * - Explicitly binds snapshot_hash (SHA-256 of snapshot), EAR, and MAR
 *
 * @param {Record<string, any>} payload
 * @returns {string}
 */
export function canonicalizePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return '{}';
  }

  const normalized = {};
  const keys = Object.keys(payload).sort();

  for (const k of keys) {
    if (EXCLUDED_FIELDS.has(k)) continue;

    const v = payload[k];
    if (v === undefined) continue;

    if (v instanceof Date) {
      normalized[k] = v.toISOString();
    } else if (typeof v === 'number') {
      if (Number.isFinite(v)) {
        normalized[k] = Number.isInteger(v) ? v : Math.round(v * 10000) / 10000;
      } else {
        normalized[k] = null;
      }
    } else {
      normalized[k] = v;
    }
  }

  // Bind EAR and MAR to payload (null if absent or not measured)
  if ('ear' in payload) {
    const earVal = payload.ear;
    normalized.ear = (typeof earVal === 'number' && Number.isFinite(earVal))
      ? Math.round(earVal * 10000) / 10000
      : (earVal ?? null);
  } else if (!('ear' in normalized)) {
    normalized.ear = null;
  }

  if ('mar' in payload) {
    const marVal = payload.mar;
    normalized.mar = (typeof marVal === 'number' && Number.isFinite(marVal))
      ? Math.round(marVal * 10000) / 10000
      : (marVal ?? null);
  } else if (!('mar' in normalized)) {
    normalized.mar = null;
  }

  // Bind snapshot_hash derived from evidence snapshot (or explicit snapshot_hash)
  const rawSnap = payload.evidenceSnapshot || payload.evidence_snapshot || payload.snapshot || null;
  if (rawSnap && typeof rawSnap === 'string') {
    normalized.snapshot_hash = computeSnapshotHash(rawSnap);
  } else if (payload.snapshot_hash) {
    normalized.snapshot_hash = payload.snapshot_hash;
  } else {
    normalized.snapshot_hash = 'NONE';
  }

  // Deterministic JSON stringify with sorted keys
  const sortedKeys = Object.keys(normalized).sort();
  const sortedObj = {};
  for (const k of sortedKeys) {
    sortedObj[k] = normalized[k];
  }

  return JSON.stringify(sortedObj);
}

/**
 * Computes deterministic SHA-256 hash matching backend:
 * record_hash = SHA256(prev_hash + canonical_json(payload))
 *
 * @param {string} prevHash
 * @param {Record<string, any>} payload
 * @returns {string} 64-character lowercase hex digest
 */
export function computeRecordHash(prevHash, payload) {
  const canonicalBody = canonicalizePayload(payload);
  const preimage = `${prevHash || GENESIS_HASH}${canonicalBody}`;
  return sha256Hex(preimage);
}

/**
 * Validates cryptographic integrity of a Blackbox record chain.
 * Recomputes every hash from stored fields and verifies prevHash links.
 *
 * @param {Array<Record<string, any>>} records
 * @returns {{ valid: boolean, totalRecords: number, tamperedSeqNo: number|null, firstBrokenRecord: Record<string, any>|null, reason: string|null, details: Array<any> }}
 */
export function verifyBlackboxChain(records = []) {
  if (!records || records.length === 0) {
    return {
      valid: true,
      totalRecords: 0,
      tamperedSeqNo: null,
      firstBrokenRecord: null,
      reason: null,
      details: [],
    };
  }

  const sorted = [...records].sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));

  let chainIntact = true;
  let tamperedSeqNo = null;
  let firstBrokenRecord = null;
  let primaryReason = null;
  let expectedPrevHash = GENESIS_HASH;
  const details = [];

  for (let i = 0; i < sorted.length; i++) {
    const rec = sorted[i];
    const seq = Number(rec.seq != null ? rec.seq : i + 1);
    const storedPrevHash = rec.prevHash || rec.prev_hash || '';
    const storedHash = rec.hash || rec.record_hash || '';

    const recomputedHash = computeRecordHash(storedPrevHash, rec);

    let isValid = true;
    let reason = null;

    // Check prevHash link
    if (storedPrevHash !== expectedPrevHash) {
      isValid = false;
      reason = `Broken chain link at record #${seq}: prevHash mismatch. Expected ${expectedPrevHash.slice(0, 12)}..., got ${storedPrevHash.slice(0, 12)}...`;
    }
    // Check payload tampering
    else if (recomputedHash !== storedHash) {
      isValid = false;
      reason = `Data tampering detected at record #${seq}! Recorded payload values (speed: ${rec.speed} km/h, safe: ${rec.safeSpeed} km/h, EAR: ${rec.ear ?? 'n/a'}, MAR: ${rec.mar ?? 'n/a'}, event: "${rec.event}") do not match recorded cryptographic hash.`;
    }

    if (!isValid && chainIntact) {
      chainIntact = false;
      tamperedSeqNo = seq;
      firstBrokenRecord = rec;
      primaryReason = reason;
    }

    details.push({
      seq,
      storedHash,
      recomputedHash,
      prevHash: storedPrevHash,
      valid: isValid,
      reason,
    });

    // Advance expected prevHash link
    expectedPrevHash = storedHash;
  }

  return {
    valid: chainIntact,
    totalRecords: sorted.length,
    tamperedSeqNo,
    firstBrokenRecord,
    reason: primaryReason,
    details,
  };
}
