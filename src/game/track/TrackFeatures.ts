import * as THREE from 'three';
import { BOOST_PAD_CONFIG } from '../constants';
import type { TrackSample } from './Track';

export interface BoostPadData {
  id: number;
  progress: number;
  lateralOffset: number;
  length: number;
  width: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  lateral: THREE.Vector3;
  yaw: number;
  pitch: number;
}

export interface TurnChevronData {
  progress: number;
  outsideSign: -1 | 1;
  turnDir: -1 | 1;
  curvature: number;
  position: THREE.Vector3;
  yaw: number;
}

const CURVATURE_WINDOW = 4;
const BOOST_PAD_LATERAL_OFFSETS = [0, -1.4, 1.4, 0, -1.4] as const;
const BOOST_PAD_MAX_COUNT = 5;
const BOOST_PAD_MIN_COUNT = 4;
const CHEVRON_CURVATURE_THRESHOLD = 0.028;
const CHEVRON_MIN_RUN_SAMPLES = 4;
const CHEVRON_SPACING_METERS = 5.5;
const CHEVRON_BOARD_TILT_RAD = (16 * Math.PI) / 180;

function circularProgressDiff(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 1 - diff);
}

/**
 * Computes signed horizontal curvature (rad/m) at each track sample using a
 * symmetric +/-4 sample window.
 * Sign invariant: kappa > 0 => right turn (+lateral), outside is -lateral (outsideSign = -1, turnDir = +1).
 */
export function computeSignedCurvatures(samples: TrackSample[]): number[] {
  const n = samples.length;
  if (n === 0) return [];
  const curvatures = new Array<number>(n);

  for (let i = 0; i < n; i += 1) {
    const prev = samples[(i - CURVATURE_WINDOW + n) % n];
    const next = samples[(i + CURVATURE_WINDOW) % n];
    const dtx = next.tangent.x - prev.tangent.x;
    const dtz = next.tangent.z - prev.tangent.z;

    let ds = 0;
    for (let step = -CURVATURE_WINDOW; step < CURVATURE_WINDOW; step += 1) {
      const a = samples[(i + step + n) % n].position;
      const b = samples[(i + step + 1 + n) % n].position;
      ds += Math.hypot(b.x - a.x, b.z - a.z);
    }

    const lat = samples[i].lateral;
    curvatures[i] = (dtx * lat.x + dtz * lat.z) / Math.max(0.5, ds);
  }

  return curvatures;
}

