import * as THREE from 'three';
import { COLORS } from '../../constants';
import { ThemeContext } from './types';

// --- 1. Meadow ---
export function buildMeadowScenery(ctx: ThemeContext): THREE.Group {
  const scenery = new THREE.Group();
  for (let i = 0; i < 34; i += 1) {
    const progress = (i * 0.095 + 0.03) % 1;
    const side = i % 2 === 0 ? 1 : -1;
    const offset = 9.8 + (i % 5) * 2.4;
    let pose = ctx.track.getPose(progress, side * offset);
    if (!ctx.isClearOfTrack(pose.position, 8.5)) {
      pose = ctx.track.getPose(progress, -side * offset);
    }
    if (!ctx.isClearOfTrack(pose.position, 8.5)) continue;

    const choice = i % 5;
    if (choice <= 2) {
      scenery.add(createMeadowTree(ctx, pose.position, 0.8 + (i % 4) * 0.15));
    } else if (choice === 3) {
      scenery.add(createMeadowRock(ctx, pose.position, 0.8 + (i % 3) * 0.25));
    } else {
      scenery.add(createMeadowFlowers(ctx, pose.position, i));
    }
  }

  for (let i = 0; i < 14; i += 1) {
    const angle = i * 2.17;
    const radius = 59 + (i % 3) * 3;
    const pos = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    if (!ctx.isClearOfTrack(pos, 9.0)) continue;
    scenery.add(createMeadowTree(ctx, pos, 1.25));
  }
  return scenery;
}

function createMeadowTree(ctx: ThemeContext, position: THREE.Vector3, scale: number): THREE.Group {
  const tree = new THREE.Group();
  tree.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  tree.scale.setScalar(scale);
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.38, 2.2, 6),
    new THREE.MeshStandardMaterial({ color: COLORS.trunk, roughness: 1 }),
  );
  trunk.position.y = 1.1;
  trunk.castShadow = true;
  tree.add(trunk);
  const lower = new THREE.Mesh(
    new THREE.ConeGeometry(1.55, 2.45, 7),
    new THREE.MeshStandardMaterial({ color: COLORS.leaf, flatShading: true, roughness: 1 }),
  );
  lower.position.y = 2.45;
  lower.castShadow = true;
  tree.add(lower);
  const upper = new THREE.Mesh(
    new THREE.ConeGeometry(1.15, 2.1, 7),
    new THREE.MeshStandardMaterial({ color: COLORS.leafLight, flatShading: true, roughness: 1 }),
  );
  upper.position.y = 3.85;
  upper.castShadow = true;
  tree.add(upper);
  return tree;
}

function createMeadowRock(ctx: ThemeContext, position: THREE.Vector3, scale: number): THREE.Mesh {
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(1.15, 0),
    new THREE.MeshStandardMaterial({ color: COLORS.rock, flatShading: true, roughness: 1 }),
  );
  const groundY = ctx.getTerrainHeight(position.x, position.z);
  rock.position.set(position.x, groundY + 0.45 * scale, position.z);
  rock.scale.set(scale * 1.25, scale * 0.72, scale);
  rock.rotation.set(0.1, position.x * 0.08, 0.08);
  rock.castShadow = true;
  return rock;
}

function createMeadowFlowers(ctx: ThemeContext, position: THREE.Vector3, seed: number): THREE.Group {
  const flowers = new THREE.Group();
  flowers.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  for (let i = 0; i < 5; i += 1) {
    const flower = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.13, 0),
      new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? COLORS.flowerPink : seed % 2 ? COLORS.flowerYellow : COLORS.flowerWhite,
        flatShading: true,
      }),
    );
    flower.position.set(Math.sin(i * 2.4) * 0.65, 0.45 + (i % 2) * 0.15, Math.cos(i * 2.4) * 0.65);
    flowers.add(flower);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.5, 4),
      new THREE.MeshStandardMaterial({ color: 0x4b9858 }),
    );
    stem.position.set(flower.position.x, 0.22, flower.position.z);
    flowers.add(stem);
  }
  return flowers;
}

