import * as THREE from 'three';
import { TrackConfig, TrackId } from '../constants';
import { Track } from './Track';
import { batchStaticMeshes, disposeObject3DResources } from './meshBatcher';
import { buildStartArch } from './themes/startArch';
import {
  buildAtollScenery,
  buildAutumnScenery,
  buildDesertScenery,
  buildMeadowScenery,
  buildSnowScenery,
} from './themes/naturalThemes';
import {
  buildCitadelScenery,
  buildCrystalScenery,
  buildLavaScenery,
  buildSakuraScenery,
} from './themes/fantasyThemes';
import { ThemeContext, ThemeSceneryBuilder } from './themes/types';

export interface SceneryClearanceReport {
  propCount: number;
  minDistanceToCenter: number;
  minLateralOffset: number;
}

const THEME_BUILDERS: Record<TrackId, ThemeSceneryBuilder> = {
  meadow: buildMeadowScenery,
  desert: buildDesertScenery,
  snow: buildSnowScenery,
  atoll: buildAtollScenery,
  autumn: buildAutumnScenery,
  lava: buildLavaScenery,
  sakura: buildSakuraScenery,
  citadel: buildCitadelScenery,
  crystal: buildCrystalScenery,
};

export class Environment {
  readonly group = new THREE.Group();
  private readonly config: TrackConfig;
  private readonly animatedUpdaters: Array<(delta: number) => void> = [];
  private sceneryClearance: SceneryClearanceReport = {
    propCount: 0,
    minDistanceToCenter: Number.POSITIVE_INFINITY,
    minLateralOffset: Number.POSITIVE_INFINITY,
  };

  constructor(private readonly track: Track) {
    this.config = track.config;
    this.buildSkyDome();
    this.buildGround();
    this.buildDistantMountains();
    this.buildClouds();

    const ctx: ThemeContext = {
      track: this.track,
      getTerrainHeight: (x, z) => this.getTerrainHeight(x, z),
      isClearOfTrack: (pos, minClearance) => this.isClearOfTrack(pos, minClearance),
      registerAnimated: (updater) => { this.animatedUpdaters.push(updater); },
    };

    const sceneryGroup = THEME_BUILDERS[this.config.id](ctx);
    this.computeSceneryClearance(sceneryGroup);
    this.group.add(sceneryGroup);
    this.group.add(buildStartArch(this.track, this.config.id));
    batchStaticMeshes(this.group);
  }

  update(delta: number): void {
    for (let i = 0; i < this.animatedUpdaters.length; i += 1) {
      this.animatedUpdaters[i](delta);
    }
  }

  getSceneryClearance(): SceneryClearanceReport {
    return { ...this.sceneryClearance };
  }

  getTerrainHeight(x: number, z: number): number {
    const maxSlopeDist = 24.0;
    const query = this.track.getNearest2DWithin(x, z, maxSlopeDist);
    if (!query) return 0;
    const trackY = query.sample.position.y;
    const d = Math.abs(query.lateralOffset);
    const roadBoundary = this.track.roadHalfWidth + 1.2;

    if (d <= roadBoundary) {
      return Math.max(0, trackY - 0.20);
    }
    if (trackY <= 0.01 || d >= maxSlopeDist) {
      return 0;
    }

    const hillPeakDist = 9.0;
    if (d <= hillPeakDist) {
      const t = (d - roadBoundary) / (hillPeakDist - roadBoundary);
      const smoothT = Math.sin(t * Math.PI * 0.5);
      return Math.max(0, (trackY - 0.20) + 0.20 * smoothT);
    }

    const t = (d - hillPeakDist) / (maxSlopeDist - hillPeakDist);
    const weight = Math.cos(t * Math.PI * 0.5);
    return Math.max(0, trackY * weight * weight);
  }

  private computeSceneryClearance(sceneryGroup: THREE.Group): void {
    sceneryGroup.updateMatrixWorld(true);
    let propCount = 0;
    let minDistanceToCenter = Number.POSITIVE_INFINITY;
    let minLateralOffset = Number.POSITIVE_INFINITY;
    const worldPos = new THREE.Vector3();
    for (const prop of sceneryGroup.children) {
      prop.getWorldPosition(worldPos);
      const query = this.track.getNearest2D(worldPos.x, worldPos.z);
      propCount += 1;
      if (query.distanceToCenter < minDistanceToCenter) minDistanceToCenter = query.distanceToCenter;
      const absLat = Math.abs(query.lateralOffset);
      if (absLat < minLateralOffset) minLateralOffset = absLat;
    }
    this.sceneryClearance = { propCount, minDistanceToCenter, minLateralOffset };
  }

  private isClearOfTrack(position: THREE.Vector3, minClearance = 8.5): boolean {
    const query = this.track.getNearest2D(position.x, position.z);
    return query.distanceToCenter >= minClearance && Math.abs(query.lateralOffset) >= minClearance;
  }

