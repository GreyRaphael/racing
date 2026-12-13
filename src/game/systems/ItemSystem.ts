import * as THREE from 'three';
import { ITEM_CONFIG, ItemType, clamp } from '../constants';
import { AiKart } from '../kart/AiKart';
import { Kart } from '../kart/Kart';
import { Track } from '../track/Track';

export interface ItemOrbState {
  id: number;
  itemType: ItemType;
  progress: number;
  lateralOffset: number;
  position: THREE.Vector3;
  active: boolean;
  respawnTimer: number;
}

export interface ItemUseEvent {
  kart: Kart;
  item: ItemType;
}

interface OrbVisual {
  group: THREE.Group;
  core: THREE.Mesh;
  ring: THREE.Mesh;
  baseY: number;
}

const BASE_ORB_ANCHORS = [0.12, 0.27, 0.43, 0.58, 0.74, 0.89] as const;
const ORB_LATERAL_OFFSETS = [0, -1.6, 1.6, 0, -1.6, 1.6] as const;
const PAD_CLEARANCE_PROGRESS = 0.03;
const ORB_MIN_PROGRESS = 0.09;
const ORB_MAX_PROGRESS = 0.93;
const ORB_HOVER_HEIGHT = 1.05;
const ORB_BOB_AMPLITUDE = 0.18;
const AI_SHIELD_HOLD_THRESHOLD = 1.8;
const AI_SHIELD_PROXIMITY_SQ = 8 * 8;

function circularProgressDiff(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 1 - diff);
}

function resolveClearProgress(baseAnchor: number, track: Track): number {
  const isClear = (candidate: number): boolean => {
    for (let i = 0; i < track.boostPads.length; i += 1) {
      if (circularProgressDiff(candidate, track.boostPads[i].progress) < PAD_CLEARANCE_PROGRESS) {
        return false;
      }
    }
    return true;
  };

  const offsets = [0, 0.035, -0.035, 0.055, -0.055] as const;
  for (let i = 0; i < offsets.length; i += 1) {
    const candidate = clamp(baseAnchor + offsets[i], ORB_MIN_PROGRESS, ORB_MAX_PROGRESS);
    if (isClear(candidate)) {
      return candidate;
    }
  }
  return clamp(baseAnchor + 0.035, ORB_MIN_PROGRESS, ORB_MAX_PROGRESS);
}

export class ItemSystem {
  readonly group = new THREE.Group();
  readonly orbs: ItemOrbState[] = [];
  private readonly visuals: OrbVisual[] = [];
  private readonly aiHoldTimers = new Map<AiKart, number>();
  private readonly coreGeometry = new THREE.IcosahedronGeometry(0.52, 0);
  private readonly ringGeometry = new THREE.TorusGeometry(0.76, 0.055, 6, 12);
  private readonly nitroMaterial = new THREE.MeshStandardMaterial({
    color: ITEM_CONFIG.nitro.color,
    emissive: ITEM_CONFIG.nitro.color,
    emissiveIntensity: 0.95,
    roughness: 0.25,
    metalness: 0.2,
    flatShading: true,
  });
  private readonly shieldMaterial = new THREE.MeshStandardMaterial({
    color: ITEM_CONFIG.shield.color,
    emissive: ITEM_CONFIG.shield.color,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.2,
    flatShading: true,
  });
  private elapsed = 0;

  constructor(track: Track) {
    this.setTrack(track);
  }

  setTrack(track: Track): void {
    this.group.clear();
    this.orbs.length = 0;
    this.visuals.length = 0;
    this.aiHoldTimers.clear();
    this.elapsed = 0;

    for (let i = 0; i < ITEM_CONFIG.orbCount; i += 1) {
      const baseAnchor = BASE_ORB_ANCHORS[i % BASE_ORB_ANCHORS.length];
      const progress = resolveClearProgress(baseAnchor, track);
      const lateralOffset = ORB_LATERAL_OFFSETS[i % ORB_LATERAL_OFFSETS.length];
      const itemType: ItemType = i % 2 === 0 ? 'nitro' : 'shield';
      const sample = track.getSampleAtProgress(progress);
      const position = sample.position.clone().addScaledVector(sample.lateral, lateralOffset);
      const baseY = position.y + ORB_HOVER_HEIGHT;
      position.y = baseY;

      this.orbs.push({
        id: i,
        itemType,
        progress,
        lateralOffset,
        position,
        active: true,
        respawnTimer: 0,
      });

      const material = itemType === 'nitro' ? this.nitroMaterial : this.shieldMaterial;
      const orbGroup = new THREE.Group();
      orbGroup.position.copy(position);

      const core = new THREE.Mesh(this.coreGeometry, material);
      const ring = new THREE.Mesh(this.ringGeometry, material);
      ring.rotation.x = Math.PI * 0.35;
      orbGroup.add(core, ring);
      this.group.add(orbGroup);

      this.visuals.push({ group: orbGroup, core, ring, baseY });
    }
  }