// --- 2. Desert ---
export function buildDesertScenery(ctx: ThemeContext): THREE.Group {
  const scenery = new THREE.Group();

  for (let i = 0; i < 48; i += 1) {
    const progress = (i * 0.081 + 0.02) % 1;
    const side = i % 2 === 0 ? 1 : -1;
    const offset = 9.6 + (i % 4) * 2.6;
    let pose = ctx.track.getPose(progress, side * offset);
    if (!ctx.isClearOfTrack(pose.position, 8.8)) {
      pose = ctx.track.getPose(progress, -side * offset);
    }
    if (!ctx.isClearOfTrack(pose.position, 8.8)) continue;

    const type = i % 5;
    if (type === 0 || type === 2) {
      scenery.add(createCactus(ctx, pose.position, 0.85 + (i % 3) * 0.25, i));
    } else if (type === 1) {
      scenery.add(createDesertPalm(ctx, pose.position, 0.9 + (i % 3) * 0.2));
    } else if (type === 3) {
      scenery.add(createCanyonRock(ctx, pose.position, 0.9 + (i % 4) * 0.35));
    } else {
      scenery.add(createTumbleweed(ctx, pose.position, i));
    }
  }

  const oasisCenter = new THREE.Vector3(0, 0, -5);
  if (ctx.isClearOfTrack(oasisCenter, 15)) {
    scenery.add(createOasis(ctx, oasisCenter));
  }

  for (let i = 0; i < 16; i += 1) {
    const angle = i * 2.05;
    const radius = 58 + (i % 4) * 4;
    const pos = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    if (!ctx.isClearOfTrack(pos, 9.0)) continue;
    if (i % 2 === 0) {
      scenery.add(createCanyonRock(ctx, pos, 1.8 + (i % 3) * 0.6));
    } else {
      scenery.add(createCactus(ctx, pos, 1.4 + (i % 3) * 0.3, i));
    }
  }
  return scenery;
}

function createCactus(ctx: ThemeContext, position: THREE.Vector3, scale: number, seed: number): THREE.Group {
  const cactus = new THREE.Group();
  cactus.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  cactus.scale.setScalar(scale);

  const cactusMaterial = new THREE.MeshStandardMaterial({
    color: seed % 3 === 0 ? COLORS.cactusDark : COLORS.cactus,
    roughness: 0.82,
    flatShading: true,
  });

  const trunkHeight = 3.6 + (seed % 3) * 0.6;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, trunkHeight, 7), cactusMaterial);
  trunk.position.y = trunkHeight / 2;
  trunk.castShadow = true;
  cactus.add(trunk);

  const leftArmHeight = trunkHeight * 0.45;
  const leftHoriz = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.8, 6), cactusMaterial);
  leftHoriz.rotation.z = Math.PI / 2;
  leftHoriz.position.set(-0.6, leftArmHeight, 0);
  leftHoriz.castShadow = true;
  cactus.add(leftHoriz);

  const leftVert = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.3, 6), cactusMaterial);
  leftVert.position.set(-1.0, leftArmHeight + 0.55, 0);
  leftVert.castShadow = true;
  cactus.add(leftVert);

  if (seed % 4 !== 0) {
    const rightArmHeight = trunkHeight * 0.62;
    const rightHoriz = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.75, 6), cactusMaterial);
    rightHoriz.rotation.z = Math.PI / 2;
    rightHoriz.position.set(0.58, rightArmHeight, 0);
    rightHoriz.castShadow = true;
    cactus.add(rightHoriz);

    const rightVert = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.1, 6), cactusMaterial);
    rightVert.position.set(0.95, rightArmHeight + 0.45, 0);
    rightVert.castShadow = true;
    cactus.add(rightVert);
  }

  cactus.rotation.y = (seed * 1.7) % (Math.PI * 2);
  return cactus;
}

function createDesertPalm(ctx: ThemeContext, position: THREE.Vector3, scale: number): THREE.Group {
  const palm = new THREE.Group();
  palm.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  palm.scale.setScalar(scale);

  const trunkMaterial = new THREE.MeshStandardMaterial({ color: COLORS.palmTrunk, roughness: 0.95, flatShading: true });
  const leafMaterial = new THREE.MeshStandardMaterial({ color: COLORS.palmLeaf, roughness: 0.75, flatShading: true });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 4.4, 6), trunkMaterial);
  trunk.position.set(0.2, 2.1, 0);
  trunk.rotation.z = -0.09;
  trunk.castShadow = true;
  palm.add(trunk);

  const fronds = new THREE.Group();
  fronds.position.set(0.4, 4.25, 0);
  for (let i = 0; i < 7; i += 1) {
    const frondAngle = (i / 7) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.72, 2.6, 4), leafMaterial);
    leaf.scale.set(1, 0.22, 1);
    leaf.rotation.set(0.8, frondAngle, 0);
    leaf.position.set(Math.sin(frondAngle) * 0.9, -0.2, Math.cos(frondAngle) * 0.9);
    leaf.castShadow = true;
    fronds.add(leaf);
  }
  palm.add(fronds);
  return palm;
}

