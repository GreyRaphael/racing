import * as THREE from 'three';
import { BoostSource, COLORS, ItemType, clamp, damp, shortestAngle } from '../constants';
import { Track } from '../track/Track';
import { disposeObject3DResources } from '../track/meshBatcher';
import { ExhaustFlameRig, buildKartVisual } from './kartVisual';

export interface KartDebugState {
  name: string;
  speed: number;
  position: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  steering: number;
  progress: number;
  lateralOffset: number;
  lap: number;
  isOffRoad: boolean;
  isDrifting: boolean;
  lateralVelocity: number;
  destroyed: boolean;
  finished: boolean;
  boostTimer: number;
  boostStrength: number;
  boostSource: BoostSource;
  exhaustFlameActive: boolean;
  heldItem: ItemType | null;
  shieldTimer: number;
  hasShield: boolean;
}

export class Kart {
  readonly group = new THREE.Group();
  readonly position = this.group.position;
  readonly name: string;
  readonly color: number;
  speed = 0;
  yaw = 0;
  pitch = 0;
  steering = 0;
  progress = 0;
  lateralOffset = 0;
  lap = 1;
  isOffRoad = false;
  isDrifting = false;
  lateralVelocity = 0;
  destroyed = false;
  collisionCooldown = 0;
  finished = false;
  boostTimer = 0;
  boostStrength = 0;
  boostSource: BoostSource = 'none';
  boostPadCooldown = 0;
  heldItem: ItemType | null = null;
  shieldTimer = 0;
  exhaustFlameActive = false;
  exhaust?: ExhaustFlameRig;
  shieldDome?: THREE.Mesh;
  private shieldMaterial?: THREE.MeshStandardMaterial;
  private flamePhase = 0;
  private shieldPhase = 0;
  private recoveryTimer = 0;
  private recoveryProgress = 0;
  private recoveryLateral = 0;
  finishTime: number | null = null;
  private wheelMeshes: THREE.Mesh[] = [];
  private frontWheelGroup = new THREE.Group();

  constructor(name: string, color: number, protected track: Track) {
    this.name = name;
    this.color = color;
    this.buildVisual();
    this.group.castShadow = true;
  }

  setTrack(track: Track): void {
    this.track = track;
  }

  get hasShield(): boolean {
    return this.shieldTimer > 0;
  }

