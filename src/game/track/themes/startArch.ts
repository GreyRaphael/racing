import * as THREE from 'three';
import { COLORS, TrackId } from '../../constants';
import { Track } from '../Track';

interface ArchStyle {
  pillarShape: 'box' | 'cylinder';
  pillarRadius?: number;
  pillarTopRadius?: number;
  pillarSize?: number;
  pillarHeight: number;
  pillarColor: number;
  pillarRoughness: number;
  beamColor: number;
  beamWidth: number;
  beamHeight: number;
  beamDepth: number;
  beamY: number;
  signColor: number;
  signWidth: number;
  signHeight: number;
  signDepth: number;
  signEmissive?: number;
  signEmissiveIntensity?: number;
  signMetalness?: number;
  flatShading?: boolean;
}

const ARCH_STYLES: Partial<Record<TrackId, ArchStyle>> = {
  meadow: {
    pillarShape: 'box',
    pillarSize: 0.55,
    pillarHeight: 5.6,
    pillarColor: COLORS.red,
    pillarRoughness: 0.75,
    beamColor: COLORS.yellow,
    beamWidth: 12,
    beamHeight: 0.72,
    beamDepth: 0.6,
    beamY: 5.35,
    signColor: COLORS.red,
    signWidth: 7.8,
    signHeight: 0.58,
    signDepth: 0.66,
  },
  desert: {
    pillarShape: 'box',
    pillarSize: 0.75,
    pillarHeight: 5.8,
    pillarColor: COLORS.desertPost,
    pillarRoughness: 0.88,
    beamColor: COLORS.desertCap,
    beamWidth: 12.5,
    beamHeight: 0.85,
    beamDepth: 0.85,
    beamY: 5.5,
    signColor: COLORS.desertPost,
    signWidth: 8.2,
    signHeight: 0.65,
    signDepth: 0.92,
    flatShading: true,
  },
  snow: {
    pillarShape: 'box',
    pillarSize: 0.75,
    pillarHeight: 5.8,
    pillarColor: COLORS.snowPost,
    pillarRoughness: 0.85,
    beamColor: COLORS.snowWhite,
    beamWidth: 12.5,
    beamHeight: 0.85,
    beamDepth: 0.85,
    beamY: 5.5,
    signColor: COLORS.snowCap,
    signWidth: 8.2,
    signHeight: 0.65,
    signDepth: 0.92,
    flatShading: true,
  },
  atoll: {
    pillarShape: 'cylinder',
    pillarTopRadius: 0.45,
    pillarRadius: 0.5,
    pillarHeight: 5.8,
    pillarColor: 0x78553d,
    pillarRoughness: 0.8,
    beamColor: 0x78553d,
    beamWidth: 12.5,
    beamHeight: 0.75,
    beamDepth: 0.75,
    beamY: 5.5,
    signColor: 0x2c728c,
    signWidth: 8.2,
    signHeight: 0.65,
    signDepth: 0.88,
    flatShading: true,
  },
  autumn: {
    pillarShape: 'box',
    pillarSize: 0.75,
    pillarHeight: 5.8,
    pillarColor: COLORS.mapleTrunk,
    pillarRoughness: 0.85,
    beamColor: COLORS.mapleTrunk,
    beamWidth: 12.5,
    beamHeight: 0.85,
    beamDepth: 0.85,
    beamY: 5.5,
    signColor: COLORS.mapleOrange,
    signWidth: 8.2,
    signHeight: 0.65,
    signDepth: 0.92,
    flatShading: true,
  },
  lava: {
    pillarShape: 'box',
    pillarSize: 0.85,
    pillarHeight: 5.8,
    pillarColor: COLORS.basaltPillar,
    pillarRoughness: 0.88,
    beamColor: COLORS.basaltPillar,
    beamWidth: 12.5,
    beamHeight: 0.9,
    beamDepth: 0.9,
    beamY: 5.5,
    signColor: 0xff3b10,
    signWidth: 8.2,
    signHeight: 0.65,
    signDepth: 0.98,
    signEmissive: 0xff4818,
    signEmissiveIntensity: 1.8,
    flatShading: true,
  },
  citadel: {
    pillarShape: 'box',
    pillarSize: 0.9,
    pillarHeight: 6.0,
    pillarColor: COLORS.citadelStone,
    pillarRoughness: 0.85,
    beamColor: COLORS.citadelStone,
    beamWidth: 12.8,
    beamHeight: 0.9,
    beamDepth: 0.9,
    beamY: 5.6,
    signColor: COLORS.citadelBrass,
    signWidth: 8.4,
    signHeight: 0.7,
    signDepth: 0.98,
    signMetalness: 0.75,
    flatShading: true,
  },
  crystal: {
    pillarShape: 'cylinder',
    pillarTopRadius: 0.5,
    pillarRadius: 0.75,
    pillarHeight: 6.0,
    pillarColor: COLORS.crystalCaveRock,
    pillarRoughness: 0.88,
    beamColor: COLORS.crystalCaveRock,
    beamWidth: 12.8,
    beamHeight: 0.95,
    beamDepth: 0.95,
    beamY: 5.6,
    signColor: COLORS.crystalPurple,
    signWidth: 8.4,
    signHeight: 0.7,
    signDepth: 1.02,
    signEmissive: 0x6a18b8,
    signEmissiveIntensity: 1.8,
    flatShading: true,
  },
};