function createCanyonRock(ctx: ThemeContext, position: THREE.Vector3, scale: number): THREE.Mesh {
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(1.35, 0),
    new THREE.MeshStandardMaterial({ color: COLORS.canyonRock, flatShading: true, roughness: 0.88 }),
  );
  const groundY = ctx.getTerrainHeight(position.x, position.z);
  rock.position.set(position.x, groundY + 0.5 * scale, position.z);
  rock.scale.set(scale * 1.4, scale * 0.85, scale * 1.15);
  rock.rotation.set(0.12, position.x * 0.06, 0.08);
  rock.castShadow = true;
  return rock;
}

function createTumbleweed(ctx: ThemeContext, position: THREE.Vector3, seed: number): THREE.Group {
  const weed = new THREE.Group();
  weed.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  const material = new THREE.MeshStandardMaterial({ color: 0xb58852, roughness: 1, flatShading: true });
  const count = 3 + (seed % 3);
  for (let i = 0; i < count; i += 1) {
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24 + (i % 2) * 0.12, 0), material);
    ball.position.set(Math.sin(i * 1.9) * 0.35, 0.22 + (i % 2) * 0.15, Math.cos(i * 1.9) * 0.35);
    ball.castShadow = true;
    weed.add(ball);
  }
  return weed;
}

function createOasis(ctx: ThemeContext, position: THREE.Vector3): THREE.Group {
  const oasis = new THREE.Group();
  oasis.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);

  const water = new THREE.Mesh(
    new THREE.CircleGeometry(5.5, 16),
    new THREE.MeshStandardMaterial({
      color: COLORS.oasisWater,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.88,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.03;
  oasis.add(water);

  for (let i = 0; i < 4; i += 1) {
    const angle = (i * Math.PI) / 2 + 0.3;
    const palmLocal = new THREE.Vector3(Math.cos(angle) * 5.5, 0, Math.sin(angle) * 5.5);
    const palmWorld = position.clone().add(palmLocal);
    if (ctx.isClearOfTrack(palmWorld, 8.5)) {
      const palm = createDesertPalm(ctx, palmWorld, 1.0 + (i % 2) * 0.2);
      palm.position.sub(oasis.position);
      oasis.add(palm);
    }
  }
  return oasis;
}

// --- 3. Snow ---
export function buildSnowScenery(ctx: ThemeContext): THREE.Group {
  const scenery = new THREE.Group();

  for (let i = 0; i < 42; i += 1) {
    const progress = (i * 0.086 + 0.02) % 1;
    const side = i % 2 === 0 ? 1 : -1;
    const offset = 9.5 + (i % 4) * 2.5;
    let pose = ctx.track.getPose(progress, side * offset);
    if (!ctx.isClearOfTrack(pose.position, 8.8)) {
      pose = ctx.track.getPose(progress, -side * offset);
    }
    if (!ctx.isClearOfTrack(pose.position, 8.8)) continue;

    const type = i % 5;
    if (type === 0 || type === 2) {
      scenery.add(createSnowPine(ctx, pose.position, 0.85 + (i % 3) * 0.2));
    } else if (type === 1) {
      scenery.add(createIceCrystal(ctx, pose.position, 0.85 + (i % 3) * 0.25, i));
    } else if (type === 3) {
      scenery.add(createFrostRock(ctx, pose.position, 0.9 + (i % 4) * 0.3));
    } else {
      scenery.add(createSnowman(ctx, pose.position, 0.9 + (i % 2) * 0.15));
    }
  }

  const iceLakeCenter = new THREE.Vector3(-2, 0, -10);
  if (ctx.isClearOfTrack(iceLakeCenter, 15)) {
    scenery.add(createIceLake(ctx, iceLakeCenter));
  }

  for (let i = 0; i < 16; i += 1) {
    const angle = i * 2.05;
    const radius = 58 + (i % 4) * 4;
    const pos = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    if (!ctx.isClearOfTrack(pos, 9.0)) continue;
    if (i % 2 === 0) {
      scenery.add(createFrostRock(ctx, pos, 2.0 + (i % 3) * 0.7));
    } else {
      scenery.add(createSnowPine(ctx, pos, 1.4 + (i % 3) * 0.35));
    }
  }
  return scenery;
}

function createSnowPine(ctx: ThemeContext, position: THREE.Vector3, scale: number): THREE.Group {
  const pine = new THREE.Group();
  pine.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  pine.scale.setScalar(scale);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.38, 2.4, 6),
    new THREE.MeshStandardMaterial({ color: COLORS.snowPineTrunk, roughness: 1 }),
  );
  trunk.position.y = 1.2;
  trunk.castShadow = true;
  pine.add(trunk);

  const leafMaterial = new THREE.MeshStandardMaterial({ color: COLORS.snowPineLeaf, flatShading: true, roughness: 0.9 });
  const snowMaterial = new THREE.MeshStandardMaterial({ color: COLORS.snowWhite, flatShading: true, roughness: 0.85 });

  const tiers = [
    { r: 1.7, h: 1.9, y: 2.4, cr: 1.76, ch: 0.72, cy: 2.95 },
    { r: 1.32, h: 1.7, y: 3.65, cr: 1.38, ch: 0.65, cy: 4.15 },
    { r: 0.92, h: 1.45, y: 4.8, cr: 0.96, ch: 0.6, cy: 5.2 },
  ];
  for (const t of tiers) {
    const tier = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 7), leafMaterial);
    tier.position.y = t.y;
    tier.castShadow = true;
    pine.add(tier);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(t.cr, t.ch, 7), snowMaterial);
    cap.position.y = t.cy;
    cap.castShadow = true;
    pine.add(cap);
  }
  return pine;
}

