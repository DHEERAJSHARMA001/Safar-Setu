/**
 * Safar Setu — Unified In-Cabin & Vehicle Alarm Manager
 * Implements AGENTS.md §3 Stage 4, SRS FR-10, NFR-5, and Multi-Source Priority Scheduling.
 *
 * Capabilities:
 *  1. Multi-Source Attribution:
 *     - Driver CAM-01 (Drowsiness, Phone Use, Yawning, Distraction, SOS)
 *     - Saloon Passenger Cabin CAM-03 (Overcrowding)
 *     - Road Windshield CAM-02 (Overspeed on Curve, Harsh Braking, Collision Impact)
 *  2. Audio Priority Queue & Voice Preemption (One voice at a time, zero overlap):
 *     - Strict Priority Order:
 *       1: ACCIDENT / IMPACT / SOS (Highest)
 *       2: DROWSINESS
 *       3: PHONE_USE
 *       4: OVERSPEED_CURVE / OVERSPEED
 *       5: HARSH_BRAKING
 *       6: OVERCROWDING
 *       7: YAWNING
 *       8: DISTRACTION / HARSH_CORNERING
 *     - Preemption: A higher-priority alert immediately cancels lower-priority speech and sounds.
 *     - Lower-priority alerts wait in the priority queue and resume in order.
 *  3. Distinct Acoustic Signatures per Source:
 *     - Driver CAM-01: High-frequency dual chime (880 Hz & 1175 Hz).
 *     - Cabin CAM-03: Mid harmonic chime (660 Hz & 784 Hz).
 *     - Road CAM-02: Descending sweep alert (523 Hz to 392 Hz).
 *  4. Stacked Active Alerts List & Independent Panel Border Flashing:
 *     - Multi-alert active state with ~10s auto-clear and manual dismissal.
 *     - Independent border flashing per source (CRITICAL = pulsing red, ADVISORY = pulsing amber).
 *  5. Audio Autoplay Unlock & Master Mute Controls:
 *     - Browser audio unlock on Start / click gesture.
 *     - Master mute toggle suppressing acoustics while maintaining visual telemetry and logging.
 */

// ---------------------------------------------------------------------------
// Canonical Sources
// ---------------------------------------------------------------------------
export const ALERT_SOURCES = {
  DRIVER: 'Driver CAM-01',
  CABIN: 'Cabin CAM-03',
  SALOON: 'Saloon CAM-03',
  ROAD: 'Road CAM-02',
  VEHICLE_SIMULATED: 'Vehicle sensors (simulated)',
  VEHICLE_IMU: 'Vehicle Telematics (IMU)',
};

// ---------------------------------------------------------------------------
// Strict Priority Hierarchy (1 = Highest, 8 = Lowest)
// ---------------------------------------------------------------------------
export const ALERT_PRIORITY = {
  ACCIDENT: 1,
  IMPACT: 1,
  SOS: 1,
  SOS_ALERT: 1,
  DROWSINESS: 2,
  PASSENGER_INCIDENT: 2,
  PHONE_USE: 3,
  OVERSPEED_CURVE: 4,
  OVERSPEED: 4,
  HARSH_BRAKING: 5,
  OVERCROWDING: 6,
  YAWNING: 7,
  DISTRACTION: 8,
  HARSH_CORNERING: 8,
};

export function getAlertPriority(type) {
  if (!type) return 8;
  const norm = String(type).trim().toUpperCase().replace(/[\s_-]+/g, '_');
  if (norm.includes('ACCIDENT') || norm.includes('IMPACT')) return 1;
  if (norm.includes('SOS')) return 1;
  if (norm.includes('DROWS')) return 2;
  if (norm.includes('INCIDENT')) return 2;
  if (norm.includes('PHONE')) return 3;
  if (norm.includes('CURVE') || norm.includes('OVERSPEED')) return 4;
  if (norm.includes('BRAK')) return 5;
  if (norm.includes('CROWD')) return 6;
  if (norm.includes('YAWN')) return 7;
  if (norm.includes('DISTRACT')) return 8;
  if (norm.includes('CORNER')) return 8;
  return 8;
}

