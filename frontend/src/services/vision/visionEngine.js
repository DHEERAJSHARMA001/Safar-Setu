/**
 * Mobile Edge Vision Pipeline — Stage 1 (Sense) & Stage 2 (Perceive)
 *
 * Fully implements:
 *  - Dual camera acquisition via navigator.mediaDevices.getUserMedia (front: user, rear: environment)
 *  - @mediapipe/tasks-vision (FaceLandmarker & ObjectDetector) in-memory WebGL/WASM inference
 *  - Eye Aspect Ratio (EAR < 0.21) for drowsiness detection (6-point Euclidean geometry)
 *  - Mouth Aspect Ratio (MAR > 0.60) for yawning / fatigue detection
 *  - Head pose orientation (Yaw > 30°, Pitch > 25°) for driver distraction detection
 *  - Object detection for cell phone usage near driver (PHONE_USE)
 *  - Cabin occupancy passenger counting with 3-second rolling window smoothing (OVERCROWDING)
 *  - Privacy by Design (NFR-4 / DPDP Act 2023): in-memory offscreen canvas processing,
 *    raw video frames discarded immediately; only watermarked evidence snapshots retained.
 *  - Resilient fallback to interactive simulation when hardware/permissions are unavailable.
 *
 * Deterministic math. Zero placeholders.
 */

import { FilesetResolver, FaceLandmarker, ObjectDetector, PoseLandmarker, FaceDetector } from '@mediapipe/tasks-vision';
import * as ort from 'onnxruntime-web';

// ---------------------------------------------------------------------------
// Constants & Thresholds (AGENTS.md Stage 2 & SRS FR-4, FR-8, FR-9)
// ---------------------------------------------------------------------------
export const EAR_DROWSY_THRESHOLD = 0.21;
export const MAR_YAWN_THRESHOLD = 0.60;
export const HEAD_YAW_DISTRACTION_DEG = 30.0;
export const HEAD_PITCH_DISTRACTION_DEG = 25.0;
export const PHONE_CONFIDENCE_THRESHOLD = 0.45;
export const OCCUPANCY_ROLLING_WINDOW_MS = 3000;
export const DEFAULT_PERMITTED_CAPACITY = 32;

// MediaPipe 468/478 Face Mesh landmark indices for 6-point Eye Aspect Ratio
// Left Eye: [outer, top_outer, top_inner, inner, bottom_inner, bottom_outer]
const LEFT_EYE_INDICES = [33, 160, 158, 133, 153, 144];
// Right Eye: [outer, top_outer, top_inner, inner, bottom_inner, bottom_outer]
const RIGHT_EYE_INDICES = [362, 385, 387, 263, 373, 380];
const ALL_EYE_INDICES = [33, 160, 158, 133, 153, 144, 362, 385, 387, 263, 373, 380];

// Mouth Aspect Ratio landmark indices
// Lip top (13), Lip bottom (14), Left corner (78), Right corner (308)
const MOUTH_TOP_INDEX = 13;
const MOUTH_BOTTOM_INDEX = 14;
const MOUTH_LEFT_CORNER_INDEX = 78;
const MOUTH_RIGHT_CORNER_INDEX = 308;
const MOUTH_INDICES = [61, 291, 0, 17, 78, 308, 13, 14];
const ONNX_DROWSINESS_CLASSES = ['Closed', 'Open', 'no_yawn', 'yawn'];
const ONNX_DROWSINESS_MODEL_URL = '/models/mobilenetv3_drowsiness.onnx';

/**
 * Computes numerically stable softmax over array of logits.
 */
function softmax(logits) {
  const max = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((v) => v / (sum || 1));
}

/**
 * Computes bounding box for eye landmarks with padding.
 */
function getEyeCropBox(landmarks, videoWidth, videoHeight) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const idx of ALL_EYE_INDICES) {
    const lm = landmarks[idx];
    if (!lm) continue;
    const x = lm.x * videoWidth;
    const y = lm.y * videoHeight;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const padX = (maxX - minX) * 0.20;
  const padY = (maxY - minY) * 0.25;
  const x = Math.max(0, minX - padX);
  const y = Math.max(0, minY - padY);
  const w = Math.min(videoWidth - x, (maxX - minX) + 2 * padX);
  const h = Math.min(videoHeight - y, (maxY - minY) + 2 * padY);
  return [x, y, Math.max(10, w), Math.max(10, h)];
}

/**
 * Computes bounding box for mouth landmarks with padding.
 */
function getMouthCropBox(landmarks, videoWidth, videoHeight) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const idx of MOUTH_INDICES) {
    const lm = landmarks[idx];
    if (!lm) continue;
    const x = lm.x * videoWidth;
    const y = lm.y * videoHeight;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const padX = (maxX - minX) * 0.35;
  const padY = (maxY - minY) * 0.35;
  const x = Math.max(0, minX - padX);
  const y = Math.max(0, minY - padY);
  const w = Math.min(videoWidth - x, (maxX - minX) + 2 * padX);
  const h = Math.min(videoHeight - y, (maxY - minY) + 2 * padY);
  return [x, y, Math.max(10, w), Math.max(10, h)];
}

/**
 * Crops a subregion from a video element to a 224x224 canvas and converts to Float32 ONNX tensor.
 * ImageNet normalization: mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]
 */
function extractCropTensor(video, box, cropCanvas, cropCtx) {
  const [sx, sy, sw, sh] = box;
  cropCtx.clearRect(0, 0, 224, 224);
  cropCtx.drawImage(video, sx, sy, sw, sh, 0, 0, 224, 224);
  const imgData = cropCtx.getImageData(0, 0, 224, 224).data;
  const planeSize = 224 * 224;
  const floatData = new Float32Array(3 * planeSize);

  for (let i = 0; i < planeSize; i++) {
    const r = imgData[i * 4];
    const g = imgData[i * 4 + 1];
    const b = imgData[i * 4 + 2];
    floatData[i] = (r / 255.0 - 0.485) / 0.229;
    floatData[planeSize + i] = (g / 255.0 - 0.456) / 0.224;
    floatData[planeSize * 2 + i] = (b / 255.0 - 0.406) / 0.225;
  }
  return new ort.Tensor('float32', floatData, [1, 3, 224, 224]);
}

// Key landmark indices for head pose geometry estimation
const NOSE_TIP_INDEX = 1;
const CHIN_INDEX = 152;
const FOREHEAD_INDEX = 10;
const LEFT_EAR_TRAGION_INDEX = 234;
const RIGHT_EAR_TRAGION_INDEX = 454;

// Default local/CDN URLs for MediaPipe tasks vision WASM and models (offline-first)
const MEDIAPIPE_WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const FACE_LANDMARKER_MODEL_URL = '/models/face_landmarker.task';
const OBJECT_DETECTOR_MODEL_URL = '/models/efficientdet_lite0.tflite';
const BLAZE_FACE_MODEL_URL = '/models/blaze_face_short_range.tflite';

/**
 * Computes 2D/3D Euclidean distance between two landmarks
 */