function createIceCrystal(ctx: ThemeContext, position: THREE.Vector3, scale: number, seed: number): THREE.Group {
  const crystalGroup = new THREE.Group();
  crystalGroup.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  crystalGroup.scale.setScalar(scale);

  const crystalMaterial = new THREE.MeshStandardMaterial({
    color: seed % 2 === 0 ? COLORS.iceCrystal : COLORS.iceCrystalLight,
    roughness: 0.16,
    metalness: 0.15,
    transparent: true,
    opacity: 0.86,
    flatShading: true,
  });

  const mainSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.48, 3.4, 5), crystalMaterial);
  mainSpire.position.y = 1.7;
  mainSpire.rotation.set(0.08, (seed * 1.3) % Math.PI, 0.05);
  mainSpire.castShadow = true;
  crystalGroup.add(mainSpire);

  const side1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.32, 2.2, 5), crystalMaterial);
  side1.position.set(-0.38, 1.0, 0.2);
  side1.rotation.set(0.18, 0.8, -0.22);
  side1.castShadow = true;
  crystalGroup.add(side1);

  const side2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.28, 1.8, 5), crystalMaterial);
  side2.position.set(0.35, 0.85, -0.25);
  side2.rotation.set(-0.15, -0.6, 0.25);
  side2.castShadow = true;
  crystalGroup.add(side2);

  return crystalGroup;
}

function createFrostRock(ctx: ThemeContext, position: THREE.Vector3, scale: number): THREE.Group {
  const rockGroup = new THREE.Group();
  rockGroup.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  rockGroup.scale.setScalar(scale);

  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(1.3, 0),
    new THREE.MeshStandardMaterial({ color: COLORS.snowRock, flatShading: true, roughness: 0.92 }),
  );
  rock.position.y = 0.5;
  rock.scale.set(1.35, 0.82, 1.15);
  rock.rotation.set(0.1, position.x * 0.07, 0.08);
  rock.castShadow = true;
  rockGroup.add(rock);

  const snowLayer = new THREE.Mesh(
    new THREE.DodecahedronGeometry(1.05, 0),
    new THREE.MeshStandardMaterial({ color: COLORS.snowWhite, flatShading: true, roughness: 0.88 }),
  );
  snowLayer.position.set(0, 0.95, 0);
  snowLayer.scale.set(1.22, 0.38, 1.05);
  snowLayer.castShadow = true;
  rockGroup.add(snowLayer);

  return rockGroup;
}

