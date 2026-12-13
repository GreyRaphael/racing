import * as THREE from 'three';
import { damp } from '../constants';
import { Kart } from '../kart/Kart';

export interface CameraShakeDebugState {
  enabled: boolean;
  intensity: number;
  offset: { x: number; y: number; z: number };
}

export class CameraSystem {
  shakeEnabled = true;
  private readonly basePosition = new THREE.Vector3(0, 9, 14);
  private readonly desiredPosition = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private readonly shakeOffset = new THREE.Vector3();
  private shakeIntensity = 0;
  private shakeDecay = 1.6;
  private shakePhase = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    this.camera.position.copy(this.basePosition);
  }

  setShakeEnabled(enabled: boolean): void {
    this.shakeEnabled = enabled;
    if (!enabled) {
      this.resetShake();
    }
  }

  addShake(intensity: number, duration = 0.25): void {
    if (!this.shakeEnabled || intensity <= 0) return;
    const nextIntensity = Math.min(0.55, Math.max(this.shakeIntensity, intensity));
    this.shakeIntensity = nextIntensity;
    this.shakeDecay = nextIntensity / Math.max(0.05, duration);
  }

  resetShake(): void {
    this.shakeIntensity = 0;
    this.shakePhase = 0;
    this.shakeOffset.set(0, 0, 0);
  }

  getShakeDebugState(): CameraShakeDebugState {
    return {
      enabled: this.shakeEnabled,
      intensity: this.shakeIntensity,
      offset: { x: this.shakeOffset.x, y: this.shakeOffset.y, z: this.shakeOffset.z },
    };
  }

  snapTo(kart: Kart): void {
    this.resetShake();
    const forward = kart.getForward();
    this.basePosition.copy(kart.position).addScaledVector(forward, -12);
    this.basePosition.y += 7.2;
    this.camera.position.copy(this.basePosition);
    this.lookTarget.copy(kart.position).addScaledVector(forward, 14);
    this.lookTarget.y += 0.8;
    this.camera.lookAt(this.lookTarget);
    this.camera.fov = 61;
    this.camera.updateProjectionMatrix();
  }

  update(delta: number, kart: Kart): void {
    const forward = kart.getForward();
    this.desiredPosition.copy(kart.position).addScaledVector(forward, -12);
    this.desiredPosition.y += 7.2;
    this.basePosition.x = damp(this.basePosition.x, this.desiredPosition.x, 5.5, delta);
    this.basePosition.y = damp(this.basePosition.y, this.desiredPosition.y, 5.5, delta);
    this.basePosition.z = damp(this.basePosition.z, this.desiredPosition.z, 5.5, delta);

    if (this.shakeEnabled && this.shakeIntensity > 0.001) {
      this.shakePhase += delta * 58;
      const p = this.shakePhase;
      this.shakeOffset.set(
        Math.sin(p) * this.shakeIntensity,
        Math.cos(p * 1.37) * this.shakeIntensity * 0.72,
        Math.sin(p * 0.73) * this.shakeIntensity * 0.55,
      );
      this.shakeIntensity = Math.max(0, this.shakeIntensity - this.shakeDecay * delta);
      if (this.shakeIntensity <= 0.001) {
        this.shakeIntensity = 0;
        this.shakeOffset.set(0, 0, 0);
      }
    } else {
      this.shakeIntensity = 0;
      this.shakeOffset.set(0, 0, 0);
    }

    this.camera.position.copy(this.basePosition).add(this.shakeOffset);
    this.lookTarget.copy(kart.position).addScaledVector(forward, 14);
    this.lookTarget.y += 0.8;
    this.camera.lookAt(this.lookTarget);

    const boostFov = kart.boostTimer > 0 ? (kart.boostSource === 'nitro' ? 9 : 4.5) : 0;
    const targetFov = 61 + Math.min(13, Math.abs(kart.speed) * 0.48) + boostFov;
    const nextFov = damp(this.camera.fov, targetFov, 4, delta);
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