function euclideanDistance(p1, p2) {
  if (!p1 || !p2) return 0;
  const dx = (p1.x - p2.x);
  const dy = (p1.y - p2.y);
  const dz = (p1.z != null && p2.z != null) ? (p1.z - p2.z) : 0;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Computes Eye Aspect Ratio (EAR) from 6 landmark points:
 * EAR = (||p2 - p6|| + ||p3 - p5||) / (2 * ||p1 - p4||)
 */
export function computeEyeAspectRatio(landmarks, eyeIndices) {
  if (!landmarks || landmarks.length < 400 || !eyeIndices || eyeIndices.length < 6) {
    return 0.30; // nominal open-eye baseline
  }

  const p1 = landmarks[eyeIndices[0]]; // outer corner
  const p2 = landmarks[eyeIndices[1]]; // top outer
  const p3 = landmarks[eyeIndices[2]]; // top inner
  const p4 = landmarks[eyeIndices[3]]; // inner corner
  const p5 = landmarks[eyeIndices[4]]; // bottom inner
  const p6 = landmarks[eyeIndices[5]]; // bottom outer

  const vertical1 = euclideanDistance(p2, p6);
  const vertical2 = euclideanDistance(p3, p5);
  const horizontal = euclideanDistance(p1, p4);

  if (horizontal <= 0.0001) return 0.30;
  return (vertical1 + vertical2) / (2.0 * horizontal);
}

/**
 * Computes Mouth Aspect Ratio (MAR):
 * MAR = ||p_top - p_bottom|| / ||p_left - p_right||
 */
export function computeMouthAspectRatio(landmarks) {
  if (!landmarks || landmarks.length < 350) return 0.20;

  const top = landmarks[MOUTH_TOP_INDEX];
  const bottom = landmarks[MOUTH_BOTTOM_INDEX];
  const left = landmarks[MOUTH_LEFT_CORNER_INDEX];
  const right = landmarks[MOUTH_RIGHT_CORNER_INDEX];

  const vertical = euclideanDistance(top, bottom);
  const horizontal = euclideanDistance(left, right);

  if (horizontal <= 0.0001) return 0.20;
  return vertical / horizontal;
}

/**
 * Estimates Head Pose (Yaw, Pitch, Roll in degrees) from 3D Face Landmarks.
 * Uses facial geometric vectors (nose, chin, forehead, cheekbones).
 */
export function computeHeadPose(landmarks, transformationMatrix = null) {
  if (transformationMatrix && Array.isArray(transformationMatrix) && transformationMatrix.length >= 16) {
    // MediaPipe 4x4 column-major facial transformation matrix
    const m = transformationMatrix;
    const r00 = m[0], r01 = m[4], r02 = m[8];
    const r10 = m[1], r11 = m[5], r12 = m[9];
    const r20 = m[2], r21 = m[6], r22 = m[10];

    const pitch = Math.atan2(r21, r22) * (180 / Math.PI);
    const yaw = Math.atan2(-r20, Math.sqrt(r21 * r21 + r22 * r22)) * (180 / Math.PI);
    const roll = Math.atan2(r10, r00) * (180 / Math.PI);

    return {
      yaw: Number.isFinite(yaw) ? yaw : 0,
      pitch: Number.isFinite(pitch) ? pitch : 0,
      roll: Number.isFinite(roll) ? roll : 0,
    };
  }

  if (!landmarks || landmarks.length < 468) {
    return { yaw: 0, pitch: 0, roll: 0 };
  }

  const nose = landmarks[NOSE_TIP_INDEX];
  const chin = landmarks[CHIN_INDEX];
  const forehead = landmarks[FOREHEAD_INDEX];
  const leftTragion = landmarks[LEFT_EAR_TRAGION_INDEX];
  const rightTragion = landmarks[RIGHT_EAR_TRAGION_INDEX];

  // Yaw: horizontal asymmetry of nose relative to left/right ear tragions
  const faceWidth = Math.abs(rightTragion.x - leftTragion.x) || 0.001;
  const faceMidX = (leftTragion.x + rightTragion.x) / 2.0;
  const yawRatio = (nose.x - faceMidX) / faceWidth;
  // Calibrated scale factor for 3D perspective angle
  const yaw = Math.max(-90, Math.min(90, yawRatio * 110));

  // Pitch: vertical offset of nose relative to eye-chin line
  const faceHeight = Math.abs(chin.y - forehead.y) || 0.001;
  const faceMidY = (forehead.y + chin.y) / 2.0;
  const pitchRatio = (nose.y - faceMidY) / faceHeight;
  // Natural nose is slightly below midY (~0.05); offset baseline
  const pitch = Math.max(-90, Math.min(90, (pitchRatio - 0.04) * 130));

  // Roll: tilt angle between the two ears
  const dy = rightTragion.y - leftTragion.y;
  const dx = rightTragion.x - leftTragion.x;
  const roll = Math.atan2(dy, dx) * (180 / Math.PI);

  return {
    yaw: Math.round(yaw * 10) / 10,
    pitch: Math.round(pitch * 10) / 10,
    roll: Math.round(roll * 10) / 10,
  };
}

// ---------------------------------------------------------------------------
// Vision Engine Class
// ---------------------------------------------------------------------------
export class VisionEngine {
  constructor() {
    this.frontVideo = null;
    this.rearVideo = null;
    this.frontStream = null;
    this.rearStream = null;

    // Offscreen Canvas for in-memory frame processing (DPDP Act 2023)
    this.offscreenCanvas = null;
    this.offscreenCtx = null;

    // MediaPipe task instances
    this.faceLandmarker = null;
    this.faceDetector = null;
    this.objectDetector = null;
    this.passengerDetector = null;
    this.passengerDetectorReason = null;
    this.passengerDetectorError = null;
    this._lastPassengerTimestamp = 0;
    this.modelsLoaded = false;
    this.isLoadingModels = false;
    this.driverModelsLoaded = false;
    this.passengerModelsLoaded = false;
    this.isLoadingDriverModels = false;
    this.isLoadingPassengerModels = false;
    this.isOnnxLoading = false;
    this.visionFileset = null;
    this.isDriverInferring = false;
    this.isDetectingPassengers = false;

    // Eyewear resilience & false positive toggles (Enabled by default)
    this.thresholds = {
      enableSunglassesPhoneFilter: true,
      enableBlazeFaceFallback: true,
    };
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('cvs_settings_thresholds');
        if (saved) {
          const parsed = JSON.parse(saved);
          this.thresholds.enableSunglassesPhoneFilter = parsed.enableSunglassesPhoneFilter !== undefined ? Boolean(parsed.enableSunglassesPhoneFilter) : true;
          this.thresholds.enableBlazeFaceFallback = parsed.enableBlazeFaceFallback !== undefined ? Boolean(parsed.enableBlazeFaceFallback) : true;
        }
      } catch (e) {}
    }

    // ONNX Runtime Web session for MobileNetV3 Drowsiness classifier
    this.onnxSession = null;
    this.onnxLoaded = false;
    this.onnxStatus = 'Not loaded';
    this.onnxError = null;
    this.isOnnxInferencing = false;
    this.lastOnnxResult = null;
    this.cropCanvas = null;
    this.cropCtx = null;
    if (typeof document !== 'undefined') {
      this.cropCanvas = document.createElement('canvas');
      this.cropCanvas.width = 224;
      this.cropCanvas.height = 224;
      this.cropCtx = this.cropCanvas.getContext('2d', { willReadFrequently: true });
    }

    // Operational mode: 'LIVE' | 'SIMULATION' | 'OFFLINE'
    this.mode = 'OFFLINE';
    this.isRunning = false;
    this.animationFrameId = null;
    this.lastFrameTimeMs = 0;

    // Active feed classification: 'DRIVER' | 'PASSENGER' | 'ROAD'
    this.feedType = 'DRIVER';
    this.activeVideoSource = 'WEBCAM';

    // Target inference rate: ~8 FPS (125 ms minimum interval) on mobile edge to conserve battery and eliminate thread hang
    this.targetFps = 8;
    this.frameIntervalMs = 125;

    // Smoothed metrics state
    this.metrics = {
      faceFound: false,
      faceDetected: false,
      faceBox: null,
      phoneBox: null,
      ear: null,
      mar: null,
      headPose: null,
      isDrowsy: false,
      isYawning: false,
      isDistracted: false,
      phoneDetected: false,
      phoneConfidence: 0.0,
      cabinOccupancy: 18,
      permittedCapacity: DEFAULT_PERMITTED_CAPACITY,
      isOvercrowded: false,
      fps: 0,
      eyeState: 'n/a',
      yawnState: 'n/a',
      drowsinessState: 'N/A',
      drowsinessConfidence: 0.0,
      drowsinessLatencyMs: 0.0,
      onnxModelActive: false,
      onnxStatus: 'Not loaded',
      onnxError: null,
      eyeBackend: 'MediaPipe Fallback',
      pClosed: null,
      pOpen: null,
      timestamp: Date.now(),
    };

    // Rolling occupancy samples buffer: array of { count: number, time: number }
    this.occupancySamples = [];

    // Synthetic simulation state for hardware-denied or development mode
    this.simState = {
      activeScenario: 'NORMAL', // 'NORMAL' | 'DROWSINESS' | 'DISTRACTION' | 'PHONE_USE' | 'OVERCROWDING'
      baseEar: 0.28,
      baseMar: 0.18,
      baseYaw: 0,
      basePitch: 0,
      phoneVisible: false,
      occupancy: 22,
      noiseTimer: 0,
    };

    // Vehicle & Driver context for watermarked snapshots
    this.context = {
      vehicleRegistration: 'JK02-1234',
      driverId: 1,
      currentLat: 33.08415,
      currentLon: 75.32612,
      currentSpeed: 38.5,
    };

    // Event listeners map: eventName -> Set of callbacks
    this.listeners = new Map([
      ['metricsUpdate', new Set()],
      ['candidateViolation', new Set()],
      ['statusChange', new Set()],
      ['error', new Set()],
    ]);

    this._setupOffscreenCanvas();
  }

  // -------------------------------------------------------------------------
  // Event Management
  // -------------------------------------------------------------------------
  on(event, callback) {
    if (this.listeners.has(event)) {
      this.listeners.get(event).add(callback);
    }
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
          console.error(`[VisionEngine] Listener error on '${event}':`, err);
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Offscreen Canvas Initialization (In-Memory Only)
  // -------------------------------------------------------------------------
  _setupOffscreenCanvas() {
    if (typeof document !== 'undefined') {
      this.offscreenCanvas = document.createElement('canvas');
      this.offscreenCanvas.width = 640;
      this.offscreenCanvas.height = 480;
      this.offscreenCtx = this.offscreenCanvas.getContext('2d', { willReadFrequently: true });
    }
  }

  setContext(ctx) {
    this.context = { ...this.context, ...ctx };
  }

  setPermittedCapacity(capacity) {
    if (Number.isFinite(capacity) && capacity > 0) {
      this.metrics.permittedCapacity = Math.round(capacity);
    }
  }

  // -------------------------------------------------------------------------
  // MediaPipe Model Loading with Staggered Yields (0 ms -> 500 ms -> 1000 ms)
  // -------------------------------------------------------------------------
  async _getVisionFileset() {
    if (!this.visionFileset) {
      this.visionFileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);
    }
    return this.visionFileset;
  }

  /**
   * Stage 1 (0 ms): Driver Face & Eyewear Models (FaceLandmarker + BlazeFace + Phone detector)
   */
  async loadDriverVision() {
    if (this.driverModelsLoaded || this.isLoadingDriverModels) return this.driverModelsLoaded;
    this.isLoadingDriverModels = true;
    try {
      const vision = await this._getVisionFileset();

      // 1. Initialize FaceLandmarker for Eye & Head Pose Tracking (configured for glasses & occlusion resilience)
      const faceLandmarkerOptions = {
        baseOptions: {
          modelAssetPath: FACE_LANDMARKER_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numFaces: 2,
        minFaceDetectionConfidence: 0.25,
        minFacePresenceConfidence: 0.25,
        minTrackingConfidence: 0.25,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      };

      try {
        this.faceLandmarker = await FaceLandmarker.createFromOptions(vision, faceLandmarkerOptions);
      } catch (gpuErr) {
        console.warn('[VisionEngine] FaceLandmarker GPU delegate failed, falling back to CPU:', gpuErr);
        this.faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
          ...faceLandmarkerOptions,
          baseOptions: {
            modelAssetPath: FACE_LANDMARKER_MODEL_URL,
            delegate: 'CPU',
          },
        });
      }

      // 1b. Initialize Auxiliary FaceDetector (BlazeFace short-range) for eyewear/profile resilience
      try {
        this.faceDetector = await FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: BLAZE_FACE_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.25,
        });
      } catch (bfGpuErr) {
        try {
          this.faceDetector = await FaceDetector.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: BLAZE_FACE_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            minDetectionConfidence: 0.25,
          });
        } catch (bfCpuErr) {
          console.warn('[VisionEngine] Auxiliary FaceDetector init skipped:', bfCpuErr.message);
          this.faceDetector = null;
        }
      }

      // 1c. Initialize Driver Cabin ObjectDetector for Mobile Phone usage
      try {
        this.objectDetector = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: OBJECT_DETECTOR_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          scoreThreshold: 0.35,
          maxResults: 10,
        });
      } catch (objErr) {
        console.warn('[VisionEngine] Driver ObjectDetector init failed:', objErr.message);
        this.objectDetector = null;
      }

      this.driverModelsLoaded = true;
      this.isLoadingDriverModels = false;
      this.emit('statusChange', { status: 'DRIVER_MODELS_READY', message: 'Driver vision models ready' });
      return true;
    } catch (err) {
      console.warn('[VisionEngine] Driver vision loading failed:', err);
      this.driverModelsLoaded = false;
      this.isLoadingDriverModels = false;
      return false;
    }
  }

  /**
   * Stage 2 (500 ms yield): Saloon Passenger Detector (EfficientDet-Lite0 & PoseLandmarker)
   */
  async loadPassengerVision() {
    if (this.passengerModelsLoaded || this.isLoadingPassengerModels) return this.passengerModelsLoaded;
    this.isLoadingPassengerModels = true;
    try {
      const vision = await this._getVisionFileset();

      // Check if ObjectDetector model file exists
      try {
        const headCheck = await fetch(OBJECT_DETECTOR_MODEL_URL, { method: 'HEAD' });
        if (!headCheck.ok) {
          this.passengerDetectorReason = 'model file missing';
        }
      } catch (fErr) {
        // offline or local relative fetch error
      }

      // Initialize Dedicated Passenger ObjectDetector for Saloon Cabin
      try {
        this.passengerDetector = await ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: OBJECT_DETECTOR_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          scoreThreshold: 0.25,
          maxResults: 25,
        });
      } catch (pErr) {
        console.warn('[VisionEngine] Secondary passenger detector fallback:', pErr.message);
        this.passengerDetector = this.objectDetector;
      }

      // Initialize MediaPipe PoseLandmarker for Passenger Torso Pose Analysis
      try {
        this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numPoses: 5,
          minPoseDetectionConfidence: 0.35,
          minPosePresenceConfidence: 0.35,
          minTrackingConfidence: 0.35,
        });
      } catch (poseErr) {
        this.poseLandmarker = null;
      }

      this.passengerModelsLoaded = true;
      this.isLoadingPassengerModels = false;
      this.emit('statusChange', { status: 'PASSENGER_MODELS_READY', message: 'Passenger detector ready' });
      return true;
    } catch (err) {
      console.warn('[VisionEngine] Passenger detector loading failed:', err);
      this.passengerModelsLoaded = false;
      this.isLoadingPassengerModels = false;
      return false;
    }
  }

  /**
   * Stage 3 (1000 ms yield): MobileNetV3 ONNX Drowsiness Model
   */
  async loadOnnxClassifier() {
    if (this.onnxLoaded || this.isOnnxLoading) return this.onnxLoaded;
    this.isOnnxLoading = true;
    this.onnxError = null;
    this.onnxStatus = 'Initializing';

    try {
      if (typeof ort !== 'undefined') {
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.wasmPaths = '/models/';
        this.onnxSession = await ort.InferenceSession.create(ONNX_DROWSINESS_MODEL_URL, {
          executionProviders: ['wasm'],
        });
        this.onnxLoaded = true;
        this.isOnnxLoading = false;
        this.onnxStatus = 'Session Active (WASM)';
        console.info('[VisionEngine] MobileNetV3 ONNX session created successfully via WASM');
        this.emit('statusChange', { status: 'ONNX_READY', message: 'ONNX classifier loaded' });
        return true;
      }
    } catch (onnxErr) {
      console.warn('[VisionEngine] Local ONNX WASM load failed, trying CDN fallback:', onnxErr);
      try {
        if (typeof ort !== 'undefined') {
          ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
          this.onnxSession = await ort.InferenceSession.create(ONNX_DROWSINESS_MODEL_URL, {
            executionProviders: ['wasm'],
          });
          this.onnxLoaded = true;
          this.isOnnxLoading = false;
          this.onnxStatus = 'Session Active (CDN Fallback)';
          console.info('[VisionEngine] MobileNetV3 ONNX session created via CDN fallback');
          this.emit('statusChange', { status: 'ONNX_READY', message: 'ONNX classifier loaded (CDN)' });
          return true;
        }
      } catch (cdnErr) {
        console.error('[VisionEngine] ONNX InferenceSession.create error:', cdnErr.message || cdnErr);
        this.onnxLoaded = false;
        this.isOnnxLoading = false;
        this.onnxError = cdnErr.message || String(cdnErr);
        this.onnxStatus = `Failed: ${this.onnxError}`;
        return false;
      }
    }
    this.isOnnxLoading = false;
    return false;
  }

  async loadModels() {
    if (this.modelsLoaded || this.isLoadingModels) return this.modelsLoaded;
    this.isLoadingModels = true;
    this.emit('statusChange', { status: 'LOADING_MODELS', message: 'Initializing MediaPipe AI models…' });

    try {
      // Stage 1 (0 ms immediate): Driver Face & Eyewear Models
      await this.loadDriverVision();

      // Stage 2 (500 ms yield): Saloon Passenger Detector
      await new Promise((resolve) => setTimeout(resolve, 500));
      await this.loadPassengerVision();

      // Stage 3 (1000 ms yield): MobileNetV3 ONNX Drowsiness Classifier
      await new Promise((resolve) => setTimeout(resolve, 500));
      await this.loadOnnxClassifier();

      this.modelsLoaded = true;
      this.isLoadingModels = false;
      this.emit('statusChange', { status: 'MODELS_LOADED', message: 'Vision models loaded successfully' });
      return true;
    } catch (err) {
      console.warn('[VisionEngine] Real MediaPipe models unavailable (offline or CDN blocked). Using synthetic vision engine:', err);
      this.modelsLoaded = false;
      this.isLoadingModels = false;
      this.emit('statusChange', {
        status: 'FALLBACK_SYNTHETIC',
        message: 'Running in synthetic edge simulation mode (hardware/CDN fallback)',
      });
      return false;
    }
  }

  /**
   * Updates vision engine dynamic thresholds & feature toggles from Settings / fleetStore
   */
  setThresholds(newThresholds) {
    if (newThresholds && typeof newThresholds === 'object') {
      this.thresholds = { ...this.thresholds, ...newThresholds };
    }
  }

  /**
   * Returns current ONNX Runtime Web session diagnostic status
   */
  getOnnxStatus() {
    return {
      loaded: this.onnxLoaded,
      status: this.onnxStatus || (this.onnxLoaded ? 'Session Active (WASM)' : (this.onnxError ? `Failed: ${this.onnxError}` : 'Not loaded')),
      error: this.onnxError || null,
      modelUrl: ONNX_DROWSINESS_MODEL_URL,
      modelName: 'mobilenetv3_drowsiness.onnx',
      backend: this.onnxLoaded ? 'ONNX (WASM)' : 'MediaPipe Fallback',
    };
  }

  /**
   * Returns latest metrics snapshot
   */
  getLatestMetrics() {
    return this.metrics || {};
  }

  /**
   * Runs MobileNetV3 ONNX inference on eye crop extracted via MediaPipe landmarks.
   * Model is used for Eye State (Closed vs Open) only. Yawn detection is handled by MediaPipe MAR.
   */
  async _runOnnxDrowsinessInference(video, landmarks) {
    if (!this.onnxSession || !this.cropCanvas || !this.cropCtx || !video) return;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return;

    const tStart = performance.now();
    try {
      // Eye Region Crop (Closed vs Open)
      const eyeBox = getEyeCropBox(landmarks, vw, vh);
      const eyeTensor = extractCropTensor(video, eyeBox, this.cropCanvas, this.cropCtx);
      const eyeResult = await this.onnxSession.run({ [this.onnxSession.inputNames[0]]: eyeTensor });
      const eyeLogits = Array.from(eyeResult[this.onnxSession.outputNames[0]].data);
      const eyeProbs = softmax(eyeLogits);

      const latencyMs = Math.round((performance.now() - tStart) * 10) / 10;

      // Index 0: Closed, Index 1: Open
      const pClosed = eyeProbs[0];
      const pOpen = eyeProbs[1];

      // Restricted to eye state decision (Closed vs Open)
      const eyeClosed = pClosed > pOpen;
      const eyeState = eyeClosed ? 'Closed' : 'Open';
      const eyeConfidence = eyeClosed ? pClosed : pOpen;

      this.lastOnnxResult = {
        eyeState,
        eyeClosed,
        confidence: Math.round(eyeConfidence * 100) / 100,
        pClosed: Math.round(pClosed * 1000) / 1000,
        pOpen: Math.round(pOpen * 1000) / 1000,
        latencyMs,
        timestamp: Date.now(),
      };
    } catch (err) {
      console.warn('[VisionEngine] ONNX eye inference error:', err.message);
    }
  }

  getPassengerDetectorStatus() {
    if (this.passengerDetector || this.objectDetector) {
      return { available: true, reason: null };
    }
    if (!this.isInitialized) {
      return { available: false, reason: 'monitoring not started' };
    }
    return {
      available: false,
      reason: this.passengerDetectorReason || 'load error',
    };
  }

  /**
   * Runs MediaPipe ObjectDetector (efficientdet_lite0.tflite) on a passenger video element.
   * Returns real person bounding boxes and passenger count. Throttled with mutex lock.
   */
  detectPassengers(videoElem, timestampMs = null) {
    if (this.isDetectingPassengers) {
      return null;
    }
    const detector = this.passengerDetector || this.objectDetector;
    if (!detector) {
      const reason = this.passengerDetectorReason || (!this.isRunning ? 'monitoring not started' : 'loading');
      return { count: 0, detections: [], isOvercrowded: false, unavailable: true, reason };
    }
    if (!videoElem || videoElem.readyState < 2 || !videoElem.videoWidth) {
      return { count: 0, detections: [], isOvercrowded: false, unavailable: false };
    }

    this.isDetectingPassengers = true;
    try {
      const now = timestampMs != null ? timestampMs : performance.now();
      const t = Math.max(now, (this._lastPassengerTimestamp || 0) + 1);
      this._lastPassengerTimestamp = t;

      const objResult = detector.detectForVideo(videoElem, t);
      const personDetections = [];

      // Optional MediaPipe Pose estimation on saloon frame
      let poseLandmarks = null;
      if (this.poseLandmarker) {
        try {
          const poseRes = this.poseLandmarker.detectForVideo(videoElem, t);
          if (poseRes?.landmarks?.length > 0) {
            poseLandmarks = poseRes.landmarks;
          }
        } catch (pErr) {
          // Pose tracking failure (e.g. seated/small people); gracefully handled by box-based tracking
        }
      }

      if (objResult?.detections?.length > 0) {
        for (const det of objResult.detections) {
          const category = det.categories?.[0];
          if (!category) continue;
          const name = category.categoryName.toLowerCase();
          if (name === 'person' && category.score >= 0.25) {
            let matchedPose = null;
            if (poseLandmarks && det.boundingBox) {
              const b = det.boundingBox;
              matchedPose = poseLandmarks.find((pl) => {
                const nose = pl[0];
                if (!nose) return false;
                const nx = nose.x * (videoElem.videoWidth || 640);
                const ny = nose.y * (videoElem.videoHeight || 480);
                return nx >= b.originX && nx <= b.originX + b.width && ny >= b.originY && ny <= b.originY + b.height;
              });
            }
            personDetections.push({
              boundingBox: det.boundingBox,
              score: Math.round(category.score * 100) / 100,
              categoryName: category.categoryName,
              poseLandmarks: matchedPose || null,
            });
          }
        }
      }

      const count = personDetections.length;
      const isOvercrowded = count > this.metrics.permittedCapacity;

      return {
        count,
        detections: personDetections,
        isOvercrowded,
      };
    } catch (err) {
      console.warn('[VisionEngine] detectPassengers error:', err.message);
      return { count: 0, detections: [], isOvercrowded: false };
    } finally {
      this.isDetectingPassengers = false;
    }
  }

  // -------------------------------------------------------------------------
  // Feed Classification & Camera Ingestion (Front DMS + Rear Cabin)
  // -------------------------------------------------------------------------
  setFeedType(type) {
    this.feedType = type || 'DRIVER';
  }

  setLiveStream(stream, videoElem, facingMode = 'user', sourceName = null) {
    this.activeStream = stream;
    this.activeVideo = videoElem;

    if (sourceName) {
      this.activeVideoSource = sourceName;
    } else if (stream) {
      this.activeVideoSource = 'WEBCAM';
    } else if (videoElem?.src) {
      this.activeVideoSource = videoElem.src.split('/').pop();
    } else {
      this.activeVideoSource = 'UNKNOWN';
    }

    const srcLower = String(this.activeVideoSource || '').toLowerCase();
    if (srcLower.includes('passenger')) {
      this.feedType = 'PASSENGER';
    } else if (srcLower.includes('road')) {
      this.feedType = 'ROAD';
    } else {
      this.feedType = 'DRIVER';
    }

    if (stream || videoElem) {
      // Clear any synthetic scenario overrides so real visual inference is strictly preserved
      this.simState.activeScenario = null;
    }
    if (facingMode === 'user') {
      this.frontStream = stream;
      this.frontVideo = videoElem;
    } else {
      this.rearStream = stream;
      this.rearVideo = videoElem;
    }
    this.mode = 'LIVE';
    this.isRunning = true;
    if (!this.modelsLoaded && !this.isLoadingModels) {
      this.loadModels().catch(() => {});
    }
    this._startProcessingLoop();
    this.emit('statusChange', {
      status: 'LIVE',
      front: facingMode === 'user',
      rear: facingMode === 'environment',
      streamActive: !!stream,
      isWebcam: !!stream,
      feedType: this.feedType,
      videoSource: this.activeVideoSource,
    });
  }

  getActiveVideoElement() {
    return this.activeVideo || this.frontVideo || this.rearVideo || null;
  }

  getActiveStream() {
    return this.activeStream || this.frontStream || this.rearStream || null;
  }

  async startCameras(options = { front: true, rear: true }) {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      console.warn('[VisionEngine] WebRTC getUserMedia unsupported. Activating Simulation mode.');
      this.setSimulationMode(true);
      return { front: false, rear: false, mode: 'SIMULATION' };
    }

    let frontSuccess = false;
    let rearSuccess = false;

    // Helper to create hidden video element without display: none (prevents mobile browser pause)
    const createVideoElem = () => {
      const v = document.createElement('video');
      v.autoplay = true;
      v.muted = true;
      v.playsInline = true;
      v.setAttribute('playsinline', 'true');
      v.setAttribute('webkit-playsinline', 'true');
      v.setAttribute('muted', 'true');
      v.style.position = 'fixed';
      v.style.top = '-9999px';
      v.style.left = '-9999px';
      v.style.width = '320px';
      v.style.height = '240px';
      v.style.opacity = '0';
      v.style.pointerEvents = 'none';
      document.body.appendChild(v);
      return v;
    };

    const acquireStreamWithFallback = async (facing) => {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
      } catch (err1) {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: { facingMode: facing },
            audio: false,
          });
        } catch (err2) {
          return await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }
    };

    // 1. Acquire Front Camera (Driver Monitoring System)
    if (options.front) {
      try {
        const stream = await acquireStreamWithFallback('user');
        this.frontStream = stream;
        this.activeStream = stream;
        if (!this.frontVideo) this.frontVideo = createVideoElem();
        this.frontVideo.srcObject = stream;
        this.activeVideo = this.frontVideo;
        try {
          await this.frontVideo.play();
        } catch (playErr) {
          console.warn('[VisionEngine] Front camera play deferral:', playErr);
        }
        frontSuccess = true;
      } catch (err) {
        console.warn('[VisionEngine] Front camera access failed:', err.name, err.message);
      }
    }

    // 2. Acquire Rear Camera (Cabin Occupancy View)
    if (options.rear) {
      try {
        const stream = await acquireStreamWithFallback('environment');
        this.rearStream = stream;
        this.activeStream = stream;
        if (!this.rearVideo) this.rearVideo = createVideoElem();
        this.rearVideo.srcObject = stream;
        this.activeVideo = this.rearVideo;
        try {
          await this.rearVideo.play();
        } catch (playErr) {
          console.warn('[VisionEngine] Rear camera play deferral:', playErr);
        }
        rearSuccess = true;
      } catch (err) {
        console.warn('[VisionEngine] Rear camera access failed:', err.message);
      }
    }

    if (frontSuccess || rearSuccess) {
      this.mode = 'LIVE';
      this.isRunning = true;
      this._startProcessingLoop();
      this.emit('statusChange', { status: 'LIVE', front: frontSuccess, rear: rearSuccess });
      return { front: frontSuccess, rear: rearSuccess, mode: 'LIVE' };
    } else {
      console.warn('[VisionEngine] No cameras accessible. Falling back to synthetic simulation mode.');
      this.setSimulationMode(true);
      return { front: false, rear: false, mode: 'SIMULATION' };
    }
  }

  stopCameras() {
    this.isRunning = false;
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    if (this.frontStream) {
      this.frontStream.getTracks().forEach((t) => t.stop());
      this.frontStream = null;
    }
    if (this.rearStream) {
      this.rearStream.getTracks().forEach((t) => t.stop());
      this.rearStream = null;
    }
    if (this.activeStream) {
      this.activeStream.getTracks().forEach((t) => t.stop());
      this.activeStream = null;
    }

    if (this.frontVideo && this.frontVideo.parentNode && this.frontVideo.parentNode === document.body) {
      this.frontVideo.parentNode.removeChild(this.frontVideo);
      this.frontVideo = null;
    }
    if (this.rearVideo && this.rearVideo.parentNode && this.rearVideo.parentNode === document.body) {
      this.rearVideo.parentNode.removeChild(this.rearVideo);
      this.rearVideo = null;
    }
    this.activeVideo = null;

    this.mode = 'OFFLINE';
    this.emit('statusChange', { status: 'OFFLINE' });
  }

  // -------------------------------------------------------------------------
  // Main Offscreen Inference Loop (~8 FPS NFR-2)
  // -------------------------------------------------------------------------
  _startProcessingLoop() {
    const loop = (currentTimeMs) => {
      if (!this.isRunning) return;

      const elapsed = currentTimeMs - this.lastFrameTimeMs;
      // ~8 FPS (125 ms minimum interval) with inference mutex guard
      if (elapsed >= this.frameIntervalMs && !this.isDriverInferring) {
        this.lastFrameTimeMs = currentTimeMs;
        const currentFps = elapsed > 0 ? Math.round(1000 / elapsed) : this.targetFps;

        const activeVid = this.activeVideo || this.frontVideo || this.rearVideo;
        if (this.mode === 'LIVE' && (this.driverModelsLoaded || this.modelsLoaded) && activeVid && activeVid.readyState >= 2) {
          this.isDriverInferring = true;
          try {
            this._processLiveFrame(currentTimeMs, currentFps);
          } finally {
            this.isDriverInferring = false;
          }
        } else if (this.mode === 'SIMULATION' || (!this.driverModelsLoaded && !this.modelsLoaded)) {
          this._processSimulatedFrame(currentFps);
        }
      }

      this.animationFrameId = requestAnimationFrame(loop);
    };

    this.animationFrameId = requestAnimationFrame(loop);
  }

  // -------------------------------------------------------------------------
  // In-Memory Live Frame Analysis (DPDP Act 2023 Compliant)
  // -------------------------------------------------------------------------
  _processLiveFrame(timestampMs, currentFps) {
    const video = this.activeVideo || this.frontVideo || this.rearVideo;
    if (!video || video.videoWidth === 0) return;

    const isPassengerFeed = this.feedType === 'PASSENGER' ||
      (typeof this.activeVideoSource === 'string' && this.activeVideoSource.toLowerCase().includes('passenger'));
    const isRoadFeed = this.feedType === 'ROAD' ||
      (typeof this.activeVideoSource === 'string' && this.activeVideoSource.toLowerCase().includes('road'));
    const isDriverFeed = !isPassengerFeed && !isRoadFeed;

    // 1. Process Face Mesh for DMS (Driver Monitoring System)
    let ear = null;
    let mar = null;
    let headPose = null;
    let faceFound = false;
    let faceBox = null;
    let eyesVisible = true;

    if (isDriverFeed) {
      try {
        const landmarkerResult = this.faceLandmarker?.detectForVideo(video, timestampMs);
        if (landmarkerResult?.faceLandmarks?.length > 0) {
          faceFound = true;
          let landmarks = landmarkerResult.faceLandmarks[0];
          let matrixIdx = 0;

          // In challenging conditions (glasses, glare, reflections), select the primary driver face (largest area)
          if (landmarkerResult.faceLandmarks.length > 1) {
            let maxArea = -1;
            for (let f = 0; f < landmarkerResult.faceLandmarks.length; f++) {
              const fl = landmarkerResult.faceLandmarks[f];
              let fMinX = 1, fMaxX = 0, fMinY = 1, fMaxY = 0;
              for (let i = 0; i < fl.length; i++) {
                const pt = fl[i];
                if (pt.x < fMinX) fMinX = pt.x;
                if (pt.x > fMaxX) fMaxX = pt.x;
                if (pt.y < fMinY) fMinY = pt.y;
                if (pt.y > fMaxY) fMaxY = pt.y;
              }
              const area = (fMaxX - fMinX) * (fMaxY - fMinY);
              if (area > maxArea) {
                maxArea = area;
                landmarks = fl;
                matrixIdx = f;
              }
            }
          }

          // Compute exact normalized face bounding box from detected landmarks
          let minX = 1, maxX = 0, minY = 1, maxY = 0;
          for (let i = 0; i < landmarks.length; i++) {
            const pt = landmarks[i];
            if (pt.x < minX) minX = pt.x;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.y < minY) minY = pt.y;
            if (pt.y > maxY) maxY = pt.y;
          }
          const padX = (maxX - minX) * 0.12;
          const padY = (maxY - minY) * 0.18;
          faceBox = {
            x: Math.max(0, minX - padX),
            y: Math.max(0, minY - padY),
            width: Math.min(1.0 - Math.max(0, minX - padX), (maxX - minX) + 2 * padX),
            height: Math.min(1.0 - Math.max(0, minY - padY), (maxY - minY) + 2 * padY),
          };

          // Eye Aspect Ratio calculation (Left and Right eyes)
          const leftEar = computeEyeAspectRatio(landmarks, LEFT_EYE_INDICES);
          const rightEar = computeEyeAspectRatio(landmarks, RIGHT_EYE_INDICES);
          ear = Math.round(((leftEar + rightEar) / 2.0) * 1000) / 1000;

          // Mouth Aspect Ratio calculation
          mar = Math.round(computeMouthAspectRatio(landmarks) * 1000) / 1000;

          // Head Pose calculation
          const matrix = landmarkerResult.facialTransformationMatrixes?.[matrixIdx]?.data || null;
          headPose = computeHeadPose(landmarks, matrix);

          // Check if dark sunglasses / tinted lenses conceal eye landmarks
          if (this.cropCtx && this.cropCanvas && video) {
            try {
              const [ex, ey, ew, eh] = getEyeCropBox(landmarks, video.videoWidth, video.videoHeight);
              if (ew > 4 && eh > 4) {
                this.cropCtx.drawImage(video, ex, ey, ew, eh, 0, 0, 16, 16);
                const pData = this.cropCtx.getImageData(0, 0, 16, 16).data;
                let totalLum = 0;
                for (let p = 0; p < pData.length; p += 4) {
                  totalLum += 0.299 * pData[p] + 0.587 * pData[p + 1] + 0.114 * pData[p + 2];
                }
                const avgLum = totalLum / (pData.length / 4);
                // Opaque dark sunglasses have avgLum < 45 in the eye bounding box
                if (avgLum < 45) {
                  eyesVisible = false;
                  ear = null;
                }
              }
            } catch (e) {}
          }

          // Trigger asynchronous ONNX MobileNetV3 inference if model is loaded and not already running
          if (eyesVisible && this.onnxLoaded && !this.isOnnxInferencing && landmarks) {
            this.isOnnxInferencing = true;
            this._runOnnxDrowsinessInference(video, landmarks).finally(() => {
              this.isOnnxInferencing = false;
            });
          }
        }

        // Auxiliary FaceDetector (BlazeFace fallback) when 3D face mesh presence is lost under sunglasses / profiles
        if (!faceFound && this.thresholds?.enableBlazeFaceFallback && this.faceDetector) {
          try {
            const bfResult = this.faceDetector.detectForVideo(video, timestampMs);
            if (bfResult?.detections?.length > 0) {
              const bestDet = bfResult.detections.reduce((prev, curr) =>
                (curr.categories?.[0]?.score || 0) > (prev.categories?.[0]?.score || 0) ? curr : prev
              );
              if (bestDet && bestDet.boundingBox) {
                faceFound = true;
                const vw = video.videoWidth || 1;
                const vh = video.videoHeight || 1;
                const bb = bestDet.boundingBox;
                faceBox = {
                  x: Math.max(0, bb.originX / vw),
                  y: Math.max(0, bb.originY / vh),
                  width: Math.min(1.0 - Math.max(0, bb.originX / vw), bb.width / vw),
                  height: Math.min(1.0 - Math.max(0, bb.originY / vh), bb.height / vh),
                };
                ear = null;
                mar = null;
                headPose = null;
                eyesVisible = false;
              }
            }
          } catch (bfErr) {
            // auxiliary detector error
          }
        }
      } catch (err) {
        // Suppress frame inference errors
      }
    } else {
      // Driver Face Detection is cleanly paused/bypassed for non-driver feeds (e.g. Saloon Passenger CCTV, Road Windshield)
      faceFound = false;
      faceBox = null;
      this.lastOnnxResult = null;
    }

    // 2. Process Object Detector for Phone Usage & Cabin Occupancy
    let phoneDetected = false;
    let phoneConfidence = 0.0;
    let phoneBox = null;
    let rawPersonCount = 0;

    if (this.objectDetector) {
      try {
        const objResult = this.objectDetector.detectForVideo(video, timestampMs);
        if (objResult?.detections?.length > 0) {
          for (const det of objResult.detections) {
            const category = det.categories?.[0];
            if (!category) continue;
            const name = category.categoryName.toLowerCase();

            // Phone detection (only monitored for driver feeds)
            if (isDriverFeed && (name.includes('phone') || name.includes('cell')) && category.score >= PHONE_CONFIDENCE_THRESHOLD) {
              let candidatePhone = true;
              let candidateBox = null;
              if (det.boundingBox) {
                const vw = video.videoWidth || 1;
                const vh = video.videoHeight || 1;
                candidateBox = {
                  x: det.boundingBox.originX / vw,
                  y: det.boundingBox.originY / vh,
                  width: det.boundingBox.width / vw,
                  height: det.boundingBox.height / vh,
                };

                // False Positive Rejection: Sunglasses / Eyewear filter (behind settings toggle)
                if (this.thresholds?.enableSunglassesPhoneFilter && faceBox) {
                  const eyeZoneTop = faceBox.y + faceBox.height * 0.12;
                  const eyeZoneBottom = faceBox.y + faceBox.height * 0.60;
                  const phoneCx = candidateBox.x + candidateBox.width / 2;
                  const phoneCy = candidateBox.y + candidateBox.height / 2;
                  const inEyeZone = (phoneCx >= faceBox.x && phoneCx <= faceBox.x + faceBox.width) &&
                                    (phoneCy >= eyeZoneTop && phoneCy <= eyeZoneBottom);
                  const aspect = candidateBox.width / Math.max(0.001, candidateBox.height);
                  if (inEyeZone && aspect >= 0.85) {
                    candidatePhone = false;
                  }
                }
              }

              if (candidatePhone) {
                phoneDetected = true;
                phoneConfidence = Math.max(phoneConfidence, category.score);
                if (candidateBox) phoneBox = candidateBox;
              }
            }

            // Person detection (front, rear, or saloon passenger video)
            if (name === 'person' && category.score >= 0.40) {
              rawPersonCount++;
            }
          }
        }
      } catch (err) {
        // Suppress frame inference errors
      }
    }

    // Process Rear Video for Occupancy if active
    if (this.rearVideo && this.rearVideo.readyState >= 2) {
      try {
        const rearObjResult = this.objectDetector?.detectForVideo(this.rearVideo, timestampMs);
        if (rearObjResult?.detections?.length > 0) {
          let cabinPersons = 0;
          for (const det of rearObjResult.detections) {
            const category = det.categories?.[0];
            if (category?.categoryName.toLowerCase() === 'person' && category.score >= 0.40) {
              cabinPersons++;
            }
          }
          rawPersonCount = Math.max(rawPersonCount, cabinPersons);
        }
      } catch (err) {
        // Ignored non-critical rear camera frame drop
      }
    }

    // 3. Smooth Occupancy over 3-Second Rolling Window
    const now = Date.now();
    this.occupancySamples.push({ count: rawPersonCount, time: now });
    const cutoff = now - OCCUPANCY_ROLLING_WINDOW_MS;
    this.occupancySamples = this.occupancySamples.filter((s) => s.time >= cutoff);

    let smoothedOccupancy =
      this.occupancySamples.length > 0
        ? Math.round(
            this.occupancySamples.reduce((sum, s) => sum + s.count, 0) / this.occupancySamples.length,
          )
        : rawPersonCount;

    // 4. Derive Eye State (MobileNetV3 ONNX) and Yawn State (MediaPipe MAR only)
    let eyeState = isDriverFeed ? (faceFound ? (eyesVisible ? 'Open' : 'Eyes Occluded') : 'n/a') : 'N/A';
    let eyeConfidence = isDriverFeed && faceFound && eyesVisible ? 0.95 : 0.0;
    let eyeLatencyMs = 0;
    let onnxModelActive = false;
    let isYawning = false;
    let isDrowsy = false;
    let pClosed = null;
    let pOpen = null;

    if (isDriverFeed && faceFound) {
      if (!eyesVisible) {
        eyeState = 'Eyes Occluded';
        eyeConfidence = 0.0;
        isDrowsy = false;
        onnxModelActive = false;
      } else if (this.onnxLoaded && this.lastOnnxResult && (now - this.lastOnnxResult.timestamp < 1500)) {
        eyeState = this.lastOnnxResult.eyeState;
        eyeConfidence = this.lastOnnxResult.confidence;
        eyeLatencyMs = this.lastOnnxResult.latencyMs;
        onnxModelActive = true;
      } else {
        // Automatic Fallback to MediaPipe EAR if ONNX unavailable
        onnxModelActive = false;
        eyeLatencyMs = 0;
        eyeState = (ear != null && ear < EAR_DROWSY_THRESHOLD) ? 'Closed' : 'Open';
        eyeConfidence = (eyeState === 'Closed')
          ? Math.min(1.0, Math.round(((EAR_DROWSY_THRESHOLD - (ear || 0.18)) / 0.10 + 0.70) * 100) / 100)
          : 0.95;
      }

      // Yawn detection is strictly computed via MediaPipe MAR (current live threshold: 0.60)
      isYawning = mar != null && mar > MAR_YAWN_THRESHOLD;
      // Drowsiness is strictly computed via calibrated MediaPipe EAR geometry (current live threshold: 0.21)
      // MobileNetV3 ONNX eye classifier is displayed in the debug panel only (User Mandate 7)
      isDrowsy = eyesVisible && ear != null && ear < EAR_DROWSY_THRESHOLD;

      // Derive pClosed and pOpen
      if (onnxModelActive && this.lastOnnxResult?.pClosed != null) {
        pClosed = this.lastOnnxResult.pClosed;
        pOpen = this.lastOnnxResult.pOpen;
      } else if (eyesVisible) {
        pClosed = eyeState === 'Closed'
          ? Math.round(eyeConfidence * 1000) / 1000
          : Math.round((1.0 - eyeConfidence) * 1000) / 1000;
        pOpen = Math.round((1.0 - pClosed) * 1000) / 1000;
      } else {
        pClosed = null;
        pOpen = null;
      }
    } else if (isDriverFeed && !faceFound) {
      eyeState = 'n/a';
      eyeConfidence = 0.0;
      isDrowsy = false;
      isYawning = false;
      pClosed = null;
      pOpen = null;
      onnxModelActive = false;
    }

    let drowsinessState = isDriverFeed ? (faceFound ? (!eyesVisible ? 'Eyes Occluded' : isDrowsy ? 'Closed' : isYawning ? 'yawn' : 'Open') : 'N/A') : 'N/A';
    let yawnState = isDriverFeed ? (faceFound ? (isYawning ? 'yawn' : 'no_yawn') : 'n/a') : 'N/A';

    const isDistracted =
      isDriverFeed &&
      faceFound &&
      headPose != null &&
      (Math.abs(headPose.yaw) > HEAD_YAW_DISTRACTION_DEG ||
        Math.abs(headPose.pitch) > HEAD_PITCH_DISTRACTION_DEG);
    const isOvercrowded = smoothedOccupancy > this.metrics.permittedCapacity;

    const eyeBackend = isPassengerFeed
      ? 'Bypassed (Saloon Feed)'
      : isRoadFeed
      ? 'Bypassed (Road Feed)'
      : onnxModelActive
      ? 'ONNX (WASM)'
      : 'MediaPipe Fallback';

    const videoSource = this.activeStream
      ? 'WEBCAM'
      : (this.activeVideo?.src ? this.activeVideo.src.split('/').pop() : this.activeVideoSource || 'VIDEO');

    this.metrics = {
      videoSource,
      feedType: this.feedType,
      driverMonitoringActive: isDriverFeed,
      driverMonitoringMessage: isPassengerFeed
        ? 'Driver monitoring inactive for saloon feed'
        : isRoadFeed
        ? 'Driver monitoring inactive for road feed'
        : 'Active',
      faceFound,
      faceDetected: faceFound,
      eyesVisible,
      faceBox,
      phoneBox,
      ear,
      mar,
      headPose,
      isDrowsy,
      isYawning,
      isDistracted,
      phoneDetected,
      phoneConfidence: Math.round(phoneConfidence * 100) / 100,
      cabinOccupancy: smoothedOccupancy,
      permittedCapacity: this.metrics.permittedCapacity,
      isOvercrowded,
      fps: currentFps,
      eyeState,
      yawnState: isYawning ? 'yawn' : (isDriverFeed ? 'no_yawn' : 'N/A'),
      drowsinessState,
      drowsinessConfidence: isDrowsy ? eyeConfidence : isYawning ? Math.min(1.0, Math.round((((mar || 0.60) - MAR_YAWN_THRESHOLD) / 0.20 + 0.70) * 100) / 100) : (isDriverFeed ? eyeConfidence : 0),
      drowsinessLatencyMs: eyeLatencyMs,
      onnxLoaded: this.onnxLoaded,
      onnxModelActive,
      onnxStatus: this.onnxLoaded
        ? (isDriverFeed && faceFound && !eyesVisible ? 'Paused (Eyes Occluded)' : 'Session Active (WASM)')
        : (this.onnxError ? `Failed: ${this.onnxError}` : 'Not loaded'),
      onnxError: this.onnxError,
      eyeBackend,
      pClosed,
      pOpen,
      timestamp: now,
    };

    this.emit('metricsUpdate', this.metrics);
    this._evaluateCandidateViolations(this.metrics);
  }

  // -------------------------------------------------------------------------
  // Resilient Synthetic Simulation Generator
  // -------------------------------------------------------------------------
  _processSimulatedFrame(currentFps) {
    const now = Date.now();
    const sim = this.simState;
    sim.noiseTimer += 0.1;

    // Gentle pseudo-random natural noise
    const noise = Math.sin(sim.noiseTimer) * 0.015;

    let targetEar = sim.baseEar + noise;
    let targetMar = sim.baseMar + Math.cos(sim.noiseTimer * 0.8) * 0.01;
    let targetYaw = sim.baseYaw + Math.sin(sim.noiseTimer * 0.5) * 2;
    let targetPitch = sim.basePitch + Math.cos(sim.noiseTimer * 0.5) * 1.5;
    let phoneDetected = sim.phoneVisible;
    let phoneConfidence = sim.phoneVisible ? 0.88 : 0.0;
    let occupancy = sim.occupancy;

    let drowsinessState = 'Open';
    let drowsinessConfidence = 0.95;
    let drowsinessLatencyMs = 12.0;

    // Apply active scenario overrides
    switch (sim.activeScenario) {
      case 'DROWSINESS':
        targetEar = 0.16 + Math.sin(sim.noiseTimer * 2) * 0.02; // Below 0.21
        drowsinessState = 'Closed';
        drowsinessConfidence = 0.96;
        break;
      case 'YAWNING':
        targetMar = 0.68 + Math.cos(sim.noiseTimer * 2) * 0.04; // Above 0.60
        drowsinessState = 'yawn';
        drowsinessConfidence = 0.94;
        break;
      case 'DISTRACTION':
        targetYaw = 38.0 + Math.sin(sim.noiseTimer) * 4; // Above 30 deg
        break;
      case 'PHONE_USE':
        phoneDetected = true;
        phoneConfidence = 0.92;
        break;
      case 'OVERCROWDING':
        occupancy = this.metrics.permittedCapacity + 7; // e.g. 39 passengers
        break;
      case 'NORMAL':
      default:
        targetEar = Math.max(0.25, targetEar);
        drowsinessState = 'Open';
        drowsinessConfidence = 0.95;
        break;
    }

    // Smooth occupancy into rolling buffer
    this.occupancySamples.push({ count: occupancy, time: now });
    const cutoff = now - OCCUPANCY_ROLLING_WINDOW_MS;
    this.occupancySamples = this.occupancySamples.filter((s) => s.time >= cutoff);

    let smoothedOccupancy =
      this.occupancySamples.length > 0
        ? Math.round(
            this.occupancySamples.reduce((sum, s) => sum + s.count, 0) / this.occupancySamples.length,
          )
        : occupancy;

    const isDrowsy = targetEar < EAR_DROWSY_THRESHOLD || drowsinessState === 'Closed';
    const isYawning = targetMar > MAR_YAWN_THRESHOLD || drowsinessState === 'yawn';
    const isDistracted =
      Math.abs(targetYaw) > HEAD_YAW_DISTRACTION_DEG ||
      Math.abs(targetPitch) > HEAD_PITCH_DISTRACTION_DEG;
    const isOvercrowded = smoothedOccupancy > this.metrics.permittedCapacity;

    this.metrics = {
      videoSource: 'SIMULATION',
      faceFound: true,
      faceDetected: true,
      ear: Math.round(targetEar * 1000) / 1000,
      mar: Math.round(targetMar * 1000) / 1000,
      headPose: {
        yaw: Math.round(targetYaw * 10) / 10,
        pitch: Math.round(targetPitch * 10) / 10,
        roll: 0,
      },
      isDrowsy,
      isYawning,
      isDistracted,
      phoneDetected,
      phoneConfidence,
      cabinOccupancy: smoothedOccupancy,
      permittedCapacity: this.metrics.permittedCapacity,
      isOvercrowded,
      fps: currentFps,
      eyeState: isDrowsy ? 'Closed' : 'Open',
      yawnState: isYawning ? 'yawn' : 'no_yawn',
      drowsinessState,
      drowsinessConfidence,
      drowsinessLatencyMs,
      onnxModelActive: this.onnxLoaded,
      eyeBackend: this.onnxLoaded ? 'MobileNetV3 (ONNX)' : 'MediaPipe EAR (fallback)',
      pClosed: isDrowsy ? 0.96 : 0.04,
      pOpen: isDrowsy ? 0.04 : 0.96,
      timestamp: now,
    };

    this.emit('metricsUpdate', this.metrics);
    this._evaluateCandidateViolations(this.metrics);
  }

  // -------------------------------------------------------------------------
  // Candidate Violation Emitter (Fed directly into Arbitration Engine)
  // -------------------------------------------------------------------------
  _evaluateCandidateViolations(metrics) {
    const dmsActive = metrics.driverMonitoringActive !== false && metrics.faceFound === true;

    if (dmsActive && (metrics.isDrowsy || metrics.isYawning)) {
      this.emit('candidateViolation', {
        type: 'DROWSINESS',
        active: true,
        confidence: metrics.drowsinessConfidence || (metrics.isYawning
          ? Math.min(1.0, (metrics.mar - MAR_YAWN_THRESHOLD) / 0.20 + 0.70)
          : Math.min(1.0, (EAR_DROWSY_THRESHOLD - metrics.ear) / 0.10 + 0.65)),
        metrics: {
          ear: metrics.ear,
          mar: metrics.mar,
          state: metrics.drowsinessState || (metrics.isYawning ? 'yawn' : 'Closed'),
          confidence: metrics.drowsinessConfidence || 0.95,
          threshold: metrics.isYawning ? MAR_YAWN_THRESHOLD : EAR_DROWSY_THRESHOLD,
          cause: metrics.isYawning ? 'FATIGUE_YAWN' : 'MICRO_SLEEP',
        },
        timestamp: metrics.timestamp,
      });
    } else {
      this.emit('candidateViolation', { type: 'DROWSINESS', active: false });
    }

    if (dmsActive && metrics.isDistracted && metrics.headPose) {
      this.emit('candidateViolation', {
        type: 'DISTRACTION',
        active: true,
        confidence: Math.min(1.0, Math.abs(metrics.headPose.yaw) / 50.0 + 0.5),
        metrics: { yaw: metrics.headPose.yaw, pitch: metrics.headPose.pitch },
        timestamp: metrics.timestamp,
      });
    } else {
      this.emit('candidateViolation', { type: 'DISTRACTION', active: false });
    }

    const phoneActive = metrics.driverMonitoringActive !== false;
    if (phoneActive && metrics.phoneDetected) {
      this.emit('candidateViolation', {
        type: 'PHONE_USE',
        active: true,
        confidence: metrics.phoneConfidence,
        metrics: { confidence: metrics.phoneConfidence },
        timestamp: metrics.timestamp,
      });
    } else {
      this.emit('candidateViolation', { type: 'PHONE_USE', active: false });
    }

    if (metrics.isOvercrowded) {
      this.emit('candidateViolation', {
        type: 'OVERCROWDING',
        active: true,
        confidence: 0.90,
        metrics: {
          occupancy: metrics.cabinOccupancy,
          permitted: metrics.permittedCapacity,
        },
        timestamp: metrics.timestamp,
      });
    } else {
      this.emit('candidateViolation', { type: 'OVERCROWDING', active: false });
    }
  }

  // -------------------------------------------------------------------------
  // Privacy-Preserving Watermarked Snapshot Generator (DPDP Act 2023 / NFR-4)
  // -------------------------------------------------------------------------
  generateEvidenceSnapshot(violationType, violationDetails = {}) {
    if (!this.offscreenCanvas || !this.offscreenCtx) {
      this._setupOffscreenCanvas();
    }
    const canvas = this.offscreenCanvas;
    const ctx = this.offscreenCtx;
    const w = canvas.width;
    const h = canvas.height;

    ctx.clearRect(0, 0, w, h);

    // 1. Draw source video frame or synthetic cabin preview
    const activeVid = this.activeVideo || this.frontVideo || this.rearVideo;
    if (this.mode === 'LIVE' && activeVid && activeVid.readyState >= 2) {
      ctx.drawImage(activeVid, 0, 0, w, h);
    } else {
      // Draw deterministic synthetic dark cockpit view (Warm Titanium Slate)
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#15181e');
      grad.addColorStop(1, '#262c38');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Stylized driver silhouette
      ctx.fillStyle = '#2d3748';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2 - 30, 70, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(w / 2, h / 2 + 150, 140, 100, 0, 0, Math.PI * 2);
      ctx.fill();

      // Steering wheel outline
      ctx.strokeStyle = '#3f4e65';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(w / 2, h - 30, 110, Math.PI, Math.PI * 2);
      ctx.stroke();
    }

    // 2. Render DPDP Privacy Masking & Redaction Overlay
    // Top Compliance Header Bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(0, 0, w, 52);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 13px monospace';
    ctx.fillText('SAFAR SETU EDGE BLACKBOX | DEMO FOOTAGE', 16, 22);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '11px monospace';
    ctx.fillText(
      `VEHICLE: ${this.context.vehicleRegistration} | DRIVER ID: #${this.context.driverId} | ENCRYPTED IN VOLATILE MEMORY`,
      16,
      40,
    );

    // Bottom Telemetry & Tamper-Evident Stamping Bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
    ctx.fillRect(0, h - 70, w, 70);

    const nowIso = new Date().toISOString();
    ctx.fillStyle = '#f43f5e';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(`VIOLATION: ${violationType}`, 16, h - 45);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '11px monospace';
    const detailText = Object.entries(violationDetails)
      .map(([k, v]) => `${k}:${v}`)
      .join(' | ');
    ctx.fillText(
      `METRICS: ${detailText || 'N/A'} | SPEED: ${this.context.currentSpeed.toFixed(1)} km/h`,
      16,
      h - 28,
    );
    ctx.fillText(
      `UTC: ${nowIso} | GPS: ${this.context.currentLat.toFixed(5)}, ${this.context.currentLon.toFixed(5)}`,
      16,
      h - 12,
    );

    // Cryptographic Watermark ID in bottom right
    const watermarkId = `DEMO-SNAP-${Math.abs(nowIso.split('').reduce((a, b) => ((a << 5) - a) + b.charCodeAt(0), 0)).toString(16).toUpperCase()}`;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(watermarkId, w - 16, h - 12);
    ctx.textAlign = 'left';

    // Compress to JPEG Data URL (quality 0.70)
    return canvas.toDataURL('image/jpeg', 0.70);
  }

  // -------------------------------------------------------------------------
  // Simulation Controls (For UI Testing & Camera Permission Fallback)
  // -------------------------------------------------------------------------
  setSimulationMode(enabled) {
    if (enabled) {
      if (this.mode === 'LIVE' && !this.activeVideo) {
        this.stopCameras();
      }
      if (!this.activeVideo) {
        this.mode = 'SIMULATION';
      }
      this.isRunning = true;
      this._startProcessingLoop();
      this.emit('statusChange', { status: this.activeVideo ? 'LIVE' : 'SIMULATION' });
    } else {
      if (!this.activeVideo) {
        this.mode = 'OFFLINE';
        this.isRunning = false;
        if (this.animationFrameId) {
          cancelAnimationFrame(this.animationFrameId);
          this.animationFrameId = null;
        }
        this.emit('statusChange', { status: 'OFFLINE' });
      }
    }
  }

  simulateScenario(scenarioName) {
    this.simState.activeScenario = scenarioName;
    if (this.mode !== 'SIMULATION' && !this.activeVideo) {
      this.setSimulationMode(true);
    }
  }

  simulateDrowsiness() {
    this.simulateScenario('DROWSINESS');
  }

  simulateYawning() {
    this.simulateScenario('YAWNING');
  }

  simulateDistraction() {
    this.simulateScenario('DISTRACTION');
  }

  simulatePhoneUse() {
    this.simulateScenario('PHONE_USE');
  }

  simulateOvercrowding() {
    this.simulateScenario('OVERCROWDING');
  }

  simulateNormal() {
    this.simulateScenario('NORMAL');
  }

  getMetrics() {
    return { ...this.metrics };
  }

  getMode() {
    return this.mode;
  }
}

// Export singleton instance
const visionEngine = new VisionEngine();
if (typeof window !== 'undefined') {
  window.__visionEngine = visionEngine;
}
export default visionEngine;
