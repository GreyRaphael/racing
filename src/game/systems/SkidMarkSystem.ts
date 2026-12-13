import * as THREE from 'three';
import { TrackId } from '../constants';
import { Kart } from '../kart/Kart';

export interface SkidMarkDebugState {
  activeCount: number;
  totalEmitted: number;
  capacity: number;
}

interface KartTrailState {
  prevL: THREE.Vector3;
  prevR: THREE.Vector3;
  hasPrev: boolean;
}

const WHEEL_HALF_TRACK = 0.82;
const REAR_AXLE_OFFSET = -0.78;
const WHEEL_GROUND_Y_OFFSET = -0.125;
const MIN_SEGMENT_LENGTH = 0.45;
const MAX_SEGMENT_LENGTH = 3.0;

export class SkidMarkSystem {
  readonly mesh: THREE.InstancedMesh;
  private readonly capacity: number;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly kartTrails = new Map<Kart, KartTrailState>();
  private readonly scratchObj = new THREE.Object3D();
  private readonly currL = new THREE.Vector3();
  private readonly currR = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();
  private readonly seg = new THREE.Vector3();
  private writeIndex = 0;
  private activeCount = 0;
  private totalEmitted = 0;

  constructor(capacity = 360) {
    this.capacity = Math.max(1, capacity);
    this.geometry = new THREE.PlaneGeometry(0.24, 1);
    this.geometry.rotateX(-Math.PI / 2);
    this.material = new THREE.MeshBasicMaterial({
      color: 0x1a1c20,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, this.capacity);
    this.mesh.frustumCulled = false;
    this.clear();
  }

  setTrackTheme(trackId: TrackId): void {
    if (trackId === 'snow') {
      this.material.color.setHex(0x7aaac8);
    } else if (trackId === 'desert' || trackId === 'atoll') {
      this.material.color.setHex(0x6b4b26);
    } else {
      this.material.color.setHex(0x1a1c20);
    }
  }

  update(karts: Kart[], playerBraking: boolean): void {
    let dirty = false;

    for (let i = 0; i < karts.length; i += 1) {
      const kart = karts[i];
      let trail = this.kartTrails.get(kart);
      if (!trail) {
        trail = {
          prevL: new THREE.Vector3(),
          prevR: new THREE.Vector3(),
          hasPrev: false,
        };
        this.kartTrails.set(kart, trail);
      }

      const absSpeed = Math.abs(kart.speed);
      const isPlayerHardBraking = i === 0 && playerBraking && absSpeed > 4;
      const shouldEmit = !kart.destroyed && ((kart.isDrifting && absSpeed > 4) || isPlayerHardBraking);

      if (!shouldEmit) {
        trail.hasPrev = false;
        continue;
      }

      const sinYaw = Math.sin(kart.yaw);
      const cosYaw = Math.cos(kart.yaw);
      const fx = -sinYaw;
      const fz = -cosYaw;
      const rx = cosYaw;
      const rz = -sinYaw;
      const y = kart.position.y + WHEEL_GROUND_Y_OFFSET;

      const rearX = kart.position.x + fx * REAR_AXLE_OFFSET;
      const rearZ = kart.position.z + fz * REAR_AXLE_OFFSET;

      this.currL.set(rearX - rx * WHEEL_HALF_TRACK, y, rearZ - rz * WHEEL_HALF_TRACK);
      this.currR.set(rearX + rx * WHEEL_HALF_TRACK, y, rearZ + rz * WHEEL_HALF_TRACK);

      if (!trail.hasPrev) {
        trail.prevL.copy(this.currL);
        trail.prevR.copy(this.currR);
        trail.hasPrev = true;
        continue;
      }

      if (this.tryEmitWheelSegment(trail.prevL, this.currL)) {
        dirty = true;
      }
      if (this.tryEmitWheelSegment(trail.prevR, this.currR)) {
        dirty = true;
      }
    }

    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  clear(): void {
    this.scratchObj.position.set(0, -999, 0);
    this.scratchObj.rotation.set(0, 0, 0);
    this.scratchObj.scale.set(0, 0, 0);
    this.scratchObj.updateMatrix();
    for (let i = 0; i < this.capacity; i += 1) {
      this.mesh.setMatrixAt(i, this.scratchObj.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.writeIndex = 0;
    this.activeCount = 0;
    this.totalEmitted = 0;
    this.kartTrails.clear();
  }

  getDebugState(): SkidMarkDebugState {
    return {
      activeCount: this.activeCount,
      totalEmitted: this.totalEmitted,
      capacity: this.capacity,
    };
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.kartTrails.clear();
  }

  private tryEmitWheelSegment(prev: THREE.Vector3, curr: THREE.Vector3): boolean {
    this.seg.subVectors(curr, prev);
    const dist = this.seg.length();
    if (dist > MAX_SEGMENT_LENGTH) {
      // Teleport or reset — skip drawing a streak across the map.
      prev.copy(curr);
      return false;
    }
    if (dist < MIN_SEGMENT_LENGTH) {
      return false;
    }

    this.mid.addVectors(prev, curr).multiplyScalar(0.5);
    const yaw = Math.atan2(this.seg.x, this.seg.z);
    const pitch = -Math.atan2(this.seg.y, Math.hypot(this.seg.x, this.seg.z));

    this.scratchObj.position.copy(this.mid);
    this.scratchObj.rotation.set(pitch, yaw, 0, 'YXZ');
    this.scratchObj.scale.set(1, 1, dist + 0.04);
    this.scratchObj.updateMatrix();

    this.mesh.setMatrixAt(this.writeIndex, this.scratchObj.matrix);
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
    this.totalEmitted += 1;
    this.activeCount = Math.min(this.capacity, this.activeCount + 1);
    prev.copy(curr);
    return true;
  }
}