function createSnowman(ctx: ThemeContext, position: THREE.Vector3, scale: number): THREE.Group {
  const snowman = new THREE.Group();
  snowman.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  snowman.scale.setScalar(scale);

  const snowMaterial = new THREE.MeshStandardMaterial({ color: COLORS.snowWhite, roughness: 0.85 });
  const coalMaterial = new THREE.MeshStandardMaterial({ color: COLORS.coalBlack, roughness: 0.9 });
  const carrotMaterial = new THREE.MeshStandardMaterial({ color: COLORS.carrotOrange, roughness: 0.8 });
  const scarfMaterial = new THREE.MeshStandardMaterial({ color: COLORS.scarfRed, roughness: 0.85 });

  const base = new THREE.Mesh(new THREE.SphereGeometry(0.72, 8, 8), snowMaterial);
  base.position.y = 0.62;
  base.castShadow = true;
  snowman.add(base);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), snowMaterial);
  head.position.y = 1.55;
  head.castShadow = true;
  snowman.add(head);

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.11, 5, 8), scarfMaterial);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.25;
  scarf.castShadow = true;
  snowman.add(scarf);

  const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.42, 5), carrotMaterial);
  carrot.rotation.x = Math.PI / 2;
  carrot.position.set(0, 1.55, 0.52);
  carrot.castShadow = true;
  snowman.add(carrot);

  for (const x of [-0.16, 0.16]) {
    const eye = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), coalMaterial);
    eye.position.set(x, 1.68, 0.44);
    snowman.add(eye);
  }
  for (let i = 0; i < 3; i += 1) {
    const button = new THREE.Mesh(new THREE.IcosahedronGeometry(0.055, 0), coalMaterial);
    button.position.set(0, 0.88 - i * 0.22, 0.66 - i * 0.04);
    snowman.add(button);
  }
  return snowman;
}

function createIceLake(ctx: ThemeContext, position: THREE.Vector3): THREE.Group {
  const lake = new THREE.Group();
  lake.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);

  const ice = new THREE.Mesh(
    new THREE.CircleGeometry(5.8, 16),
    new THREE.MeshStandardMaterial({
      color: COLORS.snowLake,
      roughness: 0.12,
      metalness: 0.18,
      transparent: true,
      opacity: 0.88,
    }),
  );
  ice.rotation.x = -Math.PI / 2;
  ice.position.y = 0.03;
  lake.add(ice);

  for (let i = 0; i < 4; i += 1) {
    const angle = (i * Math.PI) / 2 + 0.35;
    const pineLocal = new THREE.Vector3(Math.cos(angle) * 5.6, 0, Math.sin(angle) * 5.6);
    const pineWorld = position.clone().add(pineLocal);
    if (ctx.isClearOfTrack(pineWorld, 8.5)) {
      const pine = createSnowPine(ctx, pineWorld, 1.0 + (i % 2) * 0.2);
      pine.position.sub(lake.position);
      lake.add(pine);
    }
  }
  return lake;
}

// --- 4. Atoll ---
export function buildAtollScenery(ctx: ThemeContext): THREE.Group {
  const group = new THREE.Group();
  const trackSamples = ctx.track.samples;
  const step = 8;

  for (let i = 0; i < trackSamples.length; i += step) {
    const sample = trackSamples[i];
    const side = (i / step) % 2 === 0 ? -1 : 1;
    const offset = 14 + (i % 5) * 2.8;
    const pos = sample.position.clone().addScaledVector(sample.lateral, side * offset);
    if (!ctx.isClearOfTrack(pos, 8.8)) continue;

    if ((i / step) % 3 === 0) {
      group.add(createBeachUmbrella(ctx, pos, 1.0 + (i % 3) * 0.15));
    } else {
      group.add(createPalmTree(ctx, pos, 0.95 + (i % 4) * 0.15));
    }
  }

  for (let i = 0; i < 28; i += 1) {
    const angle = i * 2.4;
    const radius = 22 + (i * 13) % 45;
    const pos = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    if (!ctx.isClearOfTrack(pos, 8.8)) continue;
    group.add(createSeashellRock(ctx, pos, 0.8 + (i % 3) * 0.25));
  }

  const basinCenter = new THREE.Vector3(8, 0, 4);
  if (ctx.isClearOfTrack(basinCenter, 15)) {
    group.add(createTropicalBasin(ctx, basinCenter));
  }
  return group;
}