  private buildSkyDome(): void {
    const radius = 560;
    const geometry = new THREE.SphereGeometry(radius, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const pos = geometry.attributes.position;
    const cZenith = new THREE.Color(this.config.theme.skyZenith);
    const cHorizon = new THREE.Color(this.config.theme.skyHorizon);
    const col = new THREE.Color();

    for (let i = 0; i < count; i += 1) {
      const y = pos.getY(i);
      const t = Math.max(0, Math.min(1, y / radius));
      col.lerpColors(cHorizon, cZenith, Math.pow(t, 0.42));
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(geometry, material);
    skyDome.position.y = -4;
    this.group.add(skyDome);
  }

  private buildGround(): void {
    const theme = this.config.theme;
    const groundGeom = new THREE.PlaneGeometry(280, 280, 96, 96);
    groundGeom.rotateX(-Math.PI / 2);
    const posAttr = groundGeom.attributes.position;
    for (let i = 0; i < posAttr.count; i += 1) {
      posAttr.setY(i, this.getTerrainHeight(posAttr.getX(i), posAttr.getZ(i)));
    }
    groundGeom.computeVertexNormals();

    const ground = new THREE.Mesh(
      groundGeom,
      new THREE.MeshStandardMaterial({ color: theme.ground, roughness: theme.groundRoughness }),
    );
    ground.position.y = -0.01;
    ground.receiveShadow = true;
    this.group.add(ground);

    const outerGround = new THREE.Mesh(
      new THREE.RingGeometry(138, 560, 32, 2),
      new THREE.MeshBasicMaterial({ color: theme.ground }),
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.03;
    this.group.add(outerGround);

    const patches = new THREE.Group();
    const patchMaterial = new THREE.MeshStandardMaterial({
      color: theme.groundPatches,
      roughness: 1,
      transparent: true,
      opacity: theme.patchOpacity,
    });
    for (let i = 0; i < 48; i += 1) {
      const angle = i * 2.399;
      const radius = 14 + (i * 17) % 58;
      const px = Math.cos(angle) * radius;
      const pz = Math.sin(angle) * radius;
      if (!this.isClearOfTrack(new THREE.Vector3(px, 0, pz), this.track.roadHalfWidth + 4.5)) continue;
      const py = this.getTerrainHeight(px, pz) + 0.015;
      const patch = new THREE.Mesh(new THREE.CircleGeometry(2.6 + (i % 5) * 0.8, 16), patchMaterial);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(px, py, pz);
      patch.scale.set(theme.patchWide ? 2.2 : 1.7, 1, 0.65 + (i % 3) * 0.2);
      patches.add(patch);
    }
    this.group.add(patches);
  }

  private buildDistantMountains(): void {
    const theme = this.config.theme;
    const isSnow = this.config.id === 'snow';
    const mountainGroup = new THREE.Group();
    const mountainCount = 28;
    const radius = 340;

    const nearMaterial = new THREE.MeshStandardMaterial({
      color: theme.mountainNear,
      roughness: 0.95,
      flatShading: true,
    });
    const farMaterial = new THREE.MeshStandardMaterial({
      color: theme.mountainFar,
      roughness: 0.98,
      flatShading: true,
    });
    const snowCapMaterial = isSnow
      ? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 })
      : null;

    for (let i = 0; i < mountainCount; i += 1) {
      const angle = (i / mountainCount) * Math.PI * 2 + (i % 3) * 0.08;
      const dist = radius + (i % 5) * 35;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;

      const isNear = i % 2 === 0;
      const height = isNear ? 75 + (i % 4) * 28 : 110 + (i % 5) * 36;
      const baseRadius = isNear ? 55 + (i % 3) * 18 : 78 + (i % 4) * 24;

      const mountain = new THREE.Mesh(
        new THREE.ConeGeometry(baseRadius, height, theme.mountainSegments),
        isNear ? nearMaterial : farMaterial,
      );
      mountain.position.set(x, height * 0.45, z);
      mountain.scale.set(1 + (i % 3) * 0.25, 1, 1 + ((i + 1) % 3) * 0.25);
      mountain.rotation.y = i * 1.35;
      mountainGroup.add(mountain);

      if (snowCapMaterial) {
        const snowCap = new THREE.Mesh(
          new THREE.ConeGeometry(baseRadius * 0.42, height * 0.38, theme.mountainSegments),
          snowCapMaterial,
        );
        snowCap.position.set(x, height * 0.45 + height * 0.32, z);
        snowCap.scale.copy(mountain.scale);
        snowCap.rotation.y = mountain.rotation.y;
        mountainGroup.add(snowCap);
      }
    }
    this.group.add(mountainGroup);
  }

  private buildClouds(): void {
    const theme = this.config.theme;
    const clouds = new THREE.Group();
    clouds.userData.animated = true;
    const cloudMat = new THREE.MeshBasicMaterial({
      color: theme.cloudColor,
      transparent: true,
      opacity: theme.cloudOpacity,
    });

    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * Math.PI * 2 + (i % 3) * 0.2;
      const radius = 130 + (i * 37) % 150;
      const cloudCluster = new THREE.Group();
      cloudCluster.position.set(Math.cos(angle) * radius, 65 + (i % 4) * 9, Math.sin(angle) * radius);
      const puffCount = 3 + (i % 3);
      for (let p = 0; p < puffCount; p += 1) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(8 + (p % 3) * 3.5, 0), cloudMat);
        puff.position.set((p - 1) * 7.5, (p % 2) * 2.2, ((p * 2) % 3) * 4);
        puff.scale.set(1.4, 0.6, 1);
        cloudCluster.add(puff);
      }
      clouds.add(cloudCluster);
    }
    // Batch puffs inside clouds into 3 instanced meshes while allowing the entire cloud ring to drift
    batchStaticMeshes(clouds);
    this.group.add(clouds);
    this.animatedUpdaters.push((delta) => {
      clouds.rotation.y += delta * 0.008;
    });
  }

  dispose(): void {
    this.animatedUpdaters.length = 0;
    disposeObject3DResources(this.group);
    this.group.clear();
  }
}