// ---------------------------------------------------------------------------
// Canonical Spoken Voice Phrases per Source & Type
// ---------------------------------------------------------------------------
export const SPOKEN_PHRASES = {
  [ALERT_SOURCES.DRIVER]: {
    DROWSINESS: 'Driver alert. Drowsiness detected. Pull over safely immediately.',
    PHONE_USE: 'Driver alert. Put down mobile phone while driving.',
    YAWNING: 'Driver alert. Fatigue detected. Take a rest break.',
    DISTRACTION: 'Driver alert. Keep your eyes on the road ahead.',
    SOS: 'Driver alert. Manual SOS distress beacon activated.',
    SOS_ALERT: 'Driver alert. Manual SOS distress beacon activated.',
    DEFAULT: 'Driver cabin alert. Safety advisory registered.',
  },
  [ALERT_SOURCES.CABIN]: {
    PASSENGER_INCIDENT: 'Passenger incident detected in saloon.',
    OVERCROWDING: 'Saloon cabin alert. Permitted passenger capacity exceeded.',
    DEFAULT: 'Passenger compartment alert. Overcrowding advisory.',
  },
  [ALERT_SOURCES.SALOON]: {
    PASSENGER_INCIDENT: 'Passenger incident detected in saloon.',
    OVERCROWDING: 'Saloon cabin alert. Permitted passenger capacity exceeded.',
    DEFAULT: 'Passenger incident detected in saloon.',
  },
  [ALERT_SOURCES.ROAD]: {
    OVERSPEED_CURVE: 'Road alert. Sharp curve ahead. Reduce speed to safe curve limit.',
    OVERSPEED: 'Road alert. Vehicle speed exceeds corridor limit.',
    DEFAULT: 'Road alert. Drive with caution.',
  },
  [ALERT_SOURCES.VEHICLE_SIMULATED]: {
    HARSH_BRAKING: 'Simulation: Harsh braking deceleration detected.',
    IMPACT: 'Simulation: Collision impact detected.',
    ACCIDENT: 'Simulation: Collision impact detected.',
    SOS: 'Simulation: SOS distress beacon activated.',
    DEFAULT: 'Simulation: Vehicle sensor alert registered.',
  },
  [ALERT_SOURCES.VEHICLE_IMU]: {
    HARSH_BRAKING: 'Vehicle alert. Harsh braking deceleration detected.',
    HARSH_CORNERING: 'Vehicle alert. Excessive lateral cornering force. Slow down.',
    IMPACT: 'Vehicle alert. Collision deceleration impact detected.',
    DEFAULT: 'Vehicle sensor alert registered.',
  },
};

export class AlarmManager {
  constructor() {
    this.audioCtx = null;
    this.isAudioUnlocked = false;
    this.isMuted = false;

    // Active visual alerts list
    this.activeAlerts = [];
    this.alertHistory = [];

    // Audio Queue & State Machine
    this.currentPlayingAlert = null;
    this.audioQueue = []; // Array of pending alerts sorted by priority
    this.isPlayingAudio = false;

    // Cooldown tracking per category to prevent acoustic spamming (8000ms)
    this.cooldownMap = new Map();
    this.cooldownMs = 8000;

    // Auto-clear timers for visual alerts
    this.clearTimers = new Map();

    // Event listeners
    this.listeners = new Map([
      ['alertsChanged', new Set()],
      ['audioUnlocked', new Set()],
      ['muteChanged', new Set()],
    ]);

    this._setupUserGestureUnlock();
  }

