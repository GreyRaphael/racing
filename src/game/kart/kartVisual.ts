import * as THREE from 'three';

export interface KartVisualPalette {
  body: THREE.Material;
  dark: THREE.Material;
  accent: THREE.Material;
  wheel: THREE.Material;
  light: THREE.Material;
  shadow: THREE.Material;
  shadowRadius: number;
  shadowSegments: number;
  shadowY: number;
  castShadow: boolean;
  includeExhaust?: boolean;
  includeShield?: boolean;
}

export interface ExhaustFlameRig {
  outerMeshes: THREE.Mesh[];
  innerMeshes: THREE.Mesh[];
  outerMaterial: THREE.MeshBasicMaterial;
  innerMaterial: THREE.MeshBasicMaterial;
}

export interface KartVisualParts {
  wheelMeshes: THREE.Mesh[];
  frontWheelGroup: THREE.Group;
  exhaust?: ExhaustFlameRig;
  shieldDome?: THREE.Mesh;
  shieldMaterial?: THREE.MeshStandardMaterial;
}

export function buildKartVisual(targetGroup: THREE.Group, palette: KartVisualPalette): KartVisualParts {
  const wheelMeshes: THREE.Mesh[] = [];
  const frontWheelGroup = new THREE.Group();

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(palette.shadowRadius, palette.shadowSegments),
    palette.shadow,
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = palette.shadowY;
  targetGroup.add(shadow);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.42, 2.2), palette.body);
  chassis.position.y = 0.42;
  chassis.castShadow = palette.castShadow;
  targetGroup.add(chassis);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.74, 0.96, 4), palette.body);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.46, -1.2);
  nose.scale.set(1, 0.46, 1);
  nose.castShadow = palette.castShadow;
  targetGroup.add(nose);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.52, 0.72), palette.dark);
  seat.position.set(0, 0.76, 0.28);
  seat.castShadow = palette.castShadow;
  targetGroup.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.13, 0.11), palette.accent);
  back.position.set(0, 1.04, 0.73);
  targetGroup.add(back);

  const steering = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 6, 10), palette.dark);
  steering.rotation.x = Math.PI / 2;
  steering.position.set(0, 0.96, -0.14);
  targetGroup.add(steering);

  frontWheelGroup.position.y = 0.27;
  targetGroup.add(frontWheelGroup);

  const frontWheelGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.18, 8);
  const rearWheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 8);
  for (const x of [-0.82, 0.82]) {
    const front = new THREE.Mesh(frontWheelGeo, palette.wheel);
    front.rotation.z = Math.PI / 2;
    front.position.set(x, 0, -0.75);
    front.castShadow = palette.castShadow;
    frontWheelGroup.add(front);
    wheelMeshes.push(front);

    const rear = new THREE.Mesh(rearWheelGeo, palette.wheel);
    rear.rotation.z = Math.PI / 2;
    rear.position.set(x, 0, 0.78);
    rear.castShadow = palette.castShadow;
    targetGroup.add(rear);
    wheelMeshes.push(rear);
  }

  const lightGeo = new THREE.SphereGeometry(0.13, 6, 4);
  for (const x of [-0.48, 0.48]) {
    const light = new THREE.Mesh(lightGeo, palette.light);
    light.position.set(x, 0.58, -1.65);
    targetGroup.add(light);
  }

  let exhaust: ExhaustFlameRig | undefined;
  if (palette.includeExhaust !== false) {
    const pipeGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.28, 6);
    const outerGeo = new THREE.ConeGeometry(0.14, 0.85, 6);
    outerGeo.translate(0, 0.85 / 2, 0);
    const innerGeo = new THREE.ConeGeometry(0.075, 0.52, 6);
    innerGeo.translate(0, 0.52 / 2, 0);

    const outerMaterial = new THREE.MeshBasicMaterial({
      color: 0xff7b1c,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerMaterial = new THREE.MeshBasicMaterial({
      color: 0xfff1a8,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const outerMeshes: THREE.Mesh[] = [];
    const innerMeshes: THREE.Mesh[] = [];

    for (const x of [-0.34, 0.34]) {
      const pipe = new THREE.Mesh(pipeGeo, palette.dark);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(x, 0.38, 1.12);
      pipe.castShadow = palette.castShadow;
      targetGroup.add(pipe);

      const outerFlame = new THREE.Mesh(outerGeo, outerMaterial);
      outerFlame.rotation.x = Math.PI / 2;
      outerFlame.position.set(x, 0.38, 1.24);
      outerFlame.visible = false;
      targetGroup.add(outerFlame);
      outerMeshes.push(outerFlame);

      const innerFlame = new THREE.Mesh(innerGeo, innerMaterial);
      innerFlame.rotation.x = Math.PI / 2;
      innerFlame.position.set(x, 0.38, 1.24);
      innerFlame.visible = false;
      targetGroup.add(innerFlame);
      innerMeshes.push(innerFlame);
    }

    exhaust = { outerMeshes, innerMeshes, outerMaterial, innerMaterial };
  }

  let shieldDome: THREE.Mesh | undefined;
  let shieldMaterial: THREE.MeshStandardMaterial | undefined;
  if (palette.includeShield !== false) {
    shieldMaterial = new THREE.MeshStandardMaterial({
      color: 0x3ef0c8,
      emissive: 0x16b898,
      emissiveIntensity: 0.7,
      transparent: true,
      opacity: 0.28,
      flatShading: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    shieldDome = new THREE.Mesh(new THREE.IcosahedronGeometry(1.52, 1), shieldMaterial);
    shieldDome.position.set(0, 0.58, 0.05);
    shieldDome.visible = false;
    targetGroup.add(shieldDome);
  }

  return { wheelMeshes, frontWheelGroup, exhaust, shieldDome, shieldMaterial };
}
