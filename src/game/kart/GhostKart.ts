import * as THREE from 'three';
import { damp, shortestAngle } from '../constants';
import { disposeObject3DResources } from '../track/meshBatcher';
import { GhostData, GhostFrame } from '../../storage/GhostStorage';
import { buildKartVisual } from './kartVisual';

export class GhostKart {
  readonly group = new THREE.Group();
  readonly position = this.group.position;
  readonly name = '幽灵车';
  yaw = 0;
  pitch = 0;
  steering = 0;
  progress = 0;
  isDrifting = false;
  speed = 0;

  private ghostData: GhostData | null = null;
  private cursor = 0;
  private wheelMeshes: THREE.Mesh[] = [];
  private frontWheelGroup = new THREE.Group();
  private haloMaterial!: THREE.MeshBasicMaterial;

  constructor() {
    this.buildVisual();
    this.group.visible = false;
  }

  setGhostData(data: GhostData | null): void {
    this.ghostData = data;
    this.cursor = 0;
    if (!data || data.frames.length === 0) {
      this.group.visible = false;
    } else {
      this.group.visible = true;
      this.playback(0);
    }
  }

  get hasData(): boolean {
    return Boolean(this.ghostData && this.ghostData.frames.length > 0);
  }

  get totalTime(): number {
    return this.ghostData?.totalTime ?? 0;
  }

  reset(): void {
    this.cursor = 0;
    if (this.ghostData && this.ghostData.frames.length > 0) {
      this.playback(0);
    }
  }

  playback(time: number, frameDelta = 0): void {
    if (!this.ghostData || this.ghostData.frames.length === 0) return;
    const frames = this.ghostData.frames;
    const totalFrames = frames.length;

    if (time <= frames[0].t) {
      const f = frames[0];
      this.applyFrame(f);
      this.updateVisual(frameDelta);
      return;
    }

    if (time >= frames[totalFrames - 1].t) {
      const f = frames[totalFrames - 1];
      this.applyFrame(f);
      this.speed = 0;
      this.updateVisual(frameDelta);
      return;
    }

    // Binary search or sequential search from cursor
    let idx = this.cursor;
    if (idx >= totalFrames - 1 || frames[idx].t > time || frames[idx + 1].t < time) {
      let low = 0;
      let high = totalFrames - 2;
      idx = 0;
      while (low <= high) {
        const mid = (low + high) >> 1;
        if (frames[mid].t <= time) {
          idx = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }
    }
    this.cursor = idx;

    const f0 = frames[idx];
    const f1 = frames[idx + 1];
    const dt = Math.max(0.0001, f1.t - f0.t);
    const alpha = Math.max(0, Math.min(1, (time - f0.t) / dt));

    this.position.x = f0.x + (f1.x - f0.x) * alpha;
    this.position.y = f0.y + (f1.y - f0.y) * alpha;
    this.position.z = f0.z + (f1.z - f0.z) * alpha;

    this.pitch = f0.pitch + (f1.pitch - f0.pitch) * alpha;
    this.yaw = f0.yaw + shortestAngle(f1.yaw - f0.yaw) * alpha;
    this.steering = f0.steer + (f1.steer - f0.steer) * alpha;
    this.progress = f0.progress + (f1.progress - f0.progress) * alpha;
    this.isDrifting = f1.drift;

    const dist = Math.hypot(f1.x - f0.x, f1.z - f0.z);
    this.speed = dist / dt;

    this.updateVisual(frameDelta);
  }

  private applyFrame(f: GhostFrame): void {
    this.position.set(f.x, f.y, f.z);
    this.pitch = f.pitch;
    this.yaw = f.yaw;
    this.steering = f.steer;
    this.progress = f.progress;
    this.isDrifting = f.drift;
  }

  updateVisual(delta: number): void {
    this.group.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    const targetLean = -this.steering * Math.min(0.08, Math.abs(this.speed) * 0.006);
    this.group.rotation.z = damp(this.group.rotation.z, targetLean, 8, Math.max(0.001, delta));

    for (const wheel of this.wheelMeshes) {
      wheel.rotation.x -= this.speed * Math.max(0.001, delta) * 1.5;
    }
    this.frontWheelGroup.rotation.y = -this.steering * 0.32;

    if (this.haloMaterial) {
      const pulse = 0.22 + Math.sin(performance.now() * 0.004) * 0.06;
      this.haloMaterial.opacity = pulse;
    }
  }

  getDebugState(): Record<string, unknown> {
    return {
      name: this.name,
      hasData: this.hasData,
      visible: this.group.visible,
      position: { x: this.position.x, y: this.position.y, z: this.position.z },
      yaw: this.yaw,
      pitch: this.pitch,
      steering: this.steering,
      progress: this.progress,
      speed: this.speed,
      isDrifting: this.isDrifting,
    };
  }

  dispose(): void {
    disposeObject3DResources(this.group);
    this.group.clear();
  }

  private buildVisual(): void {
    this.haloMaterial = new THREE.MeshBasicMaterial({
      color: 0x4fe6ff,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });

    const ghostBodyMat = new THREE.MeshStandardMaterial({
      color: 0x4fe6ff,
      emissive: 0x1878aa,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      roughness: 0.2,
    });

    const ghostDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1f5f7a,
      emissive: 0x0e3b50,
      emissiveIntensity: 0.6,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      roughness: 0.3,
    });

    const ghostAccentMat = new THREE.MeshStandardMaterial({
      color: 0x8ef5ff,
      emissive: 0x30a5c0,
      emissiveIntensity: 1.0,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      roughness: 0.1,
    });

    const lightMaterial = new THREE.MeshStandardMaterial({
      color: 0x8ef5ff,
      emissive: 0x8ef5ff,
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.85,
    });

    const parts = buildKartVisual(this.group, {
      body: ghostBodyMat,
      dark: ghostDarkMat,
      accent: ghostAccentMat,
      wheel: ghostDarkMat,
      light: lightMaterial,
      shadow: this.haloMaterial,
      shadowRadius: 1.25,
      shadowSegments: 16,
      shadowY: -0.2,
      castShadow: false,
      includeExhaust: false,
      includeShield: false,
    });
    this.wheelMeshes = parts.wheelMeshes;
    this.frontWheelGroup = parts.frontWheelGroup;
  }
}