  // -------------------------------------------------------------------------
  // Event Subscription
  // -------------------------------------------------------------------------
  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(callback);
    return () => this.off(event, callback);
  }

  off(event, callback) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).delete(callback);
    }
  }

  emit(event, data) {
    if (this.listeners.has(event)) {
      for (const cb of this.listeners.get(event)) {
        try {
          cb(data);
        } catch (err) {
          console.error(`[AlarmManager] Listener error on '${event}':`, err);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Audio Context & Unlock Management
  // -------------------------------------------------------------------------
  _getAudioContext() {
    if (!this.audioCtx && typeof window !== 'undefined') {
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      if (AudioCtxClass) {
        this.audioCtx = new AudioCtxClass();
      }
    }
    return this.audioCtx;
  }

  _setupUserGestureUnlock() {
    if (typeof window === 'undefined') return;

    const unlock = () => {
      this.unlockAudio();
      window.removeEventListener('click', unlock);
      window.removeEventListener('touchstart', unlock);
      window.removeEventListener('keydown', unlock);
    };

    window.addEventListener('click', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  async unlockAudio() {
    const ctx = this._getAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
          this.isAudioUnlocked = true;
          this.emit('audioUnlocked', true);
        } catch (err) {
          console.warn('[AlarmManager] AudioContext resume deferred:', err.message);
        }
      } else if (ctx.state === 'running') {
        this.isAudioUnlocked = true;
        this.emit('audioUnlocked', true);
      }
    }
    return this.isAudioUnlocked;
  }

  getIsAudioUnlocked() {
    const ctx = this._getAudioContext();
    if (ctx && ctx.state === 'running') {
      this.isAudioUnlocked = true;
    }
    return this.isAudioUnlocked;
  }

  // -------------------------------------------------------------------------
  // Master Mute Control
  // -------------------------------------------------------------------------
  toggleMute() {
    this.isMuted = !this.isMuted;
    if (this.isMuted) {
      this._cancelOngoingAudio();
    }
    this.emit('muteChanged', this.isMuted);
    return this.isMuted;
  }

  setMuted(muted) {
    this.isMuted = Boolean(muted);
    if (this.isMuted) {
      this._cancelOngoingAudio();
    }
    this.emit('muteChanged', this.isMuted);
  }

  getIsMuted() {
    return this.isMuted;
  }

  // -------------------------------------------------------------------------
  // Web Audio Tone Synthesis per Source
  // -------------------------------------------------------------------------
  playSourceTone(source, severity) {
    if (this.isMuted) return;
    const ctx = this._getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.85, now);
    masterGain.connect(ctx.destination);

    if (source === ALERT_SOURCES.CABIN || source === ALERT_SOURCES.SALOON || String(source).includes('CAM-03') || String(source).includes('Saloon')) {
      // Saloon Passenger CAM-03: Mid harmonic double chime (660 Hz & 784 Hz)
      this._synthesizeCabinTone(ctx, masterGain, now);
    } else if (source === ALERT_SOURCES.ROAD) {
      // Road CAM-02: Urgent descending sweep (523 Hz to 392 Hz)
      this._synthesizeRoadTone(ctx, masterGain, now, severity === 'CRITICAL');
    } else {
      // Driver CAM-01: Piercing dual alert tone (880 Hz & 1175 Hz)
      this._synthesizeDriverTone(ctx, masterGain, now, severity === 'CRITICAL');
    }
  }

  _synthesizeDriverTone(ctx, destination, startTime, isCritical) {
    const bursts = isCritical ? 3 : 2;
    const burstDuration = 0.09;
    const burstInterval = 0.12;

    for (let i = 0; i < bursts; i++) {
      const t = startTime + i * burstInterval;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(i % 2 === 0 ? 880.0 : 1174.66, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.8, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + burstDuration);

      osc.connect(gain);
      gain.connect(destination);
      osc.start(t);
      osc.stop(t + burstDuration + 0.01);
    }
  }

  _synthesizeCabinTone(ctx, destination, startTime) {
    // 2-step harmonic chime: Tone 1 (659.25 Hz, E5) -> Tone 2 (783.99 Hz, G5)
    const notes = [659.25, 783.99];
    notes.forEach((freq, idx) => {
      const t = startTime + idx * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.7, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

      osc.connect(gain);
      gain.connect(destination);
      osc.start(t);
      osc.stop(t + 0.23);
    });
  }

  _synthesizeRoadTone(ctx, destination, startTime, isCritical) {
    // Descending sweep: 523.25 Hz (C5) down to 392.00 Hz (G4)
    const repeats = isCritical ? 2 : 1;
    for (let i = 0; i < repeats; i++) {
      const t = startTime + i * 0.22;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(523.25, t);
      osc.frequency.exponentialRampToValueAtTime(392.00, t + 0.18);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.75, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);

      osc.connect(gain);
      gain.connect(destination);
      osc.start(t);
      osc.stop(t + 0.20);
    }
  }

  // -------------------------------------------------------------------------
  // Speech Synthesis & Spoken Phrase Resolution
  // -------------------------------------------------------------------------
  getSpokenPhrase(alert) {
    const { source, type, customPhrase } = alert;
    if (customPhrase) return customPhrase;

    const sourcePhrases = SPOKEN_PHRASES[source] || SPOKEN_PHRASES[ALERT_SOURCES.DRIVER];
    const norm = String(type).trim().toUpperCase().replace(/[\s_-]+/g, '_');

    for (const [key, phrase] of Object.entries(sourcePhrases)) {
      if (norm.includes(key)) return phrase;
    }
    return sourcePhrases.DEFAULT || `Safety alert: ${type}`;
  }

  // -------------------------------------------------------------------------
  // Audio Queue & Priority Preemption Engine
  // -------------------------------------------------------------------------
  _dispatchAudio(alert) {
    if (this.isMuted || typeof window === 'undefined' || !window.speechSynthesis) {
      return;
    }

    const alertPriority = getAlertPriority(alert.type);

    // If something is currently playing:
    if (this.isPlayingAudio && this.currentPlayingAlert) {
      const currentPriority = getAlertPriority(this.currentPlayingAlert.type);

      // Higher priority alert arrives (strictly lower priority number, e.g. 1 < 2)
      if (alertPriority < currentPriority) {
        // PREEMPTION: Stop ongoing speech immediately!
        const interruptedAlert = this.currentPlayingAlert;
        this._cancelOngoingAudio();

        // Re-queue interrupted alert by priority if it is still active in activeAlerts
        if (interruptedAlert && this.activeAlerts.some((a) => a.id === interruptedAlert.id)) {
          this.audioQueue.push(interruptedAlert);
          this.audioQueue.sort((a, b) => getAlertPriority(a.type) - getAlertPriority(b.type));
        }

        // Immediately start speaking the higher-priority alert
        this._playAudioAlert(alert);
      } else {
        // Equal or lower priority: Wait in the queue
        this.audioQueue.push(alert);
        this.audioQueue.sort((a, b) => getAlertPriority(a.type) - getAlertPriority(b.type));
      }
    } else {
      // Nothing is playing: Play immediately
      this._playAudioAlert(alert);
    }
  }

  _playAudioAlert(alert) {
    this.isPlayingAudio = true;
    this.currentPlayingAlert = alert;

    // 1. Play offline dual-tone acoustic chime
    this.playSourceTone(alert.source, alert.severity);

    // 2. Play spoken voice prompt
    const phrase = this.getSpokenPhrase(alert);
    const isCritical = alert.severity === 'CRITICAL';

    try {
      const utterance = new SpeechSynthesisUtterance(phrase);
      utterance.rate = 1.05;
      utterance.pitch = isCritical ? 1.15 : 1.0;
      utterance.volume = 0.9;

      const voices = window.speechSynthesis.getVoices();
      const preferredVoice =
        voices.find((v) => v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Google'))) ||
        voices.find((v) => v.lang.startsWith('en'));
      if (preferredVoice) utterance.voice = preferredVoice;

      const finishHandler = () => {
        this.isPlayingAudio = false;
        this.currentPlayingAlert = null;

        // Filter queue so only alerts that are STILL ACTIVE in activeAlerts remain
        this.audioQueue = this.audioQueue.filter((queued) =>
          this.activeAlerts.some((a) => a.id === queued.id)
        );

        // Sort strictly by priority so higher-priority (lower number) plays first:
        // Drowsiness (priority 2) strictly before Harsh braking (priority 5)
        this.audioQueue.sort((a, b) => getAlertPriority(a.type) - getAlertPriority(b.type));

        // Process next queued alert if any
        if (this.audioQueue.length > 0) {
          const nextAlert = this.audioQueue.shift();
          this._playAudioAlert(nextAlert);
        }
      };

      utterance.onend = finishHandler;
      utterance.onerror = (e) => {
        console.warn('[AlarmManager] Speech synthesis ended with error/cancellation:', e.error);
        finishHandler();
      };

      // Ensure synthesizer is not stalled
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn('[AlarmManager] Speech synthesis execution failed:', err);
      this.isPlayingAudio = false;
      this.currentPlayingAlert = null;
    }
  }

  _cancelOngoingAudio() {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    this.isPlayingAudio = false;
  }

  // -------------------------------------------------------------------------
  // Primary Trigger Method
  // -------------------------------------------------------------------------
  triggerAlert({
    source = ALERT_SOURCES.DRIVER,
    type = 'SAFETY_ALERT',
    severity = 'ADVISORY',
    details = '',
    customPhrase = null,
    isSimulated = false,
    record = null,
  }) {
    const now = Date.now();
    const priority = getAlertPriority(type);
    const categoryKey = `${source}_${type}`;

    // Anti-spam cooldown check: suppress repeated audio alerts within 8s unless priority <= 2 (CRITICAL)
    const lastTriggered = this.cooldownMap.get(categoryKey) || 0;
    const isCooldownActive = priority > 2 && now - lastTriggered < this.cooldownMs;

    const alertId = `alt-${now}-${Math.floor(Math.random() * 1000)}`;
    const alertEntry = {
      id: alertId,
      source,
      type,
      severity,
      priority,
      details: details || `${type.replace(/_/g, ' ')} detected`,
      customPhrase,
      isSimulated: Boolean(isSimulated),
      timestamp: new Date().toISOString(),
      record,
    };

    // Update active visual alerts stack (newest on top)
    this.activeAlerts.unshift(alertEntry);
    this.alertHistory.unshift(alertEntry);
    if (this.alertHistory.length > 50) this.alertHistory.pop();

    // Auto-clear from active list after 10 seconds
    const timer = setTimeout(() => {
      this.dismissAlert(alertId);
    }, 10000);
    this.clearTimers.set(alertId, timer);

    this.emit('alertsChanged', [...this.activeAlerts]);

    // Dispatch audio if not suppressed by cooldown
    if (!isCooldownActive) {
      this.cooldownMap.set(categoryKey, now);
      this._dispatchAudio(alertEntry);
    }

    return alertEntry;
  }

  // -------------------------------------------------------------------------
  // Dismissal & Active State Queries
  // -------------------------------------------------------------------------
  dismissAlert(id) {
    if (this.clearTimers.has(id)) {
      clearTimeout(this.clearTimers.get(id));
      this.clearTimers.delete(id);
    }

    const idx = this.activeAlerts.findIndex((a) => a.id === id);
    if (idx !== -1) {
      this.activeAlerts.splice(idx, 1);
      this.emit('alertsChanged', [...this.activeAlerts]);
    }
  }

  dismissAll() {
    for (const timer of this.clearTimers.values()) {
      clearTimeout(timer);
    }
    this.clearTimers.clear();
    this.activeAlerts = [];
    this.audioQueue = [];
    this._cancelOngoingAudio();
    this.emit('alertsChanged', []);
  }

  getActiveAlerts() {
    return [...this.activeAlerts];
  }

  getAlertsForSource(source) {
    return this.activeAlerts.filter((a) => a.source === source);
  }

  getPanelFlashingState(source) {
    const alerts = this.getAlertsForSource(source);
    if (alerts.length === 0) return null;
    const hasCritical = alerts.some((a) => a.severity === 'CRITICAL');
    return hasCritical ? 'CRITICAL' : 'ADVISORY';
  }
}

// Export singleton instance
const alarmManager = new AlarmManager();
export default alarmManager;