export function computeBoostPads(samples: TrackSample[], trackLength: number): BoostPadData[] {
  const n = samples.length;
  if (n === 0) return [];

  const curvatures = computeSignedCurvatures(samples);
  const minSpacing = Math.max(
    BOOST_PAD_CONFIG.minSpacingProgress,
    (BOOST_PAD_CONFIG.length * 2) / Math.max(1, trackLength),
  );

  interface ScoredCandidate {
    index: number;
    score: number;
  }

  const primaryCandidates: ScoredCandidate[] = [];
  const fallbackCandidates: ScoredCandidate[] = [];

  for (let i = 0; i < n; i += 1) {
    const sample = samples[i];
    if (
      sample.progress < BOOST_PAD_CONFIG.startExclusionMin ||
      sample.progress > BOOST_PAD_CONFIG.startExclusionMax
    ) {
      continue;
    }

    const absK = Math.abs(curvatures[i]);
    const prevAbsK = Math.abs(curvatures[(i - 6 + n) % n]);
    const isCornerExit = prevAbsK >= 0.025 && absK < 0.018;
    const isStraight = absK < 0.015;

    if (isCornerExit) {
      primaryCandidates.push({
        index: i,
        score: 2.0 + (0.018 - absK) * 30 + Math.min(0.06, prevAbsK) * 10,
      });
    } else if (isStraight) {
      primaryCandidates.push({
        index: i,
        score: 1.0 + (0.015 - absK) * 40,
      });
    }

    fallbackCandidates.push({
      index: i,
      score: -absK,
    });
  }

  primaryCandidates.sort((a, b) => b.score - a.score || a.index - b.index);
  fallbackCandidates.sort((a, b) => b.score - a.score || a.index - b.index);

  const chosenIndices: number[] = [];

  const tryPick = (candidates: ScoredCandidate[], maxCount: number, spacing: number): void => {
    for (let i = 0; i < candidates.length && chosenIndices.length < maxCount; i += 1) {
      const idx = candidates[i].index;
      const progress = samples[idx].progress;
      let tooClose = false;
      for (let j = 0; j < chosenIndices.length; j += 1) {
        if (circularProgressDiff(progress, samples[chosenIndices[j]].progress) < spacing) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        chosenIndices.push(idx);
      }
    }
  };

  tryPick(primaryCandidates, BOOST_PAD_MAX_COUNT, minSpacing);
  if (chosenIndices.length < BOOST_PAD_MIN_COUNT) {
    tryPick(fallbackCandidates, BOOST_PAD_MIN_COUNT, minSpacing);
  }

  chosenIndices.sort((a, b) => samples[a].progress - samples[b].progress);

  return chosenIndices.map((sampleIndex, padIdx) => {
    const sample = samples[sampleIndex];
    const lateralOffset = BOOST_PAD_LATERAL_OFFSETS[padIdx % BOOST_PAD_LATERAL_OFFSETS.length];
    const position = sample.position.clone().addScaledVector(sample.lateral, lateralOffset);
    const tangent = sample.tangent.clone();
    const lateral = sample.lateral.clone();
    const yaw = Math.atan2(tangent.x, tangent.z);
    const pitch = -Math.atan2(tangent.y, Math.hypot(tangent.x, tangent.z));

    return {
      id: padIdx,
      progress: sample.progress,
      lateralOffset,
      length: BOOST_PAD_CONFIG.length,
      width: BOOST_PAD_CONFIG.width,
      position,
      tangent,
      lateral,
      yaw,
      pitch,
    };
  });
}

export function buildBoostPadsVisual(
  pads: BoostPadData[],
  parentGroup: THREE.Group,
): { update(delta: number): void } {
  if (pads.length === 0) {
    return { update: () => {} };
  }

  const baseGeometry = new THREE.BoxGeometry(BOOST_PAD_CONFIG.width, 0.04, BOOST_PAD_CONFIG.length);
  const baseMaterial = new THREE.MeshStandardMaterial({
    color: 0x102430,
    emissive: 0x06485e,
    emissiveIntensity: 0.65,
    roughness: 0.35,
    metalness: 0.45,
  });
  const baseMesh = new THREE.InstancedMesh(baseGeometry, baseMaterial, pads.length);
  baseMesh.receiveShadow = true;

  const chevronBarGeometry = new THREE.BoxGeometry(1.05, 0.035, 0.26);
  const chevronMaterial = new THREE.MeshStandardMaterial({
    color: 0x5ff4ff,
    emissive: 0x00d8ff,
    emissiveIntensity: 1.25,
    roughness: 0.25,
    metalness: 0.1,
  });
  const chevronZOffsets = [-1.55, 0, 1.55] as const;
  const chevronMesh = new THREE.InstancedMesh(
    chevronBarGeometry,
    chevronMaterial,
    pads.length * chevronZOffsets.length * 2,
  );

  const padTransform = new THREE.Object3D();
  const barTransform = new THREE.Object3D();
  const worldMatrix = new THREE.Matrix4();
  let chevronIdx = 0;

  for (let i = 0; i < pads.length; i += 1) {
    const pad = pads[i];
    padTransform.position.set(pad.position.x, pad.position.y + 0.105, pad.position.z);
    padTransform.rotation.set(pad.pitch, pad.yaw, 0, 'YXZ');
    padTransform.scale.setScalar(1);
    padTransform.updateMatrix();
    baseMesh.setMatrixAt(i, padTransform.matrix);

    for (let c = 0; c < chevronZOffsets.length; c += 1) {
      const zOffset = chevronZOffsets[c];
      for (const side of [-1, 1] as const) {
        barTransform.position.set(side * 0.42, 0.035, zOffset);
        barTransform.rotation.set(0, side * 0.52, 0);
        barTransform.scale.setScalar(1);
        barTransform.updateMatrix();
        worldMatrix.multiplyMatrices(padTransform.matrix, barTransform.matrix);
        chevronMesh.setMatrixAt(chevronIdx, worldMatrix);
        chevronIdx += 1;
      }
    }
  }

  baseMesh.instanceMatrix.needsUpdate = true;
  chevronMesh.instanceMatrix.needsUpdate = true;
  parentGroup.add(baseMesh, chevronMesh);

  let elapsed = 0;
  return {
    update(delta: number): void {
      elapsed += delta;
      chevronMaterial.emissiveIntensity = 0.95 + 0.35 * Math.sin(elapsed * 6);
    },
  };
}

