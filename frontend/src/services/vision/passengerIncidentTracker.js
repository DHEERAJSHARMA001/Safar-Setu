/**
 * Safar Setu — Passenger Incident Prototype Detector (Saloon CAM-03)
 *
 * Implements per-frame temporal tracking and incident arbitration:
 *  Criterion (a): Sudden torso tilt or forward/backward displacement of a person.
 *  Criterion (b): Sudden collective motion spike across several people in the same second.
 *
 * Persistence & Cooldown:
 *  - Requires the incident condition to persist for a configurable window (default: 0.8s).
 *  - Enforces a 30s cooldown before raising another event.
 *  - Works on any saloon clip (including user-added local video files).
 *
 * Note: fight detection: planned.
 */

function computeIoU(b1, b2) {
  if (!b1 || !b2) return 0;
  const x1 = Math.max(b1.originX, b2.originX);
  const y1 = Math.max(b1.originY, b2.originY);
  const x2 = Math.min(b1.originX + b1.width, b2.originX + b2.width);
  const y2 = Math.min(b1.originY + b1.height, b2.originY + b2.height);

  const w = Math.max(0, x2 - x1);
  const h = Math.max(0, y2 - y1);
  const inter = w * h;
  const union = b1.width * b1.height + b2.width * b2.height - inter;
  return union > 0 ? inter / union : 0;
}

export class PassengerIncidentTracker {
  constructor() {
    this.tracks = new Map();
    this.nextTrackId = 1;
    this.candidateStartTime = null;
    this.lastIncidentConfirmedTime = 0;
    this.lastProcessedTimestamp = 0;
    this.activeIncident = null;
  }

  reset() {
    this.tracks.clear();
    this.candidateStartTime = null;
    this.lastIncidentConfirmedTime = 0;
    this.lastProcessedTimestamp = 0;
    this.activeIncident = null;
  }

