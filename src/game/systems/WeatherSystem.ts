import * as THREE from 'three';
import { TrackId } from '../constants';

export type WeatherType = 'breeze' | 'sand' | 'snow' | 'spray' | 'leaves' | 'embers' | 'petals' | 'steam' | 'motes';

export interface WeatherProfile {
  type: WeatherType;
  color: number;
  size: number;
  opacity: number;
  fallSpeed: number;
  windX: number;
  windZ: number;
  swayAmp: number;
  swayFreq: number;
}

export interface WeatherDebugState {
  type: WeatherType;
  particleCount: number;
  enabled: boolean;
}

export const WEATHER_PROFILES: Record<TrackId, WeatherProfile> = {
  meadow: {
    type: 'breeze',
    color: 0xf6ffe8,
    size: 0.22,
    opacity: 0.55,
    fallSpeed: -0.35,
    windX: 2.2,
    windZ: 0.6,
    swayAmp: 0.6,
    swayFreq: 1.6,
  },
  desert: {
    type: 'sand',
    color: 0xf0be74,
    size: 0.24,
    opacity: 0.62,
    fallSpeed: -0.4,
    windX: 5.2,
    windZ: 1.4,
    swayAmp: 0.5,
    swayFreq: 2.1,
  },
  snow: {
    type: 'snow',
    color: 0xffffff,
    size: 0.34,
    opacity: 0.85,
    fallSpeed: -2.4,
    windX: 1.1,
    windZ: 0.4,
    swayAmp: 0.9,
    swayFreq: 1.8,
  },
  atoll: {
    type: 'spray',
    color: 0xdff8ff,
    size: 0.24,
    opacity: 0.65,
    fallSpeed: -0.45,
    windX: 2.4,
    windZ: 0.9,
    swayAmp: 0.7,
    swayFreq: 1.9,
  },
  autumn: {
    type: 'leaves',
    color: 0xe86424,
    size: 0.38,
    opacity: 0.82,
    fallSpeed: -1.6,
    windX: 1.8,
    windZ: 0.7,
    swayAmp: 1.5,
    swayFreq: 2.0,
  },
  lava: {
    type: 'embers',
    color: 0xff5a1f,
    size: 0.32,
    opacity: 0.88,
    fallSpeed: 1.85,
    windX: 0.9,
    windZ: 0.5,
    swayAmp: 1.1,
    swayFreq: 2.6,
  },
  sakura: {
    type: 'petals',
    color: 0xffb7d5,
    size: 0.36,
    opacity: 0.86,
    fallSpeed: -1.2,
    windX: 1.6,
    windZ: 0.6,
    swayAmp: 1.4,
    swayFreq: 1.7,
  },
  citadel: {
    type: 'steam',
    color: 0xd8c2b0,
    size: 0.42,
    opacity: 0.45,
    fallSpeed: 1.1,
    windX: 1.2,
    windZ: 0.4,
    swayAmp: 0.7,
    swayFreq: 1.3,
  },
  crystal: {
    type: 'motes',
    color: 0x72e6ff,
    size: 0.3,
    opacity: 0.82,
    fallSpeed: 0.35,
    windX: 0.4,
    windZ: 0.2,
    swayAmp: 1.0,
    swayFreq: 1.5,
  },
};

const PARTICLE_COUNT = 220;
const VOLUME_XZ = 54;
const HALF_XZ = VOLUME_XZ * 0.5;
const VOLUME_Y = 22;
const MIN_Y_OFFSET = -2;

function wrapCoordinate(value: number, min: number, span: number): number {
  const shifted = (value - min) % span;
  return min + (shifted < 0 ? shifted + span : shifted);
}

export class WeatherSystem {
  readonly points: THREE.Points;
  enabled = true;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private readonly positions: Float32Array;
  private readonly phases: Float32Array;
  private readonly positionAttribute: THREE.BufferAttribute;
  private profile: WeatherProfile;
  private elapsed = 0;

  constructor(trackId: TrackId = 'meadow') {
    this.profile = WEATHER_PROFILES[trackId];
    this.positions = new Float32Array(PARTICLE_COUNT * 3);
    this.phases = new Float32Array(PARTICLE_COUNT);

    // Deterministic LCG seed so visual snapshots and tests are reproducible.
    let seed = 0x5f3759df;
    const nextRand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const idx = i * 3;
      this.positions[idx] = (nextRand() - 0.5) * VOLUME_XZ;
      this.positions[idx + 1] = MIN_Y_OFFSET + nextRand() * VOLUME_Y;
      this.positions[idx + 2] = (nextRand() - 0.5) * VOLUME_XZ;
      this.phases[i] = nextRand() * Math.PI * 2;
    }

    this.geometry = new THREE.BufferGeometry();
    this.positionAttribute = new THREE.BufferAttribute(this.positions, 3);
    this.geometry.setAttribute('position', this.positionAttribute);

    this.material = new THREE.PointsMaterial({
      color: this.profile.color,
      size: this.profile.size,
      opacity: this.profile.opacity,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
  }

  setTrack(trackId: TrackId): void {
    const profile = WEATHER_PROFILES[trackId];
    this.profile = profile;
    this.material.color.setHex(profile.color);
    this.material.size = profile.size;
    this.material.opacity = profile.opacity;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.points.visible = enabled;
  }

  update(delta: number, anchor: THREE.Vector3): void {
    if (!this.enabled) return;

    this.elapsed += delta;
    const p = this.profile;
    const pos = this.positions;
    const phases = this.phases;
    const minX = anchor.x - HALF_XZ;
    const minY = anchor.y + MIN_Y_OFFSET;
    const minZ = anchor.z - HALF_XZ;

    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const idx = i * 3;
      const phase = phases[i];
      const angle = this.elapsed * p.swayFreq + phase;
      const swayX = Math.sin(angle) * p.swayAmp;
      const swayZ = Math.cos(angle * 0.8) * p.swayAmp * 0.6;

      pos[idx] = wrapCoordinate(pos[idx] + (p.windX + swayX) * delta, minX, VOLUME_XZ);
      pos[idx + 1] = wrapCoordinate(pos[idx + 1] + p.fallSpeed * delta, minY, VOLUME_Y);
      pos[idx + 2] = wrapCoordinate(pos[idx + 2] + (p.windZ + swayZ) * delta, minZ, VOLUME_XZ);
    }

    this.positionAttribute.needsUpdate = true;
  }

  getDebugState(): WeatherDebugState {
    return {
      type: this.profile.type,
      particleCount: PARTICLE_COUNT,
      enabled: this.enabled,
    };
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