  getForward(): THREE.Vector3 {
    // The kart nose is modelled along local -Z. Three.js Y rotation therefore
    // transforms it to (-sin(yaw), 0, -cos(yaw).
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  getRight(): THREE.Vector3 {
    // local +X is the kart's right side after a Y rotation
    return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  getVelocity(): THREE.Vector3 {
    return this.getForward().multiplyScalar(this.speed).add(this.getRight().multiplyScalar(this.lateralVelocity));
  }

  setVelocity(velocity: THREE.Vector3): void {
    this.speed = velocity.dot(this.getForward());
    this.lateralVelocity = velocity.dot(this.getRight());
  }

  alignToVelocity(velocity: THREE.Vector3, amount: number): void {
    const flatVelocity = velocity.clone().setY(0);
    if (flatVelocity.lengthSq() < 0.01) return;
    const desiredYaw = Math.atan2(-flatVelocity.x, -flatVelocity.z);
    this.yaw += shortestAngle(desiredYaw - this.yaw) * clamp(amount, 0, 1);
  }

  placeAt(progress: number, lateralOffset = 0): void {
    const pose = this.track.getPose(progress, lateralOffset);
    this.position.copy(pose.position).add(new THREE.Vector3(0, 0.23, 0));
    this.yaw = pose.yaw;
    this.pitch = pose.pitch;
    this.progress = progress;
    this.lateralOffset = lateralOffset;
    this.updateVisual(0);
  }

  resetRaceState(): void {
    this.speed = 0;
    this.steering = 0;
    this.lateralVelocity = 0;
    this.lap = 1;
    this.destroyed = false;
    this.recoveryTimer = 0;
    this.finished = false;
    this.finishTime = null;
    this.isOffRoad = false;
    this.isDrifting = false;
    this.collisionCooldown = 0;
    this.boostTimer = 0;
    this.boostStrength = 0;
    this.boostSource = 'none';
    this.boostPadCooldown = 0;
    this.heldItem = null;
    this.shieldTimer = 0;
    this.exhaustFlameActive = false;
    this.group.visible = true;
    this.updateExhaustVisual(0);
    this.updateShieldVisual(0);
  }

  applyBoost(duration: number, strength: number, speedBonus = 0, source: BoostSource = 'drift'): void {
    if (duration <= 0) return;
    const prevTimer = this.boostTimer;
    const prevStrength = this.boostStrength;
    this.boostTimer = Math.max(prevTimer, duration);
    this.boostStrength = Math.max(prevStrength, strength);
    if (prevTimer <= 0 || strength >= prevStrength) {
      this.boostSource = source;
    }
    if (speedBonus !== 0) {
      this.speed += speedBonus;
    }
  }

  updateBoostTimers(delta: number): void {
    if (this.boostTimer > 0) {
      this.boostTimer = Math.max(0, this.boostTimer - delta);
      if (this.boostTimer === 0) {
        this.boostStrength = 0;
        this.boostSource = 'none';
      }
    }
    if (this.boostPadCooldown > 0) {
      this.boostPadCooldown = Math.max(0, this.boostPadCooldown - delta);
    }
    if (this.shieldTimer > 0) {
      this.shieldTimer = Math.max(0, this.shieldTimer - delta);
    }
  }

  integrate(delta: number, minSpeed = -8, maxSpeed = 28): void {
    // Smoothly adhere to 3D track elevation and project slope onto kart heading
    const currentSample = this.track.getSampleAtProgress(this.progress);
    const forward = this.getForward();
    const horizLen = Math.hypot(currentSample.tangent.x, currentSample.tangent.z);
    const alignment = horizLen > 1e-5
      ? (forward.x * currentSample.tangent.x + forward.z * currentSample.tangent.z) / horizLen
      : 1;
    const targetPitch = Math.atan2(currentSample.tangent.y * alignment, Math.max(1e-5, horizLen));
    this.pitch = damp(this.pitch, targetPitch, 14, delta);

    // Slope gravity acceleration: downhill gives acceleration, uphill adds resistance (static friction holds parked karts)
    if (Math.abs(this.speed) > 0.05) {
      const slopeAccel = -16.0 * Math.sin(this.pitch);
      this.speed = clamp(this.speed + slopeAccel * delta, minSpeed, maxSpeed);
    }

    this.position.addScaledVector(forward, this.speed * delta);
    this.position.addScaledVector(this.getRight(), this.lateralVelocity * delta);

    const targetY = currentSample.position.y + 0.23;
    this.position.y = damp(this.position.y, targetY, 20, delta);

    // Positive steering means right. With a local -Z nose, right-turning
    // decreases the Three.js Y rotation. Drifting gives a tighter cornering rate.
    const driftTurnMultiplier = this.isDrifting ? 1.22 : 1;
    this.yaw -= this.steering * driftTurnMultiplier * (0.45 + Math.min(1, Math.abs(this.speed) / 15) * 1.2) * delta;
    const surface = this.track.config.surface;
    const baseGrip = this.isDrifting ? surface.driftGrip : surface.lateralGrip;
    const grip = this.isOffRoad ? baseGrip * surface.offRoadGripFactor : baseGrip;
    this.lateralVelocity = damp(this.lateralVelocity, 0, grip, delta);
    this.updateVisual(delta);
  }

  destroyFor(seconds = 3): void {
    if (this.destroyed || this.finished) return;
    this.destroyed = true;
    this.recoveryTimer = seconds;
    this.recoveryProgress = this.progress;
    this.recoveryLateral = clamp(this.lateralOffset, -this.track.roadHalfWidth * 0.75, this.track.roadHalfWidth * 0.75);
    this.speed = 0;
    this.lateralVelocity = 0;
    this.steering = 0;
    this.boostTimer = 0;
    this.boostStrength = 0;
    this.boostSource = 'none';
    this.shieldTimer = 0;
    this.exhaustFlameActive = false;
    this.group.visible = false;
    this.updateExhaustVisual(0);
    this.updateShieldVisual(0);
  }

  updateRecovery(delta: number): boolean {
    if (!this.destroyed) return false;
    this.recoveryTimer -= delta;
    if (this.recoveryTimer > 0) return false;
    this.destroyed = false;
    this.recoveryTimer = 0;
    this.group.visible = true;
    this.speed = 0;
    this.lateralVelocity = 0;
    this.steering = 0;
    this.placeAt(this.recoveryProgress, this.recoveryLateral);
    this.updateTrackQuery();
    return true;
  }

  updateTrackQuery(): void {
    const query = this.track.getNearest(this.position, this.progress);
    this.progress = query.sample.progress;
    this.lateralOffset = query.lateralOffset;
    this.isOffRoad = !this.track.isOnRoad(query.lateralOffset);
  }

  dispose(): void {
    disposeObject3DResources(this.group);
    this.group.clear();
  }

  updateVisual(delta: number): void {
    this.group.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    const targetLean = -this.steering * Math.min(0.08, Math.abs(this.speed) * 0.006);
    this.group.rotation.z = damp(this.group.rotation.z, targetLean, 8, Math.max(0.001, delta));
    for (const wheel of this.wheelMeshes) wheel.rotation.x -= this.speed * Math.max(0.001, delta) * 1.5;
    this.frontWheelGroup.rotation.y = -this.steering * 0.32;
    this.updateExhaustVisual(delta);
    this.updateShieldVisual(delta);
  }

  private updateShieldVisual(delta: number): void {
    if (!this.shieldDome || !this.shieldMaterial) return;
    const active = this.hasShield && !this.destroyed;
    this.shieldDome.visible = active;
    if (!active) return;

    this.shieldPhase += delta;
    this.shieldDome.rotation.y += delta * 1.4;
    this.shieldDome.rotation.x = Math.sin(this.shieldPhase * 1.6) * 0.14;

    if (this.shieldTimer <= 1.2) {
      const blink = 0.5 + 0.5 * Math.sin(this.shieldPhase * 18);
      this.shieldMaterial.opacity = 0.12 + blink * 0.24;
      this.shieldMaterial.emissiveIntensity = 0.45 + blink * 0.55;
    } else {
      this.shieldMaterial.opacity = 0.28 + Math.sin(this.shieldPhase * 4) * 0.04;
      this.shieldMaterial.emissiveIntensity = 0.7;
    }
  }

  private updateExhaustVisual(delta: number): void {
    this.flamePhase += delta * 46;
    const active = Boolean(this.exhaust) && this.boostTimer > 0 && !this.destroyed;
    this.exhaustFlameActive = active;
    if (!this.exhaust) return;

    for (const mesh of this.exhaust.outerMeshes) mesh.visible = active;
    for (const mesh of this.exhaust.innerMeshes) mesh.visible = active;
    if (!active) return;

    if (this.boostSource === 'pad') {
      this.exhaust.outerMaterial.color.setHex(0x20e0ff);
      this.exhaust.innerMaterial.color.setHex(0xd8ffff);
    } else if (this.boostSource === 'nitro') {
      this.exhaust.outerMaterial.color.setHex(0x1c7cff);
      this.exhaust.innerMaterial.color.setHex(0xaee8ff);
    } else {
      this.exhaust.outerMaterial.color.setHex(0xff7b1c);
      this.exhaust.innerMaterial.color.setHex(0xfff1a8);
    }

    const boostScale = this.boostSource === 'nitro' || this.boostSource === 'start' ? 1.3 : 1.0;
    const lengthScale = (0.78 + Math.sin(this.flamePhase) * 0.28) * boostScale;
    const widthScale = 0.92 + Math.cos(this.flamePhase * 1.3) * 0.1;
    const innerLengthScale = lengthScale * (0.9 + Math.sin(this.flamePhase * 1.7) * 0.12);

    for (const mesh of this.exhaust.outerMeshes) {
      mesh.scale.set(widthScale, lengthScale, widthScale);
    }
    for (const mesh of this.exhaust.innerMeshes) {
      mesh.scale.set(widthScale * 0.95, innerLengthScale, widthScale * 0.95);
    }
  }

  getDebugState(): KartDebugState {
    return {
      name: this.name,
      speed: this.speed,
      position: { x: this.position.x, y: this.position.y, z: this.position.z },
      yaw: this.yaw,
      pitch: this.pitch,
      steering: this.steering,
      progress: this.progress,
      lateralOffset: this.lateralOffset,
      lap: this.lap,
      isOffRoad: this.isOffRoad,
      isDrifting: this.isDrifting,
      lateralVelocity: this.lateralVelocity,
      destroyed: this.destroyed,
      finished: this.finished,
      boostTimer: this.boostTimer,
      boostStrength: this.boostStrength,
      boostSource: this.boostSource,
      exhaustFlameActive: this.exhaustFlameActive,
      heldItem: this.heldItem,
      shieldTimer: this.shieldTimer,
      hasShield: this.hasShield,
    };
  }

  private buildVisual(): void {
    const parts = buildKartVisual(this.group, {
      body: new THREE.MeshStandardMaterial({ color: this.color, roughness: 0.68, flatShading: true }),
      dark: new THREE.MeshStandardMaterial({ color: 0x243b42, roughness: 0.75, flatShading: true }),
      accent: new THREE.MeshStandardMaterial({ color: COLORS.yellow, roughness: 0.65, flatShading: true }),
      wheel: new THREE.MeshStandardMaterial({ color: 0x26383d, roughness: 1, flatShading: true }),
      light: new THREE.MeshStandardMaterial({ color: 0xfff1ac, emissive: 0x8b671e, emissiveIntensity: 0.4 }),
      shadow: new THREE.MeshBasicMaterial({ color: 0x244b3b, transparent: true, opacity: 0.22, depthWrite: false }),
      shadowRadius: 1.18,
      shadowSegments: 12,
      shadowY: -0.21,
      castShadow: true,
    });
    this.wheelMeshes = parts.wheelMeshes;
    this.frontWheelGroup = parts.frontWheelGroup;
    this.exhaust = parts.exhaust;
    this.shieldDome = parts.shieldDome;
    this.shieldMaterial = parts.shieldMaterial;
  }
}
