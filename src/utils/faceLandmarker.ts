import { FaceLandmarker, FilesetResolver, type NormalizedLandmark } from '@mediapipe/tasks-vision';

export type ScanSector = 'center' | 'left' | 'right' | 'up' | 'down';

export interface FaceZoneAnalysis {
  id: 'forehead' | 'eyes' | 'nose' | 'chin';
  title: string;
  score: number;
  summary: string;
  detail: string;
  color: string;
}

export interface FullFaceMap {
  harmonyScore: number;
  faceShape: string;
  landmarkCount: number;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  zones: FaceZoneAnalysis[];
  landmarks: Array<{ x: number; y: number; z: number }>;
}

let cachedLandmarker: FaceLandmarker | null = null;

export async function getFaceLandmarker(runningMode: 'VIDEO' | 'IMAGE'): Promise<FaceLandmarker> {
  if (!cachedLandmarker) {
    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm',
    );
    cachedLandmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
        delegate: 'GPU',
      },
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: true,
      runningMode,
      numFaces: 1,
    });
  } else {
    await cachedLandmarker.setOptions({ runningMode });
  }
  return cachedLandmarker;
}

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function extractPoseFromLandmarks(lm: NormalizedLandmark[]) {
  const nose = lm[1];
  const leftCheek = lm[234];
  const rightCheek = lm[454];
  const forehead = lm[10];
  const chin = lm[152];
  const leftEye = lm[33];
  const rightEye = lm[263];

  const dL = dist2D(nose, leftCheek);
  const dR = dist2D(nose, rightCheek);
  const yawDeg = ((dL - dR) / (dL + dR + 1e-6)) * 65;

  const faceLen = dist2D(forehead, chin) + 1e-6;
  const eyeMidY = (leftEye.y + rightEye.y) * 0.5;
  const pitchDeg = ((nose.y - eyeMidY) / faceLen - 0.27) * 85;

  const rollDeg = (Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x) * 180) / Math.PI;

  return {
    yawDeg: Number(yawDeg.toFixed(1)),
    pitchDeg: Number(pitchDeg.toFixed(1)),
    rollDeg: Number(rollDeg.toFixed(1)),
  };
}

export function detectSector(yawDeg: number, pitchDeg: number): ScanSector {
  if (yawDeg < -12) return 'left';
  if (yawDeg > 12) return 'right';
  if (pitchDeg < -10) return 'up';
  if (pitchDeg > 10) return 'down';
  return 'center';
}

