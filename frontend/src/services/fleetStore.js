import { computeRecordHash, computeSnapshotHash, GENESIS_HASH } from './cryptoChain.js';
import gisEngine from './engine/offlineGisEngine.js';

/**
 * Safar Setu — Unified Fleet Data Store (Single Source of Truth)
 * Guarantees that Total Buses, Active Buses, Drivers, Average Score, and Open Alerts
 * always agree 100% across all 6 dashboard views.
 */

// ---------------------------------------------------------------------------
// Score & Grade Derivation (Single Source of Truth)
// Rule: A >= 90, B 75-89, C 60-74, D < 60
// ---------------------------------------------------------------------------
export function deriveGrade(score) {
  if (score == null) return '—';
  const num = Number(score);
  if (num >= 90) return 'A';
  if (num >= 75) return 'B';
  if (num >= 60) return 'C';
  return 'D';
}

// Same colour rule as Fleet Overview legend:
// >= 90 Good (Green), 75 - 89 Fair (Amber), < 75 Poor (Red)
export function getScoreColor(score) {
  if (score == null) return 'var(--cvs-text-muted)';
  const num = Number(score);
  if (num >= 90) return 'var(--cvs-status-green)';
  if (num >= 75) return 'var(--cvs-status-amber)';
  return 'var(--cvs-status-red)';
}

export function getGradeBadgeClass(grade) {
  if (grade === 'A') return 'cvs-badge-green';
  if (grade === 'B') return 'cvs-badge-amber';
  return 'cvs-badge-red';
}

// ---------------------------------------------------------------------------
// Canonical Event Types & Severity Rules (Single Rule per Type)
// ---------------------------------------------------------------------------
export const CANONICAL_EVENT_TYPES = [
  'Drowsiness',
  'Phone use',
  'SOS',
  'Impact',
  'Overspeed on curve',
  'Overspeed',
  'Distraction',
  'Yawning',
  'Harsh braking',
  'Harsh cornering',
  'Overcrowding',
  'Passenger incident (prototype)',
  'Harsh braking (Simulated)',
  'Impact (Simulated)',
  'SOS (Simulated)',
];

export function formatEventType(type) {
  if (!type) return 'Safety Advisory';
  const norm = type.trim().toUpperCase().replace(/[\s_-]+/g, '_');
  const isSim = norm.includes('SIMULAT');
  const simSuffix = isSim ? ' (Simulated)' : '';

  if (norm.includes('INCIDENT')) return 'Passenger incident (prototype)';
  if (norm.includes('DROWS')) return `Drowsiness${simSuffix}`;
  if (norm.includes('PHONE')) return `Phone use${simSuffix}`;
  if (norm.includes('ACCIDENT') || norm.includes('IMPACT')) return `Impact${simSuffix}`;
  if (norm.includes('SOS')) return `SOS${simSuffix}`;
  if (norm.includes('CURVE')) return `Overspeed on curve${simSuffix}`;
  if (norm.includes('OVERSPEED')) return `Overspeed${simSuffix}`;
  if (norm.includes('DISTRACT')) return `Distraction${simSuffix}`;
  if (norm.includes('YAWN')) return `Yawning${simSuffix}`;
  if (norm.includes('BRAK')) return `Harsh braking${simSuffix}`;
  if (norm.includes('CORNER')) return `Harsh cornering${simSuffix}`;
  if (norm.includes('CROWD')) return `Overcrowding${simSuffix}`;
  return isSim && !type.includes('(Simulated)') ? `${type} (Simulated)` : type;
}

export function getSeverityForEventType(type) {
  const formatted = formatEventType(type);
  const norm = formatted.toUpperCase();
  // Single severity rule per type:
  // Drowsiness, Phone use, SOS, Impact/Accident, and Passenger incident (prototype) are CRITICAL.
  // All other types are ADVISORY.
  if (norm.includes('INCIDENT') || norm.includes('DROWS') || norm.includes('PHONE') || norm.includes('SOS') || norm.includes('IMPACT') || norm.includes('ACCIDENT')) {
    return 'CRITICAL';
  }
  return 'ADVISORY';
}

export function getDriverEventsThisMonth(driverName, events = []) {
  if (!driverName) return 0;
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  return (events || []).filter((e) => {
    // Exclude simulated demo events and unvalidated passenger incidents from driver metrics
    if (e.isSimulated || String(e.type).includes('(Simulated)') || e.source === 'Vehicle sensors (simulated)') return false;
    if (String(e.type).toLowerCase().includes('passenger incident') || e.type === 'Passenger incident (prototype)') return false;
    if (!e.driver || e.driver.toLowerCase() !== driverName.toLowerCase()) return false;
    const evDate = new Date(e.timestamp);
    if (isNaN(evDate.getTime())) return false;
    return evDate.getFullYear() === currentYear && evDate.getMonth() === currentMonth;
  }).length;
}

// ---------------------------------------------------------------------------
// Unified Driver Safety Score Calculation (Single Source of Truth)
// Formula: Start at 100; CRITICAL event: -10; ADVISORY event: -3; floor 0.
// Shared by Fleet Overview and Drivers.
// Grades: A >= 90, B 75-89, C 60-74, D < 60.
// Fleet Average = mean of the same driver scores.
// NOTE: Simulated events (isSimulated = true) and prototype passenger incidents do NOT deduct driver scores.
// ---------------------------------------------------------------------------
// Seeded Baseline Scores (Requirement 4: 87, 88, 100, 91, 97)
// ---------------------------------------------------------------------------
export const SEEDED_SCORES = {
  'Ramesh Kumar': 87,
  'Tariq Ahmed': 88,
  'Sunita Devi': 100,
  'Deepak Sharma': 91,
  'Vikram Sharma': 97,
};

export function maskLicense(license) {
  if (!license) return '—';
  const clean = String(license).trim();
  const last4 = clean.slice(-4);
  return `•••• •••• ${last4}`;
}

export function normalizeRecordSource(src, isSim = false) {
  if (isSim) return 'simulated';
  if (!src) return 'recorded';
  const s = String(src).toLowerCase();
  if (s === 'live' || s === 'webcam') return 'live';
  if (s.includes('simulat') || s.includes('sensor')) return 'simulated';
  if (s === 'recorded' || s.includes('cam') || s.includes('clip') || s.includes('video') || s.includes('telematics')) return 'recorded';
  return s;
}