  /**
   * Evaluates detected person bounding boxes from a saloon frame.
   *
   * @param {Array} detections Array of { boundingBox: { originX, originY, width, height }, score, poseLandmarks? }
   * @param {number} timestampMs Current playback timestamp (epoch or performance.now() ms)
   * @param {number} videoWidth Video frame width
   * @param {number} videoHeight Video frame height
   * @param {Object} thresholds Dynamic thresholds from Settings / fleetStore
   * @returns {Object} { incidentConfirmed, incidentActive, critA, critB, spikeCount, affectedTracks, maxDisplacement, maxTiltDeg }
   */
  update(detections = [], timestampMs = 0, videoWidth = 640, videoHeight = 480, thresholds = {}) {
    const torsoTiltThresholdDeg = Number(thresholds.passengerTorsoTiltDeg ?? 42);
    const displacementThresholdPx = Number(thresholds.passengerDisplacementPx ?? 85);
    const motionSpikeThresholdCount = Number(thresholds.passengerMotionSpikeCount ?? 4);
    const persistenceWindowSec = Number(thresholds.passengerPersistenceSec ?? 1.4);
    const cooldownWindowSec = Number(thresholds.passengerCooldownSec ?? 30);

    const vw = Math.max(1, videoWidth);
    const vh = Math.max(1, videoHeight);

    // Detect video loop or seek backward: reset tracks to prevent loop-boundary motion spikes
    if (this.lastProcessedTimestamp > 0 && timestampMs < this.lastProcessedTimestamp - 400) {
      this.tracks.clear();
      this.candidateStartTime = null;
    }
    this.lastProcessedTimestamp = timestampMs;

    // 1. Associate incoming detections to existing tracks
    const matchedTrackIds = new Set();
    const unmatchedDetections = [];

    for (const det of detections) {
      const box = det.boundingBox;
      if (!box || box.width <= 0 || box.height <= 0) continue;

      const cx = box.originX + box.width / 2;
      const cy = box.originY + box.height / 2;

      let bestTrack = null;
      let bestScore = -Infinity;

      for (const [id, track] of this.tracks.entries()) {
        if (matchedTrackIds.has(id)) continue;
        if (timestampMs - track.lastSeen > 1200) continue; // Track stale > 1.2s

        const iou = computeIoU(box, track.lastBox);
        const distNorm = Math.hypot((cx - track.cx) / vw, (cy - track.cy) / vh);

        // Combined association score
        let score = iou * 2.0 - distNorm;
        if ((iou > 0.12 || distNorm < 0.20) && score > bestScore) {
          bestScore = score;
          bestTrack = track;
        }
      }

      if (bestTrack) {
        matchedTrackIds.add(bestTrack.id);
        this._updateTrack(bestTrack, box, cx, cy, det.poseLandmarks, timestampMs);
      } else {
        unmatchedDetections.push({ box, cx, cy, poseLandmarks: det.poseLandmarks });
      }
    }

    // Create new tracks for unmatched detections
    for (const item of unmatchedDetections) {
      const id = this.nextTrackId++;
      const newTrack = {
        id,
        cx: item.cx,
        cy: item.cy,
        lastBox: item.box,
        lastSeen: timestampMs,
        samples: [{ cx: item.cx, cy: item.cy, w: item.box.width, h: item.box.height, aspect: item.box.height / item.box.width, time: timestampMs }],
        displacement: 0,
        tiltDeg: 0,
        velocity: 0,
        isSpike: false,
        hasSuddenMotion: false,
      };
      this.tracks.set(id, newTrack);
    }

    // Purge stale tracks (> 1500 ms unseen)
    for (const [id, track] of this.tracks.entries()) {
      if (timestampMs - track.lastSeen > 1500) {
        this.tracks.delete(id);
      }
    }

    // 2. Evaluate per-person displacement and torso tilt (Criterion a) & Motion spikes (Criterion b)
    let maxDisplacement = 0;
    let maxTiltDeg = 0;
    let spikeCount = 0;
    let critA = false;
    const affectedTracks = [];

    for (const track of this.tracks.values()) {
      if (track.samples.length < 2) continue;

      // Find historical sample from 0.4s to 1.0s ago (or oldest in rolling window)
      const nowSample = track.samples[track.samples.length - 1];
      const targetTime = timestampMs - 700; // ~0.7s ago
      let prevSample = track.samples[0];
      for (const s of track.samples) {
        if (Math.abs(s.time - targetTime) < Math.abs(prevSample.time - targetTime)) {
          prevSample = s;
        }
      }

      const dt = Math.max(0.1, (nowSample.time - prevSample.time) / 1000);
      const dx = nowSample.cx - prevSample.cx;
      const dy = nowSample.cy - prevSample.cy;
      const displacement = Math.hypot(dx, dy);
      const velocity = displacement / dt;

      // Torso tilt analysis (MediaPipe Pose if present, else bounding box aspect shift)
      let tiltDeg = 0;
      if (nowSample.poseLandmarks && nowSample.poseLandmarks.length >= 25) {
        // Left Shoulder (11), Right Shoulder (12), Left Hip (23), Right Hip (24)
        const ls = nowSample.poseLandmarks[11];
        const rs = nowSample.poseLandmarks[12];
        const lh = nowSample.poseLandmarks[23];
        const rh = nowSample.poseLandmarks[24];
        if (ls && rs && lh && rh && (ls.visibility ?? 1) > 0.4 && (lh.visibility ?? 1) > 0.4) {
          const midSx = (ls.x + rs.x) / 2;
          const midSy = (ls.y + rs.y) / 2;
          const midHx = (lh.x + rh.x) / 2;
          const midHy = (lh.y + rh.y) / 2;
          const tdx = (midSx - midHx) * vw;
          const tdy = (midSy - midHy) * vh;
          tiltDeg = Math.round(Math.abs(Math.atan2(Math.abs(tdx), Math.max(1, Math.abs(tdy))) * (180 / Math.PI)));
        }
      }

      // Box-based fallback tilt estimation: aspect ratio collapse and vertical height drop
      if (tiltDeg === 0) {
        const aspectDelta = Math.abs(nowSample.aspect - prevSample.aspect) / Math.max(0.1, prevSample.aspect);
        const heightDrop = Math.max(0, (prevSample.h - nowSample.h) / Math.max(1, prevSample.h));
        tiltDeg = Math.round(Math.min(65, aspectDelta * 60 + heightDrop * 45));
      }

      track.displacement = displacement;
      track.tiltDeg = tiltDeg;
      track.velocity = velocity;

      if (displacement > maxDisplacement) maxDisplacement = displacement;
      if (tiltDeg > maxTiltDeg) maxTiltDeg = tiltDeg;

      // Check sudden displacement or torso tilt for this person (Criterion a)
      const suddenDisplacement = displacement >= displacementThresholdPx && dt <= 1.0;
      const suddenTilt = tiltDeg >= torsoTiltThresholdDeg && dt <= 1.0;

      if (suddenDisplacement || suddenTilt) {
        track.hasSuddenMotion = true;
        critA = true;
        affectedTracks.push(track);
      } else {
        track.hasSuddenMotion = false;
      }

      // Motion spike detection across people (Criterion b: sharp sudden velocity or displacement)
      if (velocity >= 75 || displacement >= 55) {
        track.isSpike = true;
        spikeCount++;
      } else {
        track.isSpike = false;
      }
    }

    const critB = spikeCount >= motionSpikeThresholdCount;
    const incidentActive = critA || critB;

    // 3. Persistence & Cooldown Debounce
    let incidentConfirmed = false;

    if (incidentActive) {
      if (this.candidateStartTime == null) {
        this.candidateStartTime = timestampMs;
      }

      const candidateDurationSec = (timestampMs - this.candidateStartTime) / 1000;
      if (candidateDurationSec >= persistenceWindowSec) {
        const cooldownRemainingMs = (this.lastIncidentConfirmedTime + cooldownWindowSec * 1000) - timestampMs;
        if (cooldownRemainingMs <= 0) {
          incidentConfirmed = true;
          this.lastIncidentConfirmedTime = timestampMs;
          this.candidateStartTime = null; // Reset debounce for next event cycle

          this.activeIncident = {
            id: `pax-inc-${Date.now().toString(36)}`,
            timestamp: new Date().toISOString(),
            source: 'Saloon CAM-03',
            type: 'Passenger incident (prototype)',
            severity: 'CRITICAL',
            details: critA
              ? `Sudden torso tilt (${maxTiltDeg}°) / displacement (${Math.round(maxDisplacement)}px) detected.`
              : `Collective motion spike across ${spikeCount} passengers detected.`,
            maxTiltDeg,
            maxDisplacement,
            spikeCount,
          };
        }
      }
    } else {
      this.candidateStartTime = null;
    }

    return {
      incidentConfirmed,
      incidentActive,
      critA,
      critB,
      spikeCount,
      affectedTracks,
      maxDisplacement: Math.round(maxDisplacement),
      maxTiltDeg,
      activeIncident: this.activeIncident,
      cooldownRemainingSec: Math.max(0, Math.round(((this.lastIncidentConfirmedTime + cooldownWindowSec * 1000) - timestampMs) / 1000)),
      tracks: Array.from(this.tracks.values()),
    };
  }

  _updateTrack(track, box, cx, cy, poseLandmarks, time) {
    track.cx = cx;
    track.cy = cy;
    track.lastBox = box;
    track.lastSeen = time;

    const sample = {
      cx,
      cy,
      w: box.width,
      h: box.height,
      aspect: box.height / Math.max(1, box.width),
      poseLandmarks: poseLandmarks || null,
      time,
    };
    track.samples.push(sample);

    // Keep history bounded to 1500 ms
    const cutoff = time - 1500;
    while (track.samples.length > 2 && track.samples[0].time < cutoff) {
      track.samples.shift();
    }
  }
}

export const passengerIncidentTracker = new PassengerIncidentTracker();
export default passengerIncidentTracker;
