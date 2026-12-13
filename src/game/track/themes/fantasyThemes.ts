import * as THREE from 'three';
import { COLORS } from '../../constants';
import { ThemeContext } from './types';

// --- 6. Lava ---
export function buildLavaScenery(ctx: ThemeContext): THREE.Group {
  const group = new THREE.Group();
  const trackSamples = ctx.track.samples;
  const step = 7;

  for (let i = 0; i < trackSamples.length; i += step) {
    const sample = trackSamples[i];
    const side = (i / step) % 2 === 0 ? -1 : 1;
    const offset = 13 + (i % 4) * 2.5;
    const pos = sample.position.clone().addScaledVector(sample.lateral, side * offset);
    if (!ctx.isClearOfTrack(pos, 8.8)) continue;

    if ((i / step) % 3 === 0) {
      group.add(createVolcanicRock(ctx, pos, 1.0 + (i % 3) * 0.2));
    } else {
      group.add(createBasaltPillar(ctx, pos, 1.0, 3 + (i % 4) * 1.5));
    }
  }

  for (let i = 0; i < 24; i += 1) {
    const angle = i * 2.5;
    const radius = 20 + (i * 17) % 48;
    const pos = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    if (!ctx.isClearOfTrack(pos, 9.0)) continue;

    if (i % 4 === 0) {
      group.add(createMagmaPool(ctx, pos, 3.8 + (i % 3) * 0.8));
    } else {
      group.add(createBasaltPillar(ctx, pos, 1.0 + (i % 2) * 0.3, 4 + (i % 3) * 2));
    }
  }
  return group;
}

function createBasaltPillar(ctx: ThemeContext, position: THREE.Vector3, scale = 1, height = 4): THREE.Group {
  const cluster = new THREE.Group();
  cluster.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  cluster.scale.setScalar(scale);

  const basaltMat = new THREE.MeshStandardMaterial({ color: COLORS.basaltPillar, roughness: 0.88, flatShading: true });
  const mainPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.9, height, 6), basaltMat);
  mainPillar.position.y = height / 2;
  mainPillar.castShadow = true;
  cluster.add(mainPillar);

  for (let i = 0; i < 2; i += 1) {
    const subH = height * (0.55 + i * 0.2);
    const sub = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.65, subH, 6), basaltMat);
    sub.position.set(0.95 * (i === 0 ? 1 : -1), subH / 2, 0.7);
    sub.castShadow = true;
    cluster.add(sub);
  }
  return cluster;
}

function createMagmaPool(ctx: ThemeContext, position: THREE.Vector3, radius = 4.2): THREE.Group {
  const pool = new THREE.Group();
  pool.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);

  const lavaMesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 14),
    new THREE.MeshStandardMaterial({
      color: 0xff3b10,
      emissive: 0xff4818,
      emissiveIntensity: 1.6,
      roughness: 0.25,
    }),
  );
  lavaMesh.rotation.x = -Math.PI / 2;
  lavaMesh.position.y = 0.03;
  pool.add(lavaMesh);

  const rockMat = new THREE.MeshStandardMaterial({ color: COLORS.basaltPillar, roughness: 0.9, flatShading: true });
  for (let i = 0; i < 6; i += 1) {
    const angle = (i * Math.PI * 2) / 6;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), rockMat);
    rock.position.set(Math.cos(angle) * (radius + 0.5), 0.4, Math.sin(angle) * (radius + 0.5));
    rock.castShadow = true;
    pool.add(rock);
  }
  return pool;
}

function createVolcanicRock(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const group = new THREE.Group();
  group.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  group.scale.setScalar(scale);

  const rockMat = new THREE.MeshStandardMaterial({ color: 0x362c30, roughness: 0.92, flatShading: true });
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 0), rockMat);
  rock.position.y = 0.5;
  rock.scale.set(1.3, 1.1, 1.4);
  rock.castShadow = true;
  group.add(rock);
  return group;
}

// --- 7. Sakura ---
export function buildSakuraScenery(ctx: ThemeContext): THREE.Group {
  const group = new THREE.Group();
  const trackSamples = ctx.track.samples;
  const step = 7;

  for (let i = 0; i < trackSamples.length; i += step) {
    const sample = trackSamples[i];
    const side = (i / step) % 2 === 0 ? -1 : 1;
    const offset = 13 + (i % 4) * 2.5;
    const pos = sample.position.clone().addScaledVector(sample.lateral, side * offset);
    if (!ctx.isClearOfTrack(pos, 8.8)) continue;

    if ((i / step) % 4 === 0) {
      group.add(createToroLantern(ctx, pos, 1.0));
    } else {
      group.add(createSakuraTree(ctx, pos, 0.95 + (i % 3) * 0.18));
    }
  }

  for (let i = 0; i < 28; i += 1) {
    const angle = i * 2.3;
    const radius = 22 + (i * 14) % 48;
    const pos = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    if (!ctx.isClearOfTrack(pos, 9.0)) continue;

    if (i % 5 === 0) {
      group.add(createZenRock(ctx, pos, 1.1));
    } else if (i % 3 === 0) {
      group.add(createToroLantern(ctx, pos, 0.9));
    } else {
      group.add(createSakuraTree(ctx, pos, 1.05 + (i % 2) * 0.2));
    }
  }
  return group;
}

