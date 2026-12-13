import * as THREE from 'three';
import { GRASS_FENCE_LIMIT, ROAD_HALF_WIDTH, TRACK_CONFIGS, TRACK_SAMPLE_COUNT, TrackConfig, UP, wrapProgress } from '../constants';
import { disposeObject3DResources } from './meshBatcher';
import {
  BoostPadData,
  TurnChevronData,
  buildBoostPadsVisual,
  buildTurnChevronsVisual,
  computeBoostPads,
  computeTurnChevrons,
} from './TrackFeatures';

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  lateral: THREE.Vector3;
  progress: number;
  distance: number;
}

export interface TrackQuery {
  sample: TrackSample;
  lateralOffset: number;
  distanceToCenter: number;
}

export class Track {
  readonly group = new THREE.Group();
  readonly roadHalfWidth = ROAD_HALF_WIDTH;
  readonly fenceLimit = GRASS_FENCE_LIMIT;
  readonly samples: TrackSample[] = [];
  readonly length: number;
  readonly config: TrackConfig;
  readonly boostPads: BoostPadData[];
  readonly turnChevrons: TurnChevronData[];
  private readonly boostPadVisual: { update(delta: number): void };
  private readonly curve: THREE.CatmullRomCurve3;
  private readonly gridCellSize = 12;
  private readonly spatialGrid = new Map<number, number[]>();

  constructor(config: TrackConfig = TRACK_CONFIGS.meadow) {
    this.config = config;
    this.curve = new THREE.CatmullRomCurve3(config.controls, true, 'centripetal', 0.55);
    this.sampleCurve();
    this.buildSpatialGrid();
    this.length = this.samples[this.samples.length - 1]?.distance ?? 0;
    this.buildRoad();
    this.boostPads = computeBoostPads(this.samples, this.length);
    this.boostPadVisual = buildBoostPadsVisual(this.boostPads, this.group);
    this.turnChevrons = computeTurnChevrons(this.samples, this.fenceLimit);
    buildTurnChevronsVisual(this.turnChevrons, this.group);
  }

  update(delta: number): void {
    this.boostPadVisual.update(delta);
  }

  findBoostPadHit(progress: number, lateralOffset: number): BoostPadData | null {
    if (this.length <= 0) return null;
    const wrapped = wrapProgress(progress);
    for (let i = 0; i < this.boostPads.length; i += 1) {
      const pad = this.boostPads[i];
      const rawDiff = Math.abs(wrapped - pad.progress);
      const progressDist = Math.min(rawDiff, 1 - rawDiff);
      const maxProgressDist = (pad.length * 0.5 + 0.9) / this.length;
      if (progressDist <= maxProgressDist && Math.abs(lateralOffset - pad.lateralOffset) <= pad.width * 0.5 + 0.65) {
        return pad;
      }
    }
    return null;
  }

  getSampleAtProgress(progress: number): TrackSample {
    const wrapped = wrapProgress(progress);
    const scaled = wrapped * this.samples.length;
    const first = Math.floor(scaled) % this.samples.length;
    const next = (first + 1) % this.samples.length;
    const blend = scaled - Math.floor(scaled);
    const a = this.samples[first];
    const b = this.samples[next];
    const position = a.position.clone().lerp(b.position, blend);
    const tangent = a.tangent.clone().lerp(b.tangent, blend).normalize();
    const lateral = tangent.clone().cross(UP).normalize();
    const distance = a.distance + (next === 0 ? this.length - a.distance : b.distance - a.distance) * blend;
    return { position, tangent, lateral, progress: wrapped, distance };
  }

  getPose(progress: number, lateralOffset = 0): { position: THREE.Vector3; tangent: THREE.Vector3; yaw: number; pitch: number } {
    const sample = this.getSampleAtProgress(progress);
    const position = sample.position.clone().addScaledVector(sample.lateral, lateralOffset);
    // Kart visuals point along local -Z, so this yaw makes their nose follow the tangent.
    const yaw = Math.atan2(-sample.tangent.x, -sample.tangent.z);
    const pitch = Math.atan2(sample.tangent.y, Math.hypot(sample.tangent.x, sample.tangent.z));
    return { position, tangent: sample.tangent, yaw, pitch };
  }