export function computeTurnChevrons(samples: TrackSample[], fenceLimit: number): TurnChevronData[] {
  const n = samples.length;
  if (n === 0) return [];

  const curvatures = computeSignedCurvatures(samples);

  // Start scanning from a non-corner sample so corner runs spanning index 0 are not split.
  let startOffset = 0;
  for (let i = 0; i < n; i += 1) {
    if (Math.abs(curvatures[i]) < CHEVRON_CURVATURE_THRESHOLD) {
      startOffset = i;
      break;
    }
  }

  const runs: number[][] = [];
  let currentRun: number[] = [];
  let currentSign = 0;

  for (let step = 0; step < n; step += 1) {
    const idx = (startOffset + step) % n;
    const k = curvatures[idx];
    const absK = Math.abs(k);
    const sign = k >= 0 ? 1 : -1;

    if (absK >= CHEVRON_CURVATURE_THRESHOLD) {
      if (currentRun.length > 0 && sign !== currentSign) {
        if (currentRun.length >= CHEVRON_MIN_RUN_SAMPLES) {
          runs.push(currentRun);
        }
        currentRun = [idx];
        currentSign = sign;
      } else {
        currentRun.push(idx);
        currentSign = sign;
      }
    } else if (currentRun.length > 0) {
      if (currentRun.length >= CHEVRON_MIN_RUN_SAMPLES) {
        runs.push(currentRun);
      }
      currentRun = [];
      currentSign = 0;
    }
  }
  if (currentRun.length >= CHEVRON_MIN_RUN_SAMPLES) {
    runs.push(currentRun);
  }

  const chevrons: TurnChevronData[] = [];
  const lateralDistance = fenceLimit + 0.55;

  for (let r = 0; r < runs.length; r += 1) {
    const run = runs[r];
    let sumKappa = 0;
    for (let i = 0; i < run.length; i += 1) {
      sumKappa += curvatures[run[i]];
    }
    const turnDir: -1 | 1 = sumKappa >= 0 ? 1 : -1;
    const outsideSign: -1 | 1 = turnDir === 1 ? -1 : 1;

    let accumulatedDist = CHEVRON_SPACING_METERS;
    for (let i = 0; i < run.length; i += 1) {
      const idx = run[i];
      if (i > 0) {
        const prevPos = samples[run[i - 1]].position;
        const currPos = samples[idx].position;
        accumulatedDist += prevPos.distanceTo(currPos);
      }
      if (accumulatedDist >= CHEVRON_SPACING_METERS) {
        accumulatedDist = 0;
        const sample = samples[idx];
        const position = sample.position.clone().addScaledVector(sample.lateral, outsideSign * lateralDistance);
        const reverseYaw = Math.atan2(-sample.tangent.x, -sample.tangent.z);
        const yaw = reverseYaw - outsideSign * CHEVRON_BOARD_TILT_RAD;

        chevrons.push({
          progress: sample.progress,
          outsideSign,
          turnDir,
          curvature: curvatures[idx],
          position,
          yaw,
        });
      }
    }
  }

  return chevrons;
}