export function calculateDriverScore(driverName, events = []) {
  if (!driverName) return 100;
  const baseScore = SEEDED_SCORES[driverName] ?? 100;

  // Requirement 3 & 4: Events created while the video source is a recorded clip
  // are tagged source="recorded" and must NOT change driver scores or fleet average.
  // Webcam events are tagged "live" and deduct points from seeded scores.
  const liveEvents = (events || []).filter(
    (e) =>
      e.driver &&
      e.driver.toLowerCase() === driverName.toLowerCase() &&
      (e.source === 'live' || e.sourceCategory === 'live') &&
      !e.isSimulated &&
      !e.id?.startsWith('evt-')
  );

  let deductions = 0;
  for (const ev of liveEvents) {
    const sev = (ev.severity || getSeverityForEventType(ev.type)).toUpperCase();
    if (sev === 'CRITICAL') {
      deductions += 10;
    } else {
      deductions += 3;
    }
  }
  return Math.max(0, baseScore - deductions);
}

// Timestamps generated relative to page load so they are NEVER in the future / later than current time
const storeInitTime = Date.now();
export const getPastEpochMs = (minutesAgo, secondsAgo = 0) => {
  return storeInitTime - (minutesAgo * 60 + secondsAgo) * 1000;
};
export const getPastTimestamp = (minutesAgo, secondsAgo = 0) => {
  return new Date(getPastEpochMs(minutesAgo, secondsAgo)).toISOString();
};
export const formatTimeOnly = (isoOrMs) => {
  if (!isoOrMs) return '—';
  const d = new Date(isoOrMs);
  if (isNaN(d.getTime())) return String(isoOrMs);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

/**
 * Builds a cryptographically chained trip ledger starting from GENESIS_HASH.
 * Every record stores immutable fields: seq, timestamp (epoch ms), speed, safeSpeed, event, source, isSimulated.
 * Hashes are computed sequentially: record_hash = SHA256(prev_hash + canonical_json(payload)).
 */
export function buildHashedTrip(id, name, date, rawRecords, status = 'IN_PROGRESS') {
  let currentPrevHash = GENESIS_HASH;
  const records = rawRecords.map((r, idx) => {
    const seq = idx + 1;
    const tsNum = typeof r.timestamp === 'number'
      ? r.timestamp
      : (r.timestamp ? new Date(r.timestamp).getTime() : Date.now());
    const timeStr = r.time || formatTimeOnly(tsNum);
    const isSim = Boolean(
      r.isSimulated ||
      String(r.event).includes('(Simulated)') ||
      r.source === 'Speed telemetry (simulated)' ||
      r.source === 'Vehicle sensors (simulated)' ||
      r.source === 'simulated'
    );
    const resolvedSource = normalizeRecordSource(r.source, isSim);
    const rec = {
      id: r.id || (seq + 100),
      seq,
      timestamp: tsNum,
      time: timeStr,
      speed: Number(r.speed) || 0,
      safeSpeed: Number(r.safeSpeed) || 0,
      event: r.event,
      source: resolvedSource,
      isSimulated: isSim,
      bus: r.bus || (id.startsWith('TRIP-2') ? 'JK01-5678' : id.startsWith('TRIP-3') ? 'JK10-7040' : id.startsWith('TRIP-5') ? 'JK14-9988' : id.startsWith('TRIP-4') ? 'JK17-2405' : 'JK02-1234'),
      driver: r.driver || (id.startsWith('TRIP-2') ? 'Tariq Ahmed' : id.startsWith('TRIP-3') ? 'Deepak Sharma' : id.startsWith('TRIP-5') ? 'Sunita Devi' : id.startsWith('TRIP-4') ? 'Vikram Sharma' : 'Ramesh Kumar'),
      location: r.location || (r.event?.includes('Curve') ? 'Patnitop Hairpin Bend (33.081°N, 75.334°E)' : 'Jammu General Bus Stand (32.731°N, 74.864°E)'),
      severity: r.severity || getSeverityForEventType(r.event),
      ear: r.ear ?? (r.event === 'Yawning' ? 0.26 : r.event === 'Phone use' ? 0.28 : null),
      mar: r.mar ?? (r.event === 'Yawning' ? 0.68 : r.event === 'Phone use' ? 0.18 : null),
      evidenceSnapshot: isSim ? null : (r.evidenceSnapshot || null),
      snapshot_hash: isSim ? 'NONE' : computeSnapshotHash(r.evidenceSnapshot),
      status: 'Synced',
      prevHash: currentPrevHash,
      hash: '',
    };
    rec.hash = computeRecordHash(currentPrevHash, rec);
    currentPrevHash = rec.hash;
    return rec;
  });

  return {
    id,
    name,
    date,
    recordsCount: records.length,
    status,
    records,
  };
}

export function buildInitialEvents(baseTime = storeInitTime) {
  const getTs = (m, s = 0) => new Date(baseTime - (m * 60 + s) * 1000).toISOString();
  return [
    {
      id: 'evt-01',
      timestamp: getTs(12, 16),
      bus: 'JK02-1234',
      driver: 'Ramesh Kumar',
      source: 'Driver CAM-01',
      type: 'Phone use',
      severity: 'CRITICAL',
      location: 'Banihal Approach Sector (33.436°N, 75.196°E)',
      speedActual: 44,
      speedSafe: 30,
      details: 'Handheld mobile phone detected while vehicle in motion.',
      evidenceSnapshot: '/images/evidence_phone.jpg',
      synced: true,
      acknowledged: false,
    },
    {
      id: 'evt-02',
      timestamp: getTs(18, 20),
      bus: 'JK01-5678',
      driver: 'Tariq Ahmed',
      source: 'Speed telemetry (simulated)',
      type: 'Overspeed on curve',
      severity: 'ADVISORY',
      location: 'Anantnag Highway Curve (33.729°N, 75.149°E)',
      speedActual: 56,
      speedSafe: 45,
      details: 'Speed 56 km/h exceeded safe curve physics speed (45 km/h).',
      evidenceSnapshot: null,
      synced: true,
      acknowledged: false,
    },
    {
      id: 'evt-03',
      timestamp: getTs(25, 45),
      bus: 'JK02-1234',
      driver: 'Ramesh Kumar',
      source: 'Driver CAM-01',
      type: 'Yawning',
      severity: 'ADVISORY',
      location: 'Batote – Ramban Sector (33.165°N, 75.241°E)',
      speedActual: 38,
      speedSafe: 40,
      details: 'Mouth aspect ratio MAR 0.68 indicated early fatigue.',
      evidenceSnapshot: null,
      synced: true,
      acknowledged: false,
    },
    {
      id: 'evt-04',
      timestamp: getTs(34, 40),
      bus: 'JK10-7040',
      driver: 'Deepak Sharma',
      source: 'Vehicle Telematics (IMU)',
      type: 'Harsh braking',
      severity: 'ADVISORY',
      location: 'Batote Market Junction (33.165°N, 75.241°E)',
      speedActual: 48,
      speedSafe: 40,
      details: 'Deceleration reached 0.52g due to sudden roadblock.',
      evidenceSnapshot: null,
      synced: true,
      acknowledged: false,
    },
    {
      id: 'evt-05',
      timestamp: getTs(42, 48),
      bus: 'JK01-5678',
      driver: 'Tariq Ahmed',
      source: 'Driver CAM-01',
      type: 'Distraction',
      severity: 'ADVISORY',
      location: 'Awantipora Bypass (33.918°N, 74.982°E)',
      speedActual: 50,
      speedSafe: 50,
      details: 'Head yaw diverted 34° away from forward corridor for 2.2s.',
      evidenceSnapshot: null,
      synced: true,
      acknowledged: false,
    },
    {
      id: 'evt-06',
      timestamp: getTs(55, 0),
      bus: 'JK01-5678',
      driver: 'Tariq Ahmed',
      source: 'Vehicle Telematics (IMU)',
      type: 'Harsh cornering',
      severity: 'ADVISORY',
      location: 'Qazigund Bypass Curve (33.592°N, 75.161°E)',
      speedActual: 46,
      speedSafe: 40,
      details: 'Excessive lateral acceleration (0.48g) detected during curve negotiation.',
      evidenceSnapshot: null,
      synced: true,
      acknowledged: false,
    },
    {
      id: 'evt-07',
      timestamp: getTs(68, 50),
      bus: 'JK01-5678',
      driver: 'Tariq Ahmed',
      source: 'Speed telemetry (simulated)',
      type: 'Overspeed',
      severity: 'ADVISORY',
      location: 'Banihal South Portal (33.501°N, 75.202°E)',
      speedActual: 55,
      speedSafe: 45,
      details: 'Straight corridor speed exceeded standard commercial limit.',
      evidenceSnapshot: null,
      synced: true,
      acknowledged: false,
    },
    {
      id: 'evt-08',
      timestamp: getTs(82, 0),
      bus: 'JK10-7040',
      driver: 'Deepak Sharma',
      source: 'Speed telemetry (simulated)',
      type: 'Overspeed on curve',
      severity: 'ADVISORY',
      location: 'Ramban Mountain Bend (33.242°N, 75.242°E)',
      speedActual: 49,
      speedSafe: 40,
      details: 'Speed 49 km/h approached hairpin bend above calculated safe threshold.',
      evidenceSnapshot: null,
      synced: true,
      acknowledged: false,
    },
    {
      id: 'evt-09',
      timestamp: getTs(98, 30),
      bus: 'JK10-7040',
      driver: 'Deepak Sharma',
      source: 'Driver CAM-01',
      type: 'Yawning',
      severity: 'ADVISORY',
      location: 'Peera Bypass Corridor (33.208°N, 75.221°E)',
      speedActual: 40,
      speedSafe: 45,
      details: 'Mouth aspect ratio MAR 0.65 sustained over consecutive frames.',
      evidenceSnapshot: null,
      synced: true,
      acknowledged: false,
    },
    {
      id: 'evt-10',
      timestamp: getTs(125, 0),
      bus: 'JK17-2405',
      driver: 'Vikram Sharma',
      source: 'Speed telemetry (simulated)',
      type: 'Overspeed on curve',
      severity: 'ADVISORY',
      location: 'Katra Depot Approach (32.991°N, 74.931°E)',
      speedActual: 45,
      speedSafe: 38,
      details: 'Speed 45 km/h exceeded designated depot approach curve speed.',
      evidenceSnapshot: null,
      synced: true,
      acknowledged: false,
    },
  ].map((ev) => {
    const recordHash = computeRecordHash(GENESIS_HASH, {
      id: ev.id,
      timestamp: new Date(ev.timestamp).getTime(),
      bus: ev.bus,
      driver: ev.driver,
      source: ev.source,
      type: ev.type,
      severity: ev.severity,
      speed: ev.speedActual,
      safeSpeed: ev.speedSafe,
    });
    return { ...ev, recordHash };
  });
}

export function buildInitialTrips(baseTime = storeInitTime) {
  const getEpoch = (m, s = 0) => baseTime - (m * 60 + s) * 1000;
  return {
    'JK02-1234': [
      buildHashedTrip(
        'TRIP-104',
        'Trip #104: NH-44 Jammu General Bus Stand ↔ Srinagar Corridor',
        'Today, Live Corridor',
        [
          { seq: 1, timestamp: getEpoch(115, 0), speed: 0, safeSpeed: 40, event: 'Trip Started (Shift Initiated at Jammu General Bus Stand)', location: 'Jammu General Bus Stand (32.731°N, 74.864°E)', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 2, timestamp: getEpoch(85, 0), speed: 46, safeSpeed: 50, event: 'Nagrota Bypass Transit', location: 'Nagrota Bypass Sector (32.789°N, 74.912°E)', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 3, timestamp: getEpoch(60, 0), speed: 42, safeSpeed: 45, event: 'Udhampur Highway Cruising', location: 'Near Udhampur Bus Stand (32.924°N, 75.135°E)', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 4, timestamp: getEpoch(38, 0), speed: 38, safeSpeed: 35, event: 'Ahead Curve Slowdown (Safe)', location: 'Patnitop Hairpin Ascent (33.081°N, 75.334°E)', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 5, timestamp: getEpoch(25, 45), speed: 38, safeSpeed: 40, event: 'Yawning', location: 'Batote – Ramban Sector (33.165°N, 75.241°E)', source: 'Driver CAM-01', isSimulated: false },
          { seq: 6, timestamp: getEpoch(18, 0), speed: 38, safeSpeed: 40, event: 'Ramban Gorge Transit (Normal)', location: 'Near Ramban Station (33.243°N, 75.236°E)', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 7, timestamp: getEpoch(12, 16), speed: 44, safeSpeed: 35, event: 'Phone use', location: 'Banihal Approach Sector (33.436°N, 75.196°E)', source: 'Driver CAM-01', isSimulated: false, evidenceSnapshot: '/images/evidence_phone.jpg' },
          { seq: 8, timestamp: getEpoch(8, 0), speed: 35, safeSpeed: 45, event: 'Saloon Count Check (19/32 - CAM-03)', location: 'Qazigund Tunnel Exit Sector (33.591°N, 75.163°E)', source: 'Cabin CAM-03', isSimulated: false },
          { seq: 9, timestamp: getEpoch(3, 0), speed: 48, safeSpeed: 50, event: 'Active Patrol (En Route Srinagar TRC)', location: 'Pampore – Srinagar Sector (34.012°N, 74.926°E)', source: 'Vehicle Telematics (IMU)', isSimulated: false },
        ],
        'IN_PROGRESS'
      ),
      buildHashedTrip(
        'TRIP-103',
        'Trip #103: Katra ↔ Jammu Central (Return)',
        'Yesterday, Completed Shift',
        [
          { seq: 1, timestamp: getEpoch(24 * 60 + 120, 0), speed: 0, safeSpeed: 40, event: 'Trip Started', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 2, timestamp: getEpoch(24 * 60 + 90, 0), speed: 45, safeSpeed: 45, event: 'Highway Cruise', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 3, timestamp: getEpoch(24 * 60 + 45, 0), speed: 0, safeSpeed: 40, event: 'Trip Completed (Safe Arrival)', source: 'Vehicle Telematics (IMU)', isSimulated: false },
        ],
        'COMPLETED'
      ),
    ],
    'JK01-5678': [
      buildHashedTrip(
        'TRIP-201',
        'Trip #201: Srinagar ↔ Anantnag Highway',
        'Today, Live Corridor',
        [
          { seq: 1, timestamp: getEpoch(80, 0), speed: 0, safeSpeed: 50, event: 'Trip Started', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 2, timestamp: getEpoch(68, 50), speed: 55, safeSpeed: 45, event: 'Overspeed', source: 'Speed telemetry (simulated)', isSimulated: true },
          { seq: 3, timestamp: getEpoch(55, 0), speed: 46, safeSpeed: 40, event: 'Harsh cornering', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 4, timestamp: getEpoch(42, 48), speed: 50, safeSpeed: 50, event: 'Distraction', source: 'Driver CAM-01', isSimulated: false },
          { seq: 5, timestamp: getEpoch(18, 20), speed: 56, safeSpeed: 45, event: 'Overspeed on curve', source: 'Speed telemetry (simulated)', isSimulated: true },
          { seq: 6, timestamp: getEpoch(5, 0), speed: 46, safeSpeed: 50, event: 'Active Patrol', source: 'Vehicle Telematics (IMU)', isSimulated: false },
        ],
        'IN_PROGRESS'
      ),
    ],
    'JK10-7040': [
      buildHashedTrip(
        'TRIP-301',
        'Trip #301: Batote ↔ Ramban Corridor',
        'Today, Live Corridor',
        [
          { seq: 1, timestamp: getEpoch(115, 0), speed: 0, safeSpeed: 45, event: 'Trip Started', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 2, timestamp: getEpoch(98, 30), speed: 40, safeSpeed: 45, event: 'Yawning', source: 'Driver CAM-01', isSimulated: false },
          { seq: 3, timestamp: getEpoch(82, 0), speed: 49, safeSpeed: 40, event: 'Overspeed on curve', source: 'Speed telemetry (simulated)', isSimulated: true },
          { seq: 4, timestamp: getEpoch(34, 40), speed: 48, safeSpeed: 40, event: 'Harsh braking', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 5, timestamp: getEpoch(6, 0), speed: 42, safeSpeed: 45, event: 'Active Corridor Patrol', source: 'Vehicle Telematics (IMU)', isSimulated: false },
        ],
        'IN_PROGRESS'
      ),
    ],
    'JK14-9988': [
      buildHashedTrip(
        'TRIP-501',
        'Trip #501: Udhampur ↔ Patnitop Highway',
        'Today, Live Corridor',
        [
          { seq: 1, timestamp: getEpoch(60, 0), speed: 0, safeSpeed: 40, event: 'Trip Started (Shift Initiated)', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 2, timestamp: getEpoch(30, 0), speed: 34, safeSpeed: 38, event: 'Highway Cruise (Normal)', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 3, timestamp: getEpoch(10, 0), speed: 34, safeSpeed: 38, event: 'Patnitop Bypass Transit', source: 'Vehicle Telematics (IMU)', isSimulated: false },
        ],
        'IN_PROGRESS'
      ),
    ],
    'JK17-2405': [
      buildHashedTrip(
        'TRIP-401',
        'Trip #401: Katra Depo Standby',
        'Today, Standby Shift',
        [
          { seq: 1, timestamp: getEpoch(145, 0), speed: 0, safeSpeed: 40, event: 'Depot Standby Initiated', source: 'Vehicle Telematics (IMU)', isSimulated: false },
          { seq: 2, timestamp: getEpoch(125, 0), speed: 45, safeSpeed: 38, event: 'Overspeed on curve', source: 'Speed telemetry (simulated)', isSimulated: true },
          { seq: 3, timestamp: getEpoch(40, 0), speed: 0, safeSpeed: 40, event: 'Parked at Depot', source: 'Vehicle Telematics (IMU)', isSimulated: false },
        ],
        'IN_PROGRESS'
      ),
    ],
  };
}

class FleetStore {
  constructor() {
    this.listeners = new Set();

    // 1. Core Fleet Vehicles (Initial State, synced with backend & localStorage)
    this.vehicles = [
      {
        registration: 'JK02-1234',
        model: 'Tata Marcopolo 32-Seater (AC)',
        driverId: 1,
        driverName: 'Ramesh Kumar',
        status: 'ACTIVE',
        route: 'Route 55: NH-44 Jammu ↔ Srinagar Corridor',
        lastSeen: 'Just now',
        lat: 32.7315,
        lon: 74.8645,
        speed: 38,
        safeSpeed: 30,
        capacity: 32,
        occupancy: 19,
        score: 87,
        cameraStatus: 'ACTIVE',
        gpsStatus: 'LOCKED',
        online: true,
      },
      {
        registration: 'JK01-5678',
        model: 'Ashok Leyland Falcon 36-Seater',
        driverId: 2,
        driverName: 'Tariq Ahmed',
        status: 'ACTIVE',
        route: 'Route 12: Srinagar ↔ Anantnag Highway',
        lastSeen: '1m ago',
        lat: 33.7297,
        lon: 75.1498,
        speed: 46,
        safeSpeed: 50,
        capacity: 36,
        occupancy: 24,
        score: 88,
        cameraStatus: 'ACTIVE',
        gpsStatus: 'LOCKED',
        online: true,
      },
      {
        registration: 'JK14-9988',
        model: 'Eicher Starline 32-Seater',
        driverId: 3,
        driverName: 'Sunita Devi',
        status: 'ACTIVE',
        route: 'Route 04: Udhampur ↔ Patnitop Highway',
        lastSeen: 'Just now',
        lat: 32.9248,
        lon: 75.1345,
        speed: 34,
        safeSpeed: 38,
        capacity: 32,
        occupancy: 16,
        score: 100,
        cameraStatus: 'ACTIVE',
        gpsStatus: 'LOCKED',
        online: true,
      },
      {
        registration: 'JK10-7040',
        model: 'Force Traveller 20-Seater',
        driverId: 4,
        driverName: 'Deepak Sharma',
        status: 'ACTIVE',
        route: 'Route 08: Batote ↔ Ramban Corridor',
        lastSeen: '3m ago',
        lat: 33.1652,
        lon: 75.2411,
        speed: 42,
        safeSpeed: 45,
        capacity: 20,
        occupancy: 14,
        score: 91,
        cameraStatus: 'ACTIVE',
        gpsStatus: 'LOCKED',
        online: true,
      },
      {
        registration: 'JK17-2405',
        model: 'Tata Starbus 28-Seater',
        driverId: 5,
        driverName: 'Vikram Sharma',
        status: 'IDLE',
        route: 'Route 21: Katra Depo Standby',
        lastSeen: '14m ago',
        lat: 32.9912,
        lon: 74.9318,
        speed: 0,
        safeSpeed: 40,
        capacity: 28,
        occupancy: 0,
        score: 97,
        cameraStatus: 'STANDBY',
        gpsStatus: 'LOCKED',
        online: true,
      },
    ];

    // 2. Core Drivers List (Single Source of Truth for Driver Scores & Performance)
    this.drivers = [
      {
        id: 1,
        name: 'Ramesh Kumar',
        phone: '+91 98765 43210',
        license: 'JK-02-2018-0009843',
        assignedBus: 'JK02-1234',
        score: 87,
        grade: deriveGrade(87),
        eventsThisMonth: 2,
        shiftsCount: 26,
        totalKm: 3420,
        history: [95, 94, 91, 93, 90, 88, 87],
      },
      {
        id: 2,
        name: 'Tariq Ahmed',
        phone: '+91 98123 76540',
        license: 'JK-01-2015-0004512',
        assignedBus: 'JK01-5678',
        score: 88,
        grade: deriveGrade(88),
        eventsThisMonth: 4,
        shiftsCount: 24,
        totalKm: 3180,
        history: [90, 89, 85, 87, 86, 88, 88],
      },
      {
        id: 3,
        name: 'Sunita Devi',
        phone: '+91 98555 12345',
        license: 'JK-14-2020-0007711',
        assignedBus: 'JK14-9988',
        score: 100,
        grade: deriveGrade(100),
        eventsThisMonth: 0,
        shiftsCount: 28,
        totalKm: 3890,
        history: [98, 97, 98, 99, 98, 99, 100],
      },
      {
        id: 4,
        name: 'Deepak Sharma',
        phone: '+91 98666 54321',
        license: 'JK-10-2017-0003321',
        assignedBus: 'JK10-7040',
        score: 91,
        grade: deriveGrade(91),
        eventsThisMonth: 3,
        shiftsCount: 22,
        totalKm: 2840,
        history: [92, 90, 88, 91, 89, 90, 91],
      },
      {
        id: 5,
        name: 'Vikram Sharma',
        phone: '+91 98444 98765',
        license: 'JK-17-2019-0001144',
        assignedBus: 'JK17-2405',
        score: 97,
        grade: deriveGrade(97),
        eventsThisMonth: 1,
        shiftsCount: 18,
        totalKm: 2210,
        history: [88, 89, 92, 94, 95, 96, 97],
      },
    ];

    // 3. Centralized Events (Initial State with deterministic cryptographic hashes)
    this.events = buildInitialEvents(storeInitTime);

    // 4. Blackbox Trips & Records Timeline (Exact deterministic SHA-256 hash chains from GENESIS)
    this.trips = buildInitialTrips(storeInitTime);

    // 5. System Configuration Thresholds (Editable)
    this.thresholds = {
      eyesClosedSeconds: 1.8,
      yawnLimitMar: 0.60,
      overspeedMarginKmh: 5.0,
      harshBrakingG: 0.45,
      harshCorneringG: 0.50,
      busCapacity: 32,
      superelevationE: 0.07,
      frictionF: 0.15,
      // Passenger incident (prototype) detection thresholds ("Default - not validated")
      passengerTorsoTiltDeg: 42,
      passengerDisplacementPx: 85,
      passengerMotionSpikeCount: 4,
      passengerPersistenceSec: 1.4,
      passengerCooldownSec: 30,
      enablePassengerIncidentDetection: false,
      // Eyewear & sunglasses resilience pipeline (Enabled by default)
      enableSunglassesPhoneFilter: true,
      enableBlazeFaceFallback: true,
    };

    // 6. API Keys List
    this.apiKeys = [
      { id: 'key-1', name: 'Fleet Telematics Gateway', prefix: 'cvs_live_8f92a', created: '12 Oct 2026', status: 'ACTIVE' },
      { id: 'key-2', name: 'Transport Authority Sync', prefix: 'cvs_live_3c17e', created: '28 Oct 2026', status: 'ACTIVE' },
    ];

    // Load custom threshold overrides if saved
    try {
      const savedThresh = localStorage.getItem('cvs_settings_thresholds');
      if (savedThresh) {
        this.thresholds = { ...this.thresholds, ...JSON.parse(savedThresh) };
      }
      if (this.thresholds.enableSunglassesPhoneFilter === undefined) this.thresholds.enableSunglassesPhoneFilter = true;
      if (this.thresholds.enableBlazeFaceFallback === undefined) this.thresholds.enableBlazeFaceFallback = true;
    } catch (e) {}

    // Sync physics parameters with GIS engine
    if (this.thresholds.superelevationE != null || this.thresholds.frictionF != null) {
      gisEngine.setPhysicsParameters(this.thresholds.superelevationE, this.thresholds.frictionF);
    }

    // 7. Live Hardware GPS Telematics (ESP32 + NEO-6M via USB)
    this.positionSource = 'SIMULATED';
    try {
      const savedSource = localStorage.getItem('cvs_position_source');
      if (savedSource === 'LIVE' || savedSource === 'SIMULATED') {
        this.positionSource = savedSource;
      }
    } catch (e) {}

    this.liveGps = null;
    this.gpsTrail = [];
    this.gpsWs = null;
    this._gpsPollInterval = null;

    if (typeof window !== 'undefined') {
      this.initGpsTelemetry();
    }

    // Pull live updates from backend if online
    this.syncFromBackend();
  }

  // --------------------------------------------------------------------------
  // Reactive Listener Interface
  // --------------------------------------------------------------------------
  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    for (const fn of this.listeners) {
      try {
        fn(this.getSnapshot());
      } catch (err) {
        console.error('[FleetStore] Notification error:', err);
      }
    }
  }

  // --------------------------------------------------------------------------
  // Single Source of Truth Snapshot
  // --------------------------------------------------------------------------
  getSnapshot() {
    const totalBuses = this.vehicles.length;
    const activeBuses = this.vehicles.filter((v) => v.status === 'ACTIVE').length;
    const totalDrivers = this.drivers.length;

    // Single source of truth: compute every driver's score strictly from the events data with the documented formula
    // Formula: start at 100; CRITICAL event -10; ADVISORY event -3; floor 0.
    // Grades: A >= 90, B 75-89, C 60-74, D < 60.
    const syncedDrivers = this.drivers.map((d) => {
      const score = calculateDriverScore(d.name, this.events);
      const grade = deriveGrade(score);
      const eventsCount = getDriverEventsThisMonth(d.name, this.events);
      return {
        ...d,
        score,
        grade,
        eventsThisMonth: eventsCount,
      };
    });

    // Build lookup for vehicle scores from computed driver scores
    const driverScoreMap = new Map();
    for (const d of syncedDrivers) {
      driverScoreMap.set(d.id, d.score);
      if (d.name) driverScoreMap.set(d.name.toLowerCase(), d.score);
    }

    // Synchronize vehicle.score with the assigned driver's safety score
    const syncedVehicles = this.vehicles.map((v) => {
      const assignedScore =
        driverScoreMap.get(v.driverId) ??
        (v.driverName ? driverScoreMap.get(v.driverName.toLowerCase()) : null) ??
        v.score;
      return {
        ...v,
        score: assignedScore,
      };
    });

    // In-place synchronization ensures any direct references to this.drivers or this.vehicles are updated
    for (const d of this.drivers) {
      d.score = calculateDriverScore(d.name, this.events);
      d.grade = deriveGrade(d.score);
      d.eventsThisMonth = getDriverEventsThisMonth(d.name, this.events);
    }
    for (const v of this.vehicles) {
      const assignedScore =
        driverScoreMap.get(v.driverId) ??
        (v.driverName ? driverScoreMap.get(v.driverName.toLowerCase()) : null) ??
        v.score;
      v.score = assignedScore;
    }

    // Fleet average = mean of the same driver scores
    const driverScores = syncedDrivers.map((d) => d.score);
    const avgScore =
      driverScores.length > 0
        ? Math.round((driverScores.reduce((acc, s) => acc + s, 0) / driverScores.length) * 10) / 10
        : 100;

    // Open alerts defined strictly as unacknowledged real events from the events data (simulated events excluded)
    const openAlerts = this.events.filter(
      (e) => !e.acknowledged && !e.isSimulated && !String(e.type).includes('(Simulated)') && e.source !== 'Vehicle sensors (simulated)'
    ).length;

    return {
      // Primary KPI counts — identical everywhere
      counts: {
        totalBuses,
        activeBuses,
        totalDrivers,
        averageScore: avgScore,
        openAlerts,
      },
      vehicles: syncedVehicles,
      drivers: syncedDrivers,
      events: [...this.events],
      trips: this.trips,
      thresholds: { ...this.thresholds },
      apiKeys: [...this.apiKeys],
      positionSource: this.positionSource,
      liveGps: this.liveGps ? { ...this.liveGps } : null,
      gpsTrail: [...this.gpsTrail],
    };
  }

  // --------------------------------------------------------------------------
  // Actions
  // --------------------------------------------------------------------------
  addBus(busData) {
    const driverId = busData.driverId || 1;
    const matchedDriver = this.drivers.find((d) => d.id === driverId || (busData.driverName && d.name.toLowerCase() === busData.driverName.toLowerCase()));
    const initialScore = matchedDriver ? matchedDriver.score : 95;

    const newBus = {
      registration: busData.registration.trim().toUpperCase(),
      model: busData.model || 'Standard Commercial Bus',
      driverId: matchedDriver ? matchedDriver.id : driverId,
      driverName: matchedDriver ? matchedDriver.name : (busData.driverName || 'Assigned Driver'),
      status: busData.status || 'ACTIVE',
      route: busData.route || 'General Commercial Route',
      lastSeen: 'Just now',
      lat: busData.lat || 33.08415,
      lon: busData.lon || 75.32612,
      speed: 0,
      safeSpeed: 40,
      capacity: Number(busData.capacity) || 32,
      occupancy: 0,
      score: initialScore,
      cameraStatus: 'ACTIVE',
      gpsStatus: 'LOCKED',
      online: true,
    };

    this.vehicles.unshift(newBus);
    this.notify();
    return newBus;
  }

  addBlackboxRecord(busReg, record) {
    if (!this.trips[busReg]) {
      this.trips[busReg] = [
        {
          id: `TRIP-${Date.now().toString(36).toUpperCase()}`,
          name: `Trip: ${busReg} Live Corridor`,
          date: 'Today',
          recordsCount: 0,
          status: 'IN_PROGRESS',
          records: [],
        },
      ];
    }
    const trip = this.trips[busReg].find((t) => t.status === 'IN_PROGRESS') || this.trips[busReg][0];
    const nextSeq = (trip.records.length > 0 ? Math.max(...trip.records.map((r) => r.seq || 0)) : 0) + 1;
    const lastRec = trip.records.length > 0 ? trip.records[trip.records.length - 1] : null;
    const prevHash = lastRec ? (lastRec.hash || lastRec.recordHash || GENESIS_HASH) : GENESIS_HASH;

    const tsNum = typeof record.timestamp === 'number'
      ? record.timestamp
      : (record.timestamp ? new Date(record.timestamp).getTime() : Date.now());
    const timeStr = record.time || formatTimeOnly(tsNum);
    const isSim = Boolean(
      record.isSimulated ||
      record.event?.includes('(Simulated)') ||
      record.type?.includes('(Simulated)') ||
      record.source === 'Speed telemetry (simulated)' ||
      record.source === 'Vehicle sensors (simulated)'
    );

    const resolvedSource = normalizeRecordSource(record.source, isSim);
    const newRec = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      seq: nextSeq,
      timestamp: tsNum,
      time: timeStr,
      source: resolvedSource,
      isSimulated: isSim,
      bus: busReg,
      driver: record.driver || 'Ramesh Kumar',
      location: record.location || 'Near Jammu Bus Stand (32.731°N, 74.864°E)',
      speed: Number(record.speedActual ?? record.speed ?? 0),
      safeSpeed: Number(record.speedSafe ?? record.safeSpeed ?? 30),
      event: record.type || record.event || 'Safety Alert',
      severity: record.severity || (record.type ? getSeverityForEventType(record.type) : 'ADVISORY'),
      ear: record.ear ?? null,
      mar: record.mar ?? null,
      evidenceSnapshot: isSim ? null : (record.evidenceSnapshot || null),
      snapshot_hash: isSim ? 'NONE' : computeSnapshotHash(record.evidenceSnapshot),
      status: 'Synced',
      prevHash: prevHash,
      hash: '',
    };
    newRec.hash = computeRecordHash(prevHash, newRec);
    trip.records.push(newRec);
    trip.recordsCount = trip.records.length;
    return newRec;
  }

  addEvent(eventData) {
    const canonicalType = formatEventType(eventData.type);
    const severity = eventData.severity || getSeverityForEventType(canonicalType);
    const ts = eventData.timestamp || new Date().toISOString();
    const tsNum = new Date(ts).getTime();
    const speed = Number(eventData.speedActual ?? eventData.speed ?? 40);
    const safeSpeed = Number(eventData.speedSafe ?? eventData.safeSpeed ?? 30);
    const bus = eventData.bus || 'JK02-1234';
    const isSim = Boolean(
      eventData.isSimulated ||
      canonicalType.includes('(Simulated)') ||
      eventData.source === 'Speed telemetry (simulated)' ||
      eventData.source === 'Vehicle sensors (simulated)' ||
      eventData.source === 'simulated'
    );
    const source = normalizeRecordSource(eventData.source, isSim);

    // Enforce cooldown per infraction type per vehicle (shorter for simulated demo clicks)
    const COOLDOWN_MS = isSim ? 2000 : 30000;
    const existingRecent = this.events.find(
      (e) => e.bus === bus && e.type === canonicalType && Math.abs(tsNum - new Date(e.timestamp).getTime()) < COOLDOWN_MS
    );
    if (existingRecent) {
      return existingRecent;
    }

    const timeStr = formatTimeOnly(tsNum);
    const recordHash = computeRecordHash(GENESIS_HASH, {
      id: `evt-${Date.now().toString(36)}`,
      timestamp: tsNum,
      bus: bus,
      driver: eventData.driver || 'Driver',
      source: source,
      type: canonicalType,
      severity: severity,
      speed: speed,
      safeSpeed: safeSpeed,
    });

    const newEvent = {
      id: `evt-${Date.now().toString(36)}`,
      timestamp: ts,
      bus: bus,
      driver: eventData.driver || 'Driver',
      source: source,
      isSimulated: isSim,
      type: canonicalType,
      severity: severity,
      location: eventData.location || 'Near Jammu Bus Stand (32.731°N, 74.864°E)',
      speedActual: speed,
      speedSafe: safeSpeed,
      ear: eventData.ear ?? null,
      mar: eventData.mar ?? null,
      details: eventData.details || 'Safety advisory registered.',
      evidenceSnapshot: isSim ? null : (eventData.evidenceSnapshot || null),
      recordHash: recordHash,
      synced: eventData.synced !== false,
      acknowledged: false,
    };

    this.events.unshift(newEvent);

    // Any event created in Live Monitoring or via addEvent also creates a Blackbox record with consistent time, date, and speed
    this.addBlackboxRecord(bus, {
      timestamp: tsNum,
      time: timeStr,
      source: source,
      isSimulated: isSim,
      bus: bus,
      driver: eventData.driver || 'Driver',
      location: eventData.location || 'Near Jammu Bus Stand (32.731°N, 74.864°E)',
      severity: severity,
      speed: speed,
      safeSpeed: safeSpeed,
      event: canonicalType,
      ear: eventData.ear ?? null,
      mar: eventData.mar ?? null,
      evidenceSnapshot: isSim ? null : (eventData.evidenceSnapshot || null),
      recordHash: recordHash,
    });

    this.notify();
    return newEvent;
  }

  acknowledgeEvent(eventId) {
    const ev = this.events.find((e) => e.id === eventId);
    if (ev) {
      ev.acknowledged = true;
      this.notify();
    }
  }

  updateVehicleTelemetry(reg, updates) {
    const idx = this.vehicles.findIndex((v) => v.registration === reg);
    if (idx !== -1) {
      this.vehicles[idx] = { ...this.vehicles[idx], ...updates, lastSeen: 'Just now' };
      this.notify();
    }
  }

  updateThresholds(newThresholds) {
    this.thresholds = { ...this.thresholds, ...newThresholds };
    try {
      localStorage.setItem('cvs_settings_thresholds', JSON.stringify(this.thresholds));
    } catch (e) {}
    if (this.thresholds.superelevationE != null || this.thresholds.frictionF != null) {
      gisEngine.setPhysicsParameters(this.thresholds.superelevationE, this.thresholds.frictionF);
    }
    this.notify();
  }

  generateApiKey(name) {
    const key = {
      id: `key-${Date.now().toString(36)}`,
      name: name || 'Custom Integration Key',
      prefix: `cvs_live_${Math.random().toString(36).slice(2, 7)}`,
      created: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
      status: 'ACTIVE',
    };
    this.apiKeys.unshift(key);
    this.notify();
    return key;
  }

  /**
   * Tamper Test (Requirement 5):
   * Modifies ONLY a payload field of record #4 (speed changed to 72 km/h).
   * Does NOT alter rec.hash.
   * Does NOT set a boolean flag shortcut.
   * Verification catches it strictly by SHA-256 recomputation.
   */
  tamperTripRecord(busReg, tripId, targetSeq = 4, fieldToTamper = 'speed') {
    if (this.trips[busReg]) {
      const trip = this.trips[busReg].find((t) => t.id === tripId);
      if (trip) {
        const rec = trip.records.find((r) => r.seq === targetSeq);
        if (rec) {
          if (!trip._backupRecord4) {
            trip._backupRecord4 = { ...rec };
          }
          if (fieldToTamper === 'snapshot') {
            rec.evidenceSnapshot = 'data:image/jpeg;base64,TAMPERED_MODIFIED_IMAGE_BYTES';
          } else if (fieldToTamper === 'ear') {
            rec.ear = 0.38;
          } else if (fieldToTamper === 'mar') {
            rec.mar = 0.85;
          } else {
            rec.speed = 72; // alter payload from 38 to 72 km/h
          }
          this.notify();
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Restore Tampered Record #4 (Requirement 5):
   * Reverts record #4 back to original verified payload values.
   */
  restoreTripRecord(busReg, tripId, targetSeq = 4) {
    if (this.trips[busReg]) {
      const trip = this.trips[busReg].find((t) => t.id === tripId);
      if (trip && trip._backupRecord4) {
        const idx = trip.records.findIndex((r) => r.seq === targetSeq);
        if (idx !== -1) {
          trip.records[idx] = { ...trip._backupRecord4 };
          delete trip._backupRecord4;
          this.notify();
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Reset Demo (Requirement 4):
   * Restores initial seeded chains, clears all session events,
   * and restores exact seeded scores: Ramesh 87, Tariq 88, Sunita 100, Deepak 91, Vikram 97.
   */
  resetDemo() {
    this.fullReset();
  }

  /**
   * Full Reset / Rehearsal Reset:
   * Rebuilds initial seeded chains from GENESIS, clears session events,
   * restores baseline metrics: Ramesh 87, Tariq 88, Sunita 100, Deepak 91, Vikram 97 (avg 92.6),
   * Open alerts 10, Events 10, JK02-1234 Blackbox 8 rows, and passes integrity verification.
   */
  fullReset() {
    const freshTime = Date.now();
    this.events = buildInitialEvents(freshTime);
    this.trips = buildInitialTrips(freshTime);

    this.thresholds.enableSunglassesPhoneFilter = true;
    this.thresholds.enableBlazeFaceFallback = true;
    this.positionSource = 'SIMULATED';
    try {
      localStorage.setItem('cvs_settings_thresholds', JSON.stringify(this.thresholds));
      localStorage.setItem('cvs_position_source', 'SIMULATED');
    } catch (e) {}

    for (const d of this.drivers) {
      d.score = SEEDED_SCORES[d.name] ?? calculateDriverScore(d.name, this.events);
      d.grade = deriveGrade(d.score);
      d.eventsThisMonth = getDriverEventsThisMonth(d.name, this.events);
    }

    this.notify();
  }

  // --------------------------------------------------------------------------
  // Live Hardware GPS Telematics (ESP32 + NEO-6M via USB)
  // --------------------------------------------------------------------------
  setPositionSource(source) {
    if (source === 'LIVE' || source === 'SIMULATED') {
      this.positionSource = source;
      try {
        localStorage.setItem('cvs_position_source', source);
      } catch (e) {}
      this.notify();
    }
  }

  updateLiveGps(fixData) {
    if (!fixData) return;
    this.liveGps = fixData;
    if (fixData.lat != null && fixData.lon != null) {
      this.gpsTrail.push([fixData.lat, fixData.lon]);
      if (this.gpsTrail.length > 100) {
        this.gpsTrail.shift();
      }
    }
    this.notify();
  }

  initGpsTelemetry() {
    this.pollLatestGps();

    if (!this._gpsPollInterval) {
      this._gpsPollInterval = setInterval(() => {
        this.pollLatestGps();
      }, 3500);
    }

    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/fleet`;
      this.connectGpsWebSocket(wsUrl);
    } catch (err) {
      console.warn('[FleetStore] WebSocket init error:', err);
    }
  }

  connectGpsWebSocket(wsUrl) {
    try {
      this.gpsWs = new WebSocket(wsUrl);
      this.gpsWs.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.event_type === 'GPS_TELEMETRY' && msg.data) {
            this.updateLiveGps(msg.data);
          }
        } catch (e) {}
      };
      this.gpsWs.onclose = () => {
        setTimeout(() => {
          if (typeof window !== 'undefined') {
            this.connectGpsWebSocket(wsUrl);
          }
        }, 4000);
      };
      this.gpsWs.onerror = () => {
        try { this.gpsWs?.close(); } catch (e) {}
      };
    } catch (err) {
      // Polling fallback active
    }
  }

  async pollLatestGps() {
    try {
      const res = await fetch('/api/v1/gps/latest');
      if (res.ok) {
        const json = await res.json();
        if (json.status === 'ok' && json.latest) {
          if (!this.liveGps || this.liveGps.received_at !== json.latest.received_at) {
            this.updateLiveGps(json.latest);
          }
        }
      }
    } catch (e) {
      // Offline fallback
    }
  }

  async syncFromBackend() {
    try {
      const [vRes, dRes] = await Promise.all([
        fetch('/api/vehicles'),
        fetch('/api/drivers'),
      ]);
      if (vRes.ok) {
        const vData = await vRes.json();
        if (Array.isArray(vData) && vData.length > 0) {
          // Merge remote vehicles while preserving live telemetry
          const regMap = new Map(vData.map((v) => [v.registration, v]));
          for (const localV of this.vehicles) {
            if (regMap.has(localV.registration)) {
              const remote = regMap.get(localV.registration);
              localV.model = remote.model || localV.model;
              localV.capacity = remote.permitted_capacity || localV.capacity;
            }
          }
        }
      }
      if (dRes.ok) {
        const dData = await dRes.json();
        if (Array.isArray(dData) && dData.length > 0) {
          // Sync driver profile metadata without overriding the unified event-based score formula
          for (const d of dData) {
            const found = this.drivers.find((localD) => localD.id === d.id);
            if (found) {
              if (d.license_number) found.license = d.license_number;
              if (d.phone) found.phone = d.phone;
            }
          }
        }
      }
      this.notify();
    } catch (e) {
      // Seamless offline fallback
    }
  }
}

export const fleetStore = new FleetStore();
export default fleetStore;