function createSakuraTree(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const tree = new THREE.Group();
  tree.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  tree.scale.setScalar(scale);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x543828, roughness: 0.85, flatShading: true });
  const pinkMat = new THREE.MeshStandardMaterial({ color: COLORS.sakuraPink, roughness: 0.75, flatShading: true });
  const lightPinkMat = new THREE.MeshStandardMaterial({ color: COLORS.sakuraPinkLight, roughness: 0.75, flatShading: true });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.46, 2.4, 6), trunkMat);
  trunk.position.y = 1.2;
  trunk.castShadow = true;
  tree.add(trunk);

  const puff1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.8, 1), pinkMat);
  puff1.position.set(0, 2.9, 0);
  puff1.castShadow = true;
  tree.add(puff1);

  const puff2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 1), lightPinkMat);
  puff2.position.set(0.8, 3.4, 0.4);
  puff2.castShadow = true;
  tree.add(puff2);

  const puff3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 1), pinkMat);
  puff3.position.set(-0.7, 3.2, -0.4);
  puff3.castShadow = true;
  tree.add(puff3);
  return tree;
}

function createToroLantern(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const toro = new THREE.Group();
  toro.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  toro.scale.setScalar(scale);

  const stoneMat = new THREE.MeshStandardMaterial({ color: COLORS.stoneToro, roughness: 0.88, flatShading: true });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffe6a3 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.35, 6), stoneMat);
  base.position.y = 0.18;
  toro.add(base);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 1.1, 6), stoneMat);
  stem.position.y = 0.9;
  toro.add(stem);

  const plat = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.45, 0.3, 6), stoneMat);
  plat.position.y = 1.6;
  toro.add(plat);

  const light = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.42), glowMat);
  light.position.y = 1.95;
  toro.add(light);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.5, 6), stoneMat);
  roof.position.y = 2.45;
  toro.add(roof);
  return toro;
}

function createZenRock(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const group = new THREE.Group();
  group.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  group.scale.setScalar(scale);

  const rockMat = new THREE.MeshStandardMaterial({ color: 0x727e85, roughness: 0.9, flatShading: true });
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x5a8a52, roughness: 0.95 });

  const mainRock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), rockMat);
  mainRock.position.y = 0.45;
  mainRock.scale.set(1.4, 0.9, 1.1);
  mainRock.castShadow = true;
  group.add(mainRock);

  const moss = new THREE.Mesh(new THREE.CircleGeometry(1.8, 8), mossMat);
  moss.rotation.x = -Math.PI / 2;
  moss.position.y = 0.02;
  group.add(moss);
  return group;
}

// --- 8. Citadel ---
export function buildCitadelScenery(ctx: ThemeContext): THREE.Group {
  const group = new THREE.Group();
  const trackSamples = ctx.track.samples;
  const step = 7;

  for (let i = 0; i < trackSamples.length; i += step) {
    const sample = trackSamples[i];
    const side = (i / step) % 2 === 0 ? -1 : 1;
    const offset = 13 + (i % 4) * 2.5;
    const pos = sample.position.clone().addScaledVector(sample.lateral, side * offset);
    if (!ctx.isClearOfTrack(pos, 8.8)) continue;

    if ((i / step) % 3 === 0) {
      group.add(createRotatingGear(ctx, pos, 1.0 + (i % 3) * 0.2, (i / step) % 2 === 0 ? 1 : -1));
    } else if ((i / step) % 3 === 1) {
      group.add(createSteamPipe(ctx, pos, 1.0));
    } else {
      group.add(createGasLamp(ctx, pos, 1.0));
    }
  }

  for (let i = 0; i < 28; i += 1) {
    const angle = i * 2.35;
    const radius = 22 + (i * 14) % 48;
    const pos = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    if (!ctx.isClearOfTrack(pos, 9.0)) continue;

    if (i % 4 === 0) {
      group.add(createCastleSpire(ctx, pos, 1.05 + (i % 3) * 0.15));
    } else if (i % 2 === 0) {
      group.add(createRotatingGear(ctx, pos, 1.2 + (i % 2) * 0.3, i % 4 === 2 ? -1 : 1));
    } else {
      group.add(createGasLamp(ctx, pos, 0.95));
    }
  }
  return group;
}