export function computeFullFaceAnalysis(lm: NormalizedLandmark[]): FullFaceMap {
  const pose = extractPoseFromLandmarks(lm);

  const foreheadTop = lm[10];
  const browMid = lm[9];
  const noseTip = lm[1];
  const chin = lm[152];
  const leftCheek = lm[234];
  const rightCheek = lm[454];
  const leftJaw = lm[172];
  const rightJaw = lm[397];
  const leftEyeOuter = lm[33];
  const rightEyeOuter = lm[263];
  const leftNose = lm[129];
  const rightNose = lm[358];

  const faceHeight = dist2D(foreheadTop, chin) + 1e-6;
  const cheekWidth = dist2D(leftCheek, rightCheek) + 1e-6;
  const jawWidth = dist2D(leftJaw, rightJaw);
  const pd = dist2D(leftEyeOuter, rightEyeOuter);

  const upperThird = dist2D(foreheadTop, browMid) / faceHeight;
  const midThird = dist2D(browMid, noseTip) / faceHeight;
  const lowerThird = dist2D(noseTip, chin) / faceHeight;

  const eyeSymmetry = 1 - Math.min(1, Math.abs(lm[33].y - lm[263].y) * 14);
  const noseWidthRatio = dist2D(leftNose, rightNose) / cheekWidth;
  const lwRatio = faceHeight / cheekWidth;
  const jawToCheek = jawWidth / cheekWidth;

  let faceShape = 'Oval';
  if (lwRatio > 1.5) faceShape = 'Oblong';
  else if (lwRatio < 1.2 && jawToCheek > 0.85) faceShape = 'Square';
  else if (lwRatio < 1.2) faceShape = 'Round';
  else if (jawToCheek < 0.72) faceShape = 'Heart';

  const foreheadScore = Math.round(92 - Math.abs(upperThird - 0.31) * 180);
  const eyesScore = Math.round(78 + eyeSymmetry * 19);
  const noseScore = Math.round(94 - Math.abs(noseWidthRatio - 0.26) * 160);
  const chinScore = Math.round(93 - Math.abs(lowerThird - 0.34) * 170);

  const clamp = (v: number) => Math.max(62, Math.min(98, v));
  const fS = clamp(foreheadScore);
  const eS = clamp(eyesScore);
  const nS = clamp(noseScore);
  const cS = clamp(chinScore);

  const harmonyScore = Math.round((fS + eS + nS + cS) / 4);

  return {
    harmonyScore,
    faceShape,
    landmarkCount: lm.length,
    ...pose,
    zones: [
      {
        id: 'forehead',
        title: 'Forehead',
        score: fS,
        summary: `Upper third occupies ${(upperThird * 100).toFixed(0)}% of vertical height with balanced brow spacing.`,
        detail: `Ideal upper third target is ~31%. Your forehead-to-total-height ratio is ${(upperThird * 100).toFixed(1)}%, giving clean framing for hairstyles and frames.`,
        color: '#0889E9',
      },
      {
        id: 'eyes',
        title: 'Eyes',
        score: eS,
        summary: `Inter-eye span is ${(pd / cheekWidth * 100).toFixed(0)}% of cheek width with ${(eyeSymmetry * 100).toFixed(0)}% level alignment.`,
        detail: `Roll tilt measured at ${pose.rollDeg} deg. Eye spacing and outer canthus alignment anchor your horizontal symmetry.`,
        color: '#1BAD21',
      },
      {
        id: 'nose',
        title: 'Nose',
        score: nS,
        summary: `Mid-third bridge spans ${(midThird * 100).toFixed(0)}% of face height; alar width ratio ${(noseWidthRatio * 100).toFixed(0)}%.`,
        detail: `Bridge center sits aligned between landmarks #6 and #1, providing a strong center axis for eyewear bridge fit.`,
        color: '#AA413E',
      },
      {
        id: 'chin',
        title: 'Jaw & Chin',
        score: cS,
        summary: `Lower third is ${(lowerThird * 100).toFixed(0)}% with ${jawToCheek.toFixed(2)} jaw-to-cheek taper (${faceShape}).`,
        detail: `Measured across landmarks #172, #152, and #397. This taper guides collar necklines, haircuts, and frame contrast.`,
        color: '#C98EB7',
      },
    ],
    landmarks: lm.map((p) => ({
      x: Number(p.x.toFixed(4)),
      y: Number(p.y.toFixed(4)),
      z: Number(p.z.toFixed(4)),
    })),
  };
}

export const DEMO_FACE_MAP: FullFaceMap = {
  harmonyScore: 85,
  faceShape: 'Oval',
  landmarkCount: 478,
  yawDeg: 0,
  pitchDeg: 0,
  rollDeg: 0.4,
  zones: [
    {
      id: 'forehead',
      title: 'Forehead',
      score: 85,
      summary:
        'The forehead appears slightly flat with a low hairline, making the face look shorter than ideal. Horizontal fine lines are visible, suggesting earl...',
      detail:
        'The forehead appears slightly flat with a low hairline, making the face look shorter than ideal. Horizontal fine lines are visible, suggesting early expression creasing across the upper third.',
      color: '#0889E9',
    },
    {
      id: 'eyes',
      title: 'Eyes',
      score: 84,
      summary:
        'The eyes show mild asymmetry, with the right eye slightly lower than the left. There are noticeable dark circles and slight eyelid droopi...',
      detail:
        'The eyes show mild asymmetry, with the right eye slightly lower than the left. There are noticeable dark circles and slight eyelid drooping along the outer upper fold.',
      color: '#1BAD21',
    },
    {
      id: 'nose',
      title: 'Nose',
      score: 86,
      summary:
        'The nasal bridge is slightly low, giving the face a flatter profile. The tip is bulbous, and the nostrils are somewhat wide, affecting facial balance. A...',
      detail:
        'The nasal bridge is slightly low, giving the face a flatter profile. The tip is bulbous, and the nostrils are somewhat wide, affecting facial balance across the mid-third.',
      color: '#AA413E',
    },
    {
      id: 'chin',
      title: 'Chin',
      score: 85,
      summary:
        'The chin is slightly recessed, making the lower third appear softer in profile with a gentle jawline taper...',
      detail:
        'The chin is slightly recessed, making the lower third appear softer in profile. Gentle mandibular tapering frames the lower face.',
      color: '#C98EB7',
    },
  ],
  landmarks: [],
};