function createPalmTree(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const tree = new THREE.Group();
  tree.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  tree.scale.setScalar(scale);

  const trunkMat = new THREE.MeshStandardMaterial({ color: COLORS.palmTrunk, roughness: 0.85, flatShading: true });
  const leafMat = new THREE.MeshStandardMaterial({ color: COLORS.atollPalmLeaf, roughness: 0.65, flatShading: true });
  const coconutMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.8 });

  let currY = 0;
  let currX = 0;
  const curveDir = (position.x * 13 + position.z * 7) % 6.28;
  for (let i = 0; i < 4; i += 1) {
    const segH = 1.25;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.32 - i * 0.04, 0.4 - i * 0.04, segH, 6), trunkMat);
    seg.position.set(currX, currY + segH / 2, 0);
    seg.rotation.z = Math.sin(curveDir) * 0.08 * (i + 1);
    seg.castShadow = true;
    tree.add(seg);
    currY += segH;
    currX += Math.sin(curveDir) * 0.25;
  }

  for (let i = 0; i < 3; i += 1) {
    const angle = (i * Math.PI * 2) / 3;
    const nut = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), coconutMat);
    nut.position.set(currX + Math.cos(angle) * 0.35, currY - 0.2, Math.sin(angle) * 0.35);
    nut.castShadow = true;
    tree.add(nut);
  }

  for (let i = 0; i < 7; i += 1) {
    const angle = (i * Math.PI * 2) / 7;
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.7, 3.2, 4), leafMat);
    frond.position.set(currX + Math.cos(angle) * 1.4, currY - 0.25, Math.sin(angle) * 1.4);
    frond.rotation.x = Math.PI / 2.3;
    frond.rotation.z = -angle;
    frond.scale.set(1, 1, 0.2);
    frond.castShadow = true;
    tree.add(frond);
  }
  return tree;
}

function createBeachUmbrella(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const umbrella = new THREE.Group();
  umbrella.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  umbrella.scale.setScalar(scale);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0xc49d68, roughness: 0.8 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: COLORS.atollUmbrella, roughness: 0.6, flatShading: true });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, flatShading: true });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.8, 6), woodMat);
  pole.position.y = 1.4;
  pole.rotation.z = 0.08;
  pole.castShadow = true;
  umbrella.add(pole);

  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.9, 0.7, 8), canopyMat);
  canopy.position.set(0.12, 2.75, 0);
  canopy.castShadow = true;
  umbrella.add(canopy);

  const chair = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.35, 1.8), whiteMat);
  chair.position.set(0.9, 0.18, 0.4);
  chair.rotation.y = 0.3;
  chair.castShadow = true;
  umbrella.add(chair);
  return umbrella;
}

function createSeashellRock(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const rockGroup = new THREE.Group();
  rockGroup.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  rockGroup.scale.setScalar(scale);

  const rockMat = new THREE.MeshStandardMaterial({ color: COLORS.atollReef, roughness: 0.9, flatShading: true });
  const starMat = new THREE.MeshStandardMaterial({ color: 0xeb5b5b, roughness: 0.7, flatShading: true });

  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), rockMat);
  rock.position.y = 0.45;
  rock.scale.set(1.4, 0.8, 1.1);
  rock.castShadow = true;
  rockGroup.add(rock);

  const star = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.1, 5), starMat);
  star.position.set(0.4, 1.0, 0.3);
  star.rotation.x = 0.4;
  rockGroup.add(star);
  return rockGroup;
}