function createRotatingGear(ctx: ThemeContext, position: THREE.Vector3, scale = 1, dir = 1): THREE.Group {
  const gearGroup = new THREE.Group();
  gearGroup.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  gearGroup.scale.setScalar(scale);

  const brassMat = new THREE.MeshStandardMaterial({
    color: COLORS.citadelBrass,
    roughness: 0.45,
    metalness: 0.75,
    flatShading: true,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x2e2826,
    roughness: 0.7,
    metalness: 0.8,
    flatShading: true,
  });

  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2.2, 8), ironMat);
  axle.position.y = 1.1;
  axle.castShadow = true;
  gearGroup.add(axle);

  // Spin the gear wheel + teeth smoothly around Y
  const wheel = new THREE.Group();
  wheel.userData.animated = true;
  wheel.position.y = 1.2;
  const gear = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.35, 12), brassMat);
  gear.castShadow = true;
  wheel.add(gear);

  const toothGeo = new THREE.BoxGeometry(0.42, 0.32, 0.5);
  for (let i = 0; i < 8; i += 1) {
    const angle = (i * Math.PI * 2) / 8;
    const tooth = new THREE.Mesh(toothGeo, brassMat);
    tooth.position.set(Math.cos(angle) * 1.7, 0, Math.sin(angle) * 1.7);
    tooth.rotation.y = -angle;
    tooth.castShadow = true;
    wheel.add(tooth);
  }
  gearGroup.add(wheel);
  ctx.registerAnimated((delta) => {
    wheel.rotation.y += delta * 0.65 * dir;
  });

  return gearGroup;
}

function createSteamPipe(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const pipeGroup = new THREE.Group();
  pipeGroup.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  pipeGroup.scale.setScalar(scale);

  const copperMat = new THREE.MeshStandardMaterial({
    color: COLORS.citadelCopper,
    roughness: 0.4,
    metalness: 0.82,
    flatShading: true,
  });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x362f2c, roughness: 0.8, metalness: 0.6 });

  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.95, 2.8, 8), ironMat);
  boiler.position.y = 1.4;
  boiler.castShadow = true;
  pipeGroup.add(boiler);

  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 3.2, 8), copperMat);
  pipe.position.set(0.6, 2.2, 0);
  pipe.rotation.z = Math.PI / 3;
  pipe.castShadow = true;
  pipeGroup.add(pipe);

  const vent = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.8, 6), copperMat);
  vent.position.set(1.6, 3.2, 0);
  vent.castShadow = true;
  pipeGroup.add(vent);
  return pipeGroup;
}

function createCastleSpire(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const spire = new THREE.Group();
  spire.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  spire.scale.setScalar(scale);

  const stoneMat = new THREE.MeshStandardMaterial({ color: COLORS.citadelStone, roughness: 0.85, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({
    color: COLORS.citadelRoof,
    roughness: 0.6,
    metalness: 0.4,
    flatShading: true,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 4.8, 8), stoneMat);
  base.position.y = 2.4;
  base.castShadow = true;
  spire.add(base);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.6, 0.6, 8), stoneMat);
  rim.position.y = 5.0;
  rim.castShadow = true;
  spire.add(rim);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 3.4, 8), roofMat);
  roof.position.y = 6.8;
  roof.castShadow = true;
  spire.add(roof);
  return spire;
}

function createGasLamp(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const lamp = new THREE.Group();
  lamp.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  lamp.scale.setScalar(scale);

  const ironMat = new THREE.MeshStandardMaterial({ color: 0x221f1d, roughness: 0.7, metalness: 0.8 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffbd59 });

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 2.6, 6), ironMat);
  post.position.y = 1.3;
  post.castShadow = true;
  lamp.add(post);

  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.48), ironMat);
  lantern.position.y = 2.8;
  lamp.add(lantern);

  const light = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.32), glowMat);
  light.position.y = 2.8;
  lamp.add(light);
  return lamp;
}