  reset(): void {
    this.aiHoldTimers.clear();
    for (let i = 0; i < this.orbs.length; i += 1) {
      const orb = this.orbs[i];
      const visual = this.visuals[i];
      orb.active = true;
      orb.respawnTimer = 0;
      orb.position.y = visual.baseY;
      visual.group.position.y = visual.baseY;
      visual.group.visible = true;
    }
  }

  update(
    delta: number,
    karts: Kart[],
    canDrive: boolean,
  ): { pickups: Array<{ kart: Kart; item: ItemType }> } {
    this.elapsed += delta;
    const pickups: Array<{ kart: Kart; item: ItemType }> = [];
    const pickupRadiusSq = ITEM_CONFIG.pickupRadius * ITEM_CONFIG.pickupRadius;

    for (let i = 0; i < this.orbs.length; i += 1) {
      const orb = this.orbs[i];
      const visual = this.visuals[i];

      if (!orb.active) {
        orb.respawnTimer = Math.max(0, orb.respawnTimer - delta);
        if (orb.respawnTimer === 0) {
          orb.active = true;
          visual.group.visible = true;
        }
      }

      if (!orb.active) continue;

      const bobY = visual.baseY + Math.sin(this.elapsed * 3.2 + orb.id) * ORB_BOB_AMPLITUDE;
      orb.position.y = bobY;
      visual.group.position.y = bobY;
      visual.core.rotation.y += delta * 2.1;
      visual.ring.rotation.y -= delta * 2.8;
      visual.ring.rotation.z += delta * 1.4;

      if (!canDrive) continue;

      for (let k = 0; k < karts.length; k += 1) {
        const kart = karts[k];
        if (kart.destroyed || kart.finished || kart.heldItem !== null) continue;
        const dx = kart.position.x - orb.position.x;
        const dz = kart.position.z - orb.position.z;
        if (dx * dx + dz * dz <= pickupRadiusSq) {
          kart.heldItem = orb.itemType;
          orb.active = false;
          orb.respawnTimer = ITEM_CONFIG.respawnSeconds;
          visual.group.visible = false;
          pickups.push({ kart, item: orb.itemType });
          break;
        }
      }
    }

    return { pickups };
  }

  activateForKart(kart: Kart): ItemType | null {
    if (!kart.heldItem || kart.destroyed) return null;
    const item = kart.heldItem;
    kart.heldItem = null;
    if (item === 'nitro') {
      kart.applyBoost(
        ITEM_CONFIG.nitro.duration,
        ITEM_CONFIG.nitro.boostStrength,
        ITEM_CONFIG.nitro.speedBonus,
        'nitro',
      );
    } else {
      kart.shieldTimer = ITEM_CONFIG.shield.duration;
    }
    return item;
  }

  updateAiUsage(
    delta: number,
    aiKarts: AiKart[],
    allKarts: Kart[],
    canDrive: boolean,
  ): ItemUseEvent[] {
    const events: ItemUseEvent[] = [];
    if (!canDrive) return events;

    for (let i = 0; i < aiKarts.length; i += 1) {
      const ai = aiKarts[i];
      if (ai.destroyed || ai.finished || !ai.heldItem) {
        this.aiHoldTimers.set(ai, 0);
        continue;
      }

      const holdTime = (this.aiHoldTimers.get(ai) ?? 0) + delta;
      this.aiHoldTimers.set(ai, holdTime);

      let shouldUse = false;
      if (ai.heldItem === 'nitro') {
        if (Math.abs(ai.steering) < 0.35 && ai.speed > 10) {
          shouldUse = true;
        }
      } else if (ai.heldItem === 'shield') {
        if (holdTime > AI_SHIELD_HOLD_THRESHOLD) {
          shouldUse = true;
        } else {
          for (let j = 0; j < allKarts.length; j += 1) {
            const other = allKarts[j];
            if (other === ai || other.destroyed || other.finished) continue;
            const dx = other.position.x - ai.position.x;
            const dz = other.position.z - ai.position.z;
            if (dx * dx + dz * dz <= AI_SHIELD_PROXIMITY_SQ) {
              shouldUse = true;
              break;
            }
          }
        }
      }

      if (shouldUse) {
        const used = this.activateForKart(ai);
        if (used) {
          this.aiHoldTimers.set(ai, 0);
          events.push({ kart: ai, item: used });
        }
      }
    }

    return events;
  }

  getDebugState(): {
    orbs: Array<{
      id: number;
      itemType: ItemType;
      progress: number;
      lateralOffset: number;
      active: boolean;
      respawnTimer: number;
    }>;
  } {
    return {
      orbs: this.orbs.map(({ id, itemType, progress, lateralOffset, active, respawnTimer }) => ({
        id,
        itemType,
        progress,
        lateralOffset,
        active,
        respawnTimer,
      })),
    };
  }

  dispose(): void {
    this.group.clear();
    this.orbs.length = 0;
    this.visuals.length = 0;
    this.aiHoldTimers.clear();
    this.coreGeometry.dispose();
    this.ringGeometry.dispose();
    this.nitroMaterial.dispose();
    this.shieldMaterial.dispose();
  }
}