function buildToriiStartArch(track: Track): THREE.Group {
  const sample = track.samples[0];
  const arch = new THREE.Group();
  arch.position.copy(sample.position);
  arch.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);

  const vermilionMat = new THREE.MeshStandardMaterial({ color: COLORS.toriiRed, roughness: 0.72, flatShading: true });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.65, flatShading: true });

  const leftPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 6.0, 8), vermilionMat);
  leftPillar.position.set(-5.8, 3.0, 0);
  leftPillar.castShadow = true;
  arch.add(leftPillar);

  const rightPillar = leftPillar.clone();
  rightPillar.position.x = 5.8;
  arch.add(rightPillar);

  const nukiBeam = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.55, 0.55), vermilionMat);
  nukiBeam.position.y = 4.8;
  nukiBeam.castShadow = true;
  arch.add(nukiBeam);

  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(14.2, 0.75, 0.8), blackMat);
  topBeam.position.y = 5.8;
  topBeam.castShadow = true;
  arch.add(topBeam);

  const tablet = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 0.25), blackMat);
  tablet.position.set(0, 5.3, 0);
  arch.add(tablet);

  return arch;
}

export function buildStartArch(track: Track, trackId: TrackId): THREE.Group {
  if (trackId === 'sakura') return buildToriiStartArch(track);

  const style = ARCH_STYLES[trackId] ?? ARCH_STYLES.meadow!;
  const sample = track.samples[0];
  const arch = new THREE.Group();
  arch.position.copy(sample.position);
  arch.rotation.y = Math.atan2(sample.tangent.x, sample.tangent.z);

  const flat = Boolean(style.flatShading);
  const pillarMat = new THREE.MeshStandardMaterial({
    color: style.pillarColor,
    roughness: style.pillarRoughness,
    flatShading: flat,
  });
  const beamMat = style.beamColor === style.pillarColor
    ? pillarMat
    : new THREE.MeshStandardMaterial({ color: style.beamColor, roughness: 0.75, flatShading: flat });
  const signMat = new THREE.MeshStandardMaterial({
    color: style.signColor,
    roughness: style.signEmissive ? 0.2 : 0.72,
    metalness: style.signMetalness ?? 0,
    emissive: style.signEmissive ?? 0x000000,
    emissiveIntensity: style.signEmissiveIntensity ?? 0,
    flatShading: flat,
  });

  const pillarGeo = style.pillarShape === 'cylinder'
    ? new THREE.CylinderGeometry(style.pillarTopRadius ?? 0.45, style.pillarRadius ?? 0.5, style.pillarHeight, 8)
    : new THREE.BoxGeometry(style.pillarSize ?? 0.75, style.pillarHeight, style.pillarSize ?? 0.75);

  const offsetX = trackId === 'meadow' ? 5.7 : 5.8;
  const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
  leftPillar.position.set(-offsetX, style.pillarHeight / 2, 0);
  leftPillar.castShadow = true;
  arch.add(leftPillar);

  const rightPillar = leftPillar.clone();
  rightPillar.position.x = offsetX;
  arch.add(rightPillar);

  const topBeam = new THREE.Mesh(
    new THREE.BoxGeometry(style.beamWidth, style.beamHeight, style.beamDepth),
    beamMat,
  );
  topBeam.position.y = style.beamY;
  topBeam.castShadow = true;
  arch.add(topBeam);

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(style.signWidth, style.signHeight, style.signDepth),
    signMat,
  );
  sign.position.set(0, style.beamY, 0);
  arch.add(sign);

  return arch;
}