// --- 9. Crystal ---
export function buildCrystalScenery(ctx: ThemeContext): THREE.Group {
  const group = new THREE.Group();
  const trackSamples = ctx.track.samples;
  const step = 7;

  for (let i = 0; i < trackSamples.length; i += step) {
    const sample = trackSamples[i];
    const side = (i / step) % 2 === 0 ? -1 : 1;
    const offset = 13 + (i % 4) * 2.5;
    const pos = sample.position.clone().addScaledVector(sample.lateral, side * offset);
    if (!ctx.isClearOfTrack(pos, 8.8)) continue;

    if ((i / step) % 3 === 0) {
      group.add(createMinecartShaft(ctx, pos, 1.0));
    } else {
      group.add(createCrystalCluster(ctx, pos, 0.95 + (i % 3) * 0.2, (i / step) % 2));
    }
  }

  for (let i = 0; i < 28; i += 1) {
    const angle = i * 2.38;
    const radius = 22 + (i * 15) % 48;
    const pos = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    if (!ctx.isClearOfTrack(pos, 9.0)) continue;

    if (i % 4 === 0) {
      group.add(createGlowRock(ctx, pos, 1.1));
    } else if (i % 2 === 0) {
      group.add(createCrystalCluster(ctx, pos, 1.25 + (i % 2) * 0.3, i % 2));
    } else {
      group.add(createMinecartShaft(ctx, pos, 0.9));
    }
  }
  return group;
}

function createCrystalCluster(ctx: ThemeContext, position: THREE.Vector3, scale = 1, variant = 0): THREE.Group {
  const cluster = new THREE.Group();
  cluster.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  cluster.scale.setScalar(scale);

  const isPurple = variant === 0;
  const crystalMat = new THREE.MeshStandardMaterial({
    color: isPurple ? COLORS.crystalPurple : COLORS.crystalCyan,
    emissive: isPurple ? 0x6a18b8 : 0x1478b8,
    emissiveIntensity: 1.6,
    roughness: 0.15,
    metalness: 0.3,
    flatShading: true,
  });
  const rockMat = new THREE.MeshStandardMaterial({ color: COLORS.crystalCaveRock, roughness: 0.9, flatShading: true });

  const base = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), rockMat);
  base.position.y = 0.5;
  base.scale.set(1.4, 0.8, 1.2);
  base.castShadow = true;
  cluster.add(base);

  const main = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.7, 3.2, 6), crystalMat);
  main.position.set(0, 1.9, 0);
  main.rotation.z = 0.12;
  main.castShadow = true;
  cluster.add(main);

  for (let i = 0; i < 3; i += 1) {
    const angle = (i * Math.PI * 2) / 3 + 0.3;
    const sub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.45, 2.0, 6), crystalMat);
    sub.position.set(Math.cos(angle) * 0.8, 1.2, Math.sin(angle) * 0.8);
    sub.rotation.x = Math.sin(angle) * 0.35;
    sub.rotation.z = Math.cos(angle) * 0.35;
    sub.castShadow = true;
    cluster.add(sub);
  }
  return cluster;
}

function createMinecartShaft(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const shaft = new THREE.Group();
  shaft.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  shaft.scale.setScalar(scale);

  const woodMat = new THREE.MeshStandardMaterial({ color: COLORS.crystalWood, roughness: 0.85, flatShading: true });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x3a4252, roughness: 0.6, metalness: 0.7 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd438, roughness: 0.3, metalness: 0.8, flatShading: true });

  const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.4, 0.3), woodMat);
  leftPost.position.set(-1.1, 1.2, 0);
  leftPost.castShadow = true;
  shaft.add(leftPost);

  const rightPost = leftPost.clone();
  rightPost.position.x = 1.1;
  shaft.add(rightPost);

  const crossbeam = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 0.35), woodMat);
  crossbeam.position.y = 2.4;
  crossbeam.castShadow = true;
  shaft.add(crossbeam);

  const cart = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.65, 0.9), ironMat);
  cart.position.set(0, 0.5, 0.3);
  cart.castShadow = true;
  shaft.add(cart);

  for (let i = 0; i < 3; i += 1) {
    const nugget = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), goldMat);
    nugget.position.set(-0.3 + i * 0.3, 0.85, 0.3);
    shaft.add(nugget);
  }
  return shaft;
}

function createGlowRock(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const group = new THREE.Group();
  group.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  group.scale.setScalar(scale);

  const rockMat = new THREE.MeshStandardMaterial({ color: COLORS.crystalCaveRock, roughness: 0.92, flatShading: true });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: COLORS.crystalCyan,
    emissive: 0x1478b8,
    emissiveIntensity: 1.8,
    roughness: 0.2,
    metalness: 0.3,
  });

  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.3, 0), rockMat);
  rock.position.y = 0.5;
  rock.scale.set(1.3, 1.2, 1.4);
  rock.castShadow = true;
  group.add(rock);

  const shard = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 6), crystalMat);
  shard.position.set(0.3, 1.5, 0.2);
  shard.rotation.z = 0.2;
  group.add(shard);
  return group;
}