  getNearest(position: THREE.Vector3, hintProgress?: number): TrackQuery {
    const count = this.samples.length;
    let nearest = this.samples[0];
    let nearestDistance = Number.POSITIVE_INFINITY;

    // Fast path: check a local window around the kart's previous progress first
    if (hintProgress !== undefined && count > 0) {
      const centerIndex = Math.floor(wrapProgress(hintProgress) * count) % count;
      const windowRadius = 14;
      for (let offset = -windowRadius; offset <= windowRadius; offset += 1) {
        const idx = (centerIndex + offset + count) % count;
        const sample = this.samples[idx];
        const dx = position.x - sample.position.x;
        const dy = position.y - sample.position.y;
        const dz = position.z - sample.position.z;
        const distance = dx * dx + dy * dy + dz * dz;
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = sample;
        }
      }
      // If close to the local window, skip global scan
      if (nearestDistance <= 14 * 14) {
        const dx = position.x - nearest.position.x;
        const dz = position.z - nearest.position.z;
        const lateralOffset = dx * nearest.lateral.x + dz * nearest.lateral.z;
        return {
          sample: nearest,
          lateralOffset,
          distanceToCenter: Math.sqrt(nearestDistance),
        };
      }
    }

    for (const sample of this.samples) {
      const dx = position.x - sample.position.x;
      const dy = position.y - sample.position.y;
      const dz = position.z - sample.position.z;
      const distance = dx * dx + dy * dy + dz * dz;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = sample;
      }
    }
    const dx = position.x - nearest.position.x;
    const dz = position.z - nearest.position.z;
    const lateralOffset = dx * nearest.lateral.x + dz * nearest.lateral.z;
    return {
      sample: nearest,
      lateralOffset,
      distanceToCenter: Math.sqrt(nearestDistance),
    };
  }

  getNearest2D(x: number, z: number): TrackQuery {
    const near = this.getNearest2DWithin(x, z, 28);
    if (near) return near;

    let nearest = this.samples[0];
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const sample of this.samples) {
      const dx = x - sample.position.x;
      const dz = z - sample.position.z;
      const distance = dx * dx + dz * dz;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = sample;
      }
    }
    const dx = x - nearest.position.x;
    const dz = z - nearest.position.z;
    const lateralOffset = dx * nearest.lateral.x + dz * nearest.lateral.z;
    return {
      sample: nearest,
      lateralOffset,
      distanceToCenter: Math.sqrt(nearestDistance),
    };
  }

  /**
   * Fast spatial-hash 2D nearest query bounded by `maxRadius`.
   * Returns null immediately if no track sample lies within `maxRadius` in XZ.
   */
  getNearest2DWithin(x: number, z: number, maxRadius: number): TrackQuery | null {
    const cellSize = this.gridCellSize;
    const cx = Math.floor(x / cellSize);
    const cz = Math.floor(z / cellSize);
    const cellRadius = Math.ceil(maxRadius / cellSize);
    const maxDistSq = maxRadius * maxRadius;

    let nearest: TrackSample | null = null;
    let nearestDistance = maxDistSq;

    for (let gx = cx - cellRadius; gx <= cx + cellRadius; gx += 1) {
      for (let gz = cz - cellRadius; gz <= cz + cellRadius; gz += 1) {
        const bucket = this.spatialGrid.get(this.hashCell(gx, gz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const sample = this.samples[bucket[i]];
          const dx = x - sample.position.x;
          const dz = z - sample.position.z;
          const distance = dx * dx + dz * dz;
          if (distance < nearestDistance) {
            nearestDistance = distance;
            nearest = sample;
          }
        }
      }
    }

    if (!nearest) return null;
    const dx = x - nearest.position.x;
    const dz = z - nearest.position.z;
    const lateralOffset = dx * nearest.lateral.x + dz * nearest.lateral.z;
    return {
      sample: nearest,
      lateralOffset,
      distanceToCenter: Math.sqrt(nearestDistance),
    };
  }

  private hashCell(cx: number, cz: number): number {
    return ((cx + 32768) << 16) | ((cz + 32768) & 0xffff);
  }

  private buildSpatialGrid(): void {
    this.spatialGrid.clear();
    const cellSize = this.gridCellSize;
    for (let i = 0; i < this.samples.length; i += 1) {
      const pos = this.samples[i].position;
      const key = this.hashCell(Math.floor(pos.x / cellSize), Math.floor(pos.z / cellSize));
      let bucket = this.spatialGrid.get(key);
      if (!bucket) {
        bucket = [];
        this.spatialGrid.set(key, bucket);
      }
      bucket.push(i);
    }
  }

  isOnRoad(lateralOffset: number): boolean {
    return Math.abs(lateralOffset) <= this.roadHalfWidth;
  }

  isBeyondFence(lateralOffset: number): boolean {
    return Math.abs(lateralOffset) > this.fenceLimit;
  }

  private sampleCurve(): void {
    let distance = 0;
    let previous = this.curve.getPointAt(0);
    for (let i = 0; i < TRACK_SAMPLE_COUNT; i += 1) {
      const progress = i / TRACK_SAMPLE_COUNT;
      const position = this.curve.getPointAt(progress);
      const tangent = this.curve.getTangentAt(progress).normalize();
      if (i > 0) distance += previous.distanceTo(position);
      previous = position;
      this.samples.push({
        position,
        tangent,
        lateral: tangent.clone().cross(UP).normalize(),
        progress,
        distance,
      });
    }
  }

  private intersect2D(p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, p4: THREE.Vector3): THREE.Vector3 | null {
    const denom = (p4.z - p3.z) * (p2.x - p1.x) - (p4.x - p3.x) * (p2.z - p1.z);
    if (Math.abs(denom) < 1e-5) return null;
    const ua = ((p4.x - p3.x) * (p1.z - p3.z) - (p4.z - p3.z) * (p1.x - p3.x)) / denom;
    const ub = ((p2.x - p1.x) * (p1.z - p3.z) - (p2.z - p1.z) * (p1.x - p3.x)) / denom;
    if (ua >= -0.02 && ua <= 1.02 && ub >= -0.02 && ub <= 1.02) {
      return new THREE.Vector3(
        p1.x + ua * (p2.x - p1.x),
        p1.y + ua * (p2.y - p1.y),
        p1.z + ua * (p2.z - p1.z),
      );
    }
    return null;
  }

  private untangleFencePolyline(rawPoints: THREE.Vector3[], maxStep = 14): THREE.Vector3[] {
    const points = rawPoints.map((p) => p.clone());
    let changed = true;
    let iter = 0;
    while (changed && iter < 8) {
      changed = false;
      iter += 1;
      const n = points.length;
      for (let i = 0; i < n; i += 1) {
        const p1 = points[i];
        const p2 = points[(i + 1) % n];
        for (let s = 2; s <= maxStep; s += 1) {
          const j = (i + s) % n;
          const p3 = points[j];
          const p4 = points[(j + 1) % n];
          const hit = this.intersect2D(p1, p2, p3, p4);
          if (hit) {
            if (j > i) {
              points.splice(i + 1, j - i, hit);
            } else {
              points.splice(i + 1);
              points.splice(0, j + 1, hit);
            }
            changed = true;
            break;
          }
        }
        if (changed) break;
      }
    }
    return points;
  }

  private buildRoad(): void {
    const roadPositions: number[] = [];
    const roadNormals: number[] = [];
    const roadIndices: number[] = [];
    const edgePositions: number[] = [];
    const edgeNormals: number[] = [];
    const edgeIndices: number[] = [];
    const skirtPositions: number[] = [];
    const skirtNormals: number[] = [];
    const skirtIndices: number[] = [];
    const half = this.roadHalfWidth;
    const edgeWidth = 0.28;
    const skirtWidth = 0.75;
    const skirtDrop = 0.26;

    for (let i = 0; i < this.samples.length; i += 1) {
      const sample = this.samples[i];
      const left = sample.position.clone().addScaledVector(sample.lateral, -half);
      const right = sample.position.clone().addScaledVector(sample.lateral, half);
      const leftEdge = sample.position.clone().addScaledVector(sample.lateral, -(half + edgeWidth));
      const rightEdge = sample.position.clone().addScaledVector(sample.lateral, half + edgeWidth);
      const leftSkirt = sample.position.clone().addScaledVector(sample.lateral, -(half + edgeWidth + skirtWidth));
      const rightSkirt = sample.position.clone().addScaledVector(sample.lateral, half + edgeWidth + skirtWidth);
      const normal = sample.lateral.clone().cross(sample.tangent).normalize();

      // 1. Road surface (elevated 8cm above datum)
      roadPositions.push(
        left.x, left.y + 0.08, left.z,
        right.x, right.y + 0.08, right.z,
      );
      roadNormals.push(
        normal.x, normal.y, normal.z,
        normal.x, normal.y, normal.z,
      );
      const base = i * 2;
      const nextBase = ((i + 1) % this.samples.length) * 2;
      roadIndices.push(base, base + 1, nextBase, base + 1, nextBase + 1, nextBase);

      // 2. Curb edges
      edgePositions.push(
        leftEdge.x, leftEdge.y + 0.095, leftEdge.z,
        left.x, left.y + 0.10, left.z,
        right.x, right.y + 0.10, right.z,
        rightEdge.x, rightEdge.y + 0.095, rightEdge.z,
      );
      edgeNormals.push(
        normal.x, normal.y, normal.z,
        normal.x, normal.y, normal.z,
        normal.x, normal.y, normal.z,
        normal.x, normal.y, normal.z,
      );
      const edgeBase = i * 4;
      const edgeNext = ((i + 1) % this.samples.length) * 4;
      edgeIndices.push(edgeBase, edgeBase + 1, edgeNext, edgeBase + 1, edgeNext + 1, edgeNext);
      edgeIndices.push(edgeBase + 2, edgeBase + 3, edgeNext + 2, edgeBase + 3, edgeNext + 3, edgeNext + 2);

      // 3. Embankment Skirt (drops down into terrain)
      skirtPositions.push(
        leftSkirt.x, leftSkirt.y - skirtDrop, leftSkirt.z,
        leftEdge.x, leftEdge.y + 0.095, leftEdge.z,
        rightEdge.x, rightEdge.y + 0.095, rightEdge.z,
        rightSkirt.x, rightSkirt.y - skirtDrop, rightSkirt.z,
      );
      skirtNormals.push(
        normal.x, normal.y, normal.z,
        normal.x, normal.y, normal.z,
        normal.x, normal.y, normal.z,
        normal.x, normal.y, normal.z,
      );
      const skirtBase = i * 4;
      const skirtNext = ((i + 1) % this.samples.length) * 4;
      skirtIndices.push(skirtBase, skirtBase + 1, skirtNext, skirtBase + 1, skirtNext + 1, skirtNext);
      skirtIndices.push(skirtBase + 2, skirtBase + 3, skirtNext + 2, skirtBase + 3, skirtNext + 3, skirtNext + 2);
    }

    const roadGeometry = new THREE.BufferGeometry();
    roadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
    roadGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
    roadGeometry.setIndex(roadIndices);
    const road = new THREE.Mesh(
      roadGeometry,
      new THREE.MeshStandardMaterial({
        color: this.config.theme.road,
        roughness: 0.88,
        metalness: 0,
        side: THREE.DoubleSide,
      }),
    );
    road.receiveShadow = true;
    this.group.add(road);

    const edgeGeometry = new THREE.BufferGeometry();
    edgeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(edgePositions, 3));
    edgeGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(edgeNormals, 3));
    edgeGeometry.setIndex(edgeIndices);
    const edge = new THREE.Mesh(
      edgeGeometry,
      new THREE.MeshStandardMaterial({
        color: this.config.theme.roadEdge,
        roughness: 0.82,
        side: THREE.DoubleSide,
      }),
    );
    edge.receiveShadow = true;
    this.group.add(edge);

    const skirtGeometry = new THREE.BufferGeometry();
    skirtGeometry.setAttribute('position', new THREE.Float32BufferAttribute(skirtPositions, 3));
    skirtGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(skirtNormals, 3));
    skirtGeometry.setIndex(skirtIndices);
    const skirt = new THREE.Mesh(
      skirtGeometry,
      new THREE.MeshStandardMaterial({
        color: this.config.theme.roadEdge,
        roughness: 0.9,
        side: THREE.DoubleSide,
      }),
    );
    skirt.receiveShadow = true;
    this.group.add(skirt);

    this.buildCenterMarkers();
    this.buildGuardRails();
  }

  private buildCenterMarkers(): void {
    const markerMaterial = new THREE.MeshStandardMaterial({ color: this.config.theme.marker, roughness: 0.8 });
    const markerIndices: number[] = [];
    for (let i = 8; i < this.samples.length; i += 18) markerIndices.push(i);

    const markerInstanced = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.16, 0.02, 1.5),
      markerMaterial,
      markerIndices.length,
    );
    const transform = new THREE.Object3D();
    for (let idx = 0; idx < markerIndices.length; idx += 1) {
      const sample = this.samples[markerIndices[idx]];
      transform.position.set(sample.position.x, sample.position.y + 0.11, sample.position.z);
      transform.rotation.set(0, Math.atan2(sample.tangent.x, sample.tangent.z), 0);
      transform.scale.setScalar(1);
      transform.updateMatrix();
      markerInstanced.setMatrixAt(idx, transform.matrix);
    }
    markerInstanced.instanceMatrix.needsUpdate = true;
    this.group.add(markerInstanced);

    const startSample = this.samples[0];
    const startYaw = Math.atan2(startSample.tangent.x, startSample.tangent.z);
    const tileGeometry = new THREE.BoxGeometry(1.15, 0.035, 1.4);
    const lightTileMat = new THREE.MeshStandardMaterial({ color: 0xfaf7e9, roughness: 0.75 });
    const darkTileMat = new THREE.MeshStandardMaterial({ color: this.config.theme.fencePost, roughness: 0.75 });
    const lightTiles = new THREE.InstancedMesh(tileGeometry, lightTileMat, 4);
    const darkTiles = new THREE.InstancedMesh(tileGeometry, darkTileMat, 4);
    let lightIdx = 0;
    let darkIdx = 0;
    for (let i = -4; i < 4; i += 1) {
      transform.position.set(
        startSample.position.x + startSample.lateral.x * i * 1.13,
        startSample.position.y + 0.12,
        startSample.position.z + startSample.lateral.z * i * 1.13,
      );
      transform.rotation.set(0, startYaw, 0);
      transform.scale.setScalar(1);
      transform.updateMatrix();
      if (i % 2 === 0) {
        lightTiles.setMatrixAt(lightIdx++, transform.matrix);
      } else {
        darkTiles.setMatrixAt(darkIdx++, transform.matrix);
      }
    }
    lightTiles.instanceMatrix.needsUpdate = true;
    darkTiles.instanceMatrix.needsUpdate = true;
    this.group.add(lightTiles, darkTiles);
  }

  private buildGuardRails(): void {
    const railMaterial = new THREE.MeshStandardMaterial({ color: this.config.theme.fence, roughness: 0.66 });
    const postMaterial = new THREE.MeshStandardMaterial({ color: this.config.theme.fencePost, roughness: 0.72 });
    const capMaterial = new THREE.MeshStandardMaterial({ color: this.config.theme.fenceCap, roughness: 0.72 });
    const railStep = 3;

    // 1. Generate raw offset polyline for left (-1) and right (+1)
    const rawLeft: THREE.Vector3[] = [];
    const rawRight: THREE.Vector3[] = [];
    for (let i = 0; i < this.samples.length; i += railStep) {
      const sample = this.samples[i];
      rawLeft.push(sample.position.clone().addScaledVector(sample.lateral, -this.fenceLimit));
      rawRight.push(sample.position.clone().addScaledVector(sample.lateral, this.fenceLimit));
    }

    // 2. Untangle loops at sharp corners into clean Miter Apex vertices (锐角转折点)
    const leftPoints = this.untangleFencePolyline(rawLeft);
    const rightPoints = this.untangleFencePolyline(rawRight);
    const instanceCount = leftPoints.length + rightPoints.length;

    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 1.08, 0.24), postMaterial, instanceCount);
    const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.1, 0.3), capMaterial, instanceCount);
    const upperRails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.18, 1), railMaterial, instanceCount);
    const lowerRails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.1, 1), railMaterial, instanceCount);
    for (const mesh of [posts, caps, upperRails, lowerRails]) {
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      this.group.add(mesh);
    }

    const transform = new THREE.Object3D();
    let instance = 0;

    for (const polyline of [leftPoints, rightPoints]) {
      const count = polyline.length;
      for (let i = 0; i < count; i += 1) {
        const postPosition = polyline[i];
        const nextPostPosition = polyline[(i + 1) % count];
        const segment = nextPostPosition.clone().sub(postPosition);
        const midpoint = postPosition.clone().lerp(nextPostPosition, 0.5);
        const railYaw = Math.atan2(segment.x, segment.z);
        const railPitch = Math.atan2(-segment.y, Math.hypot(segment.x, segment.z));

        transform.position.copy(postPosition).add(new THREE.Vector3(0, 0.54, 0));
        transform.rotation.set(0, 0, 0);
        transform.scale.setScalar(1);
        transform.updateMatrix();
        posts.setMatrixAt(instance, transform.matrix);

        transform.position.copy(postPosition).add(new THREE.Vector3(0, 1.12, 0));
        transform.updateMatrix();
        caps.setMatrixAt(instance, transform.matrix);

        transform.position.copy(midpoint).add(new THREE.Vector3(0, 0.82, 0));
        transform.rotation.set(railPitch, railYaw, 0, 'YXZ');
        transform.scale.set(1, 1, segment.length() + 0.12);
        transform.updateMatrix();
        upperRails.setMatrixAt(instance, transform.matrix);

        transform.position.copy(midpoint).add(new THREE.Vector3(0, 0.48, 0));
        transform.scale.set(1, 1, segment.length() + 0.12);
        transform.updateMatrix();
        lowerRails.setMatrixAt(instance, transform.matrix);
        instance += 1;
      }
    }
    posts.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    upperRails.instanceMatrix.needsUpdate = true;
    lowerRails.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    disposeObject3DResources(this.group);
    this.group.clear();
  }
}