function createTropicalBasin(ctx: ThemeContext, position: THREE.Vector3): THREE.Group {
  const basin = new THREE.Group();
  basin.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);

  const water = new THREE.Mesh(
    new THREE.CircleGeometry(6.4, 16),
    new THREE.MeshStandardMaterial({
      color: COLORS.atollWater,
      roughness: 0.1,
      metalness: 0.2,
      transparent: true,
      opacity: 0.88,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.03;
  basin.add(water);

  for (let i = 0; i < 4; i += 1) {
    const angle = (i * Math.PI) / 2 + 0.3;
    const palmLocal = new THREE.Vector3(Math.cos(angle) * 6.2, 0, Math.sin(angle) * 6.2);
    const palmWorld = position.clone().add(palmLocal);
    if (ctx.isClearOfTrack(palmWorld, 8.5)) {
      const palm = createPalmTree(ctx, palmWorld, 1.05 + (i % 2) * 0.15);
      palm.position.sub(basin.position);
      basin.add(palm);
    }
  }
  return basin;
}

// --- 5. Autumn ---
export function buildAutumnScenery(ctx: ThemeContext): THREE.Group {
  const group = new THREE.Group();
  const trackSamples = ctx.track.samples;
  const step = 7;

  for (let i = 0; i < trackSamples.length; i += step) {
    const sample = trackSamples[i];
    const side = (i / step) % 2 === 0 ? -1 : 1;
    const offset = 13 + (i % 4) * 2.6;
    const pos = sample.position.clone().addScaledVector(sample.lateral, side * offset);
    if (!ctx.isClearOfTrack(pos, 8.8)) continue;

    group.add(createMapleTree(ctx, pos, 0.95 + (i % 3) * 0.18, (i / step) % 3));
  }

  for (let i = 0; i < 26; i += 1) {
    const angle = i * 2.35;
    const radius = 24 + (i * 15) % 46;
    const pos = new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    if (!ctx.isClearOfTrack(pos, 9.0)) continue;

    if (i % 6 === 0) {
      group.add(createWindmill(ctx, pos, 1.1));
    } else if (i % 3 === 0) {
      group.add(createAutumnStoneLantern(ctx, pos, 0.95));
    } else {
      group.add(createMapleTree(ctx, pos, 1.1, i % 3));
    }
  }
  return group;
}

function createMapleTree(ctx: ThemeContext, position: THREE.Vector3, scale = 1, variant = 0): THREE.Group {
  const tree = new THREE.Group();
  tree.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  tree.scale.setScalar(scale);

  const trunkMat = new THREE.MeshStandardMaterial({ color: COLORS.mapleTrunk, roughness: 0.85, flatShading: true });
  const leafColor = variant === 0 ? COLORS.mapleRed : variant === 1 ? COLORS.mapleOrange : COLORS.mapleYellow;
  const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.72, flatShading: true });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 2.2, 6), trunkMat);
  trunk.position.y = 1.1;
  trunk.castShadow = true;
  tree.add(trunk);

  for (let i = 0; i < 3; i += 1) {
    const foliage = new THREE.Mesh(new THREE.ConeGeometry(1.8 - i * 0.4, 1.6, 6), leafMat);
    foliage.position.y = 2.2 + i * 1.05;
    foliage.rotation.y = i * 0.5;
    foliage.castShadow = true;
    tree.add(foliage);
  }
  return tree;
}

function createWindmill(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const windmill = new THREE.Group();
  windmill.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  windmill.scale.setScalar(scale);

  const bodyMat = new THREE.MeshStandardMaterial({ color: COLORS.windmillWood, roughness: 0.85, flatShading: true });
  const roofMat = new THREE.MeshStandardMaterial({ color: COLORS.mapleRed, roughness: 0.75, flatShading: true });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xf5f0dd, roughness: 0.7, flatShading: true });

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 6.2, 8), bodyMat);
  tower.position.y = 3.1;
  tower.castShadow = true;
  windmill.add(tower);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.8, 2.0, 8), roofMat);
  roof.position.y = 7.2;
  roof.castShadow = true;
  windmill.add(roof);

  // Rotating hub marked animated so batchStaticMeshes keeps it free to spin
  const rotor = new THREE.Group();
  rotor.userData.animated = true;
  rotor.position.set(0, 5.8, 1.45);
  const bladeGeo = new THREE.BoxGeometry(0.5, 3.4, 0.1);
  for (let i = 0; i < 4; i += 1) {
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.rotation.z = (i * Math.PI) / 2 + 0.4;
    blade.castShadow = true;
    rotor.add(blade);
  }
  windmill.add(rotor);
  ctx.registerAnimated((delta) => {
    rotor.rotation.z -= delta * 0.85;
  });

  return windmill;
}

function createAutumnStoneLantern(ctx: ThemeContext, position: THREE.Vector3, scale = 1): THREE.Group {
  const lantern = new THREE.Group();
  lantern.position.set(position.x, ctx.getTerrainHeight(position.x, position.z), position.z);
  lantern.scale.setScalar(scale);

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x827c76, roughness: 0.9, flatShading: true });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffb84d });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.4, 0.9), stoneMat);
  base.position.y = 0.2;
  lantern.add(base);

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 1.2, 6), stoneMat);
  pillar.position.y = 1.0;
  lantern.add(pillar);

  const chamber = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 0.65), stoneMat);
  chamber.position.y = 1.8;
  lantern.add(chamber);

  const light = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), glowMat);
  light.position.y = 1.8;
  lantern.add(light);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.55, 4), stoneMat);
  cap.position.y = 2.35;
  cap.rotation.y = Math.PI / 4;
  lantern.add(cap);
  return lantern;
}