export function buildTurnChevronsVisual(chevrons: TurnChevronData[], parentGroup: THREE.Group): void {
  if (chevrons.length === 0) return;

  const postGeometry = new THREE.BoxGeometry(0.14, 1.55, 0.14);
  const postMaterial = new THREE.MeshStandardMaterial({
    color: 0x6f7a84,
    roughness: 0.55,
    metalness: 0.45,
  });
  const postMesh = new THREE.InstancedMesh(postGeometry, postMaterial, chevrons.length);
  postMesh.castShadow = true;

  const boardGeometry = new THREE.BoxGeometry(1.15, 0.95, 0.1);
  const boardMaterial = new THREE.MeshStandardMaterial({
    color: 0x1b232a,
    roughness: 0.7,
    metalness: 0.15,
  });
  const boardMesh = new THREE.InstancedMesh(boardGeometry, boardMaterial, chevrons.length);
  boardMesh.castShadow = true;

  const arrowBarGeometry = new THREE.BoxGeometry(0.58, 0.15, 0.04);
  const arrowMaterial = new THREE.MeshStandardMaterial({
    color: 0xffd23f,
    emissive: 0xffaa00,
    emissiveIntensity: 0.55,
    roughness: 0.3,
    metalness: 0.1,
  });
  const arrowMesh = new THREE.InstancedMesh(arrowBarGeometry, arrowMaterial, chevrons.length * 2);

  const postTransform = new THREE.Object3D();
  const boardTransform = new THREE.Object3D();
  const barTransform = new THREE.Object3D();
  const worldMatrix = new THREE.Matrix4();
  let arrowIdx = 0;

  for (let i = 0; i < chevrons.length; i += 1) {
    const chevron = chevrons[i];

    postTransform.position.set(chevron.position.x, chevron.position.y + 0.775, chevron.position.z);
    postTransform.rotation.set(0, chevron.yaw, 0);
    postTransform.scale.setScalar(1);
    postTransform.updateMatrix();
    postMesh.setMatrixAt(i, postTransform.matrix);

    boardTransform.position.set(chevron.position.x, chevron.position.y + 1.55, chevron.position.z);
    boardTransform.rotation.set(0, chevron.yaw, 0);
    boardTransform.scale.setScalar(1);
    boardTransform.updateMatrix();
    boardMesh.setMatrixAt(i, boardTransform.matrix);

    // Upper chevron bar
    barTransform.position.set(0, 0.16, 0.065);
    barTransform.rotation.set(0, 0, -0.66 * chevron.turnDir);
    barTransform.scale.setScalar(1);
    barTransform.updateMatrix();
    worldMatrix.multiplyMatrices(boardTransform.matrix, barTransform.matrix);
    arrowMesh.setMatrixAt(arrowIdx, worldMatrix);
    arrowIdx += 1;

    // Lower chevron bar
    barTransform.position.set(0, -0.16, 0.065);
    barTransform.rotation.set(0, 0, 0.66 * chevron.turnDir);
    barTransform.scale.setScalar(1);
    barTransform.updateMatrix();
    worldMatrix.multiplyMatrices(boardTransform.matrix, barTransform.matrix);
    arrowMesh.setMatrixAt(arrowIdx, worldMatrix);
    arrowIdx += 1;
  }

  postMesh.instanceMatrix.needsUpdate = true;
  boardMesh.instanceMatrix.needsUpdate = true;
  arrowMesh.instanceMatrix.needsUpdate = true;
  parentGroup.add(postMesh, boardMesh, arrowMesh);
}
