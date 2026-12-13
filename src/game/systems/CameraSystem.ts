import * as THREE from 'three';
import { damp } from '../constants';
import { Kart } from '../kart/Kart';

export class CameraSystem {
  private readonly desiredPosition = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    this.camera.position.set(0, 9, 14);
  }

  snapTo(kart: Kart): void {
    const forward = kart.getForward();
    this.camera.position.copy(kart.position).addScaledVector(forward, -12);
    this.camera.position.y += 7.2;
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
    this.camera.position.x = damp(this.camera.position.x, this.desiredPosition.x, 5.5, delta);
    this.camera.position.y = damp(this.camera.position.y, this.desiredPosition.y, 5.5, delta);
    this.camera.position.z = damp(this.camera.position.z, this.desiredPosition.z, 5.5, delta);
    this.lookTarget.copy(kart.position).addScaledVector(forward, 14);
    this.lookTarget.y += 0.8;
    this.camera.lookAt(this.lookTarget);
    const targetFov = 61 + Math.min(13, Math.abs(kart.speed) * 0.48);
    const nextFov = damp(this.camera.fov, targetFov, 4, delta);
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
