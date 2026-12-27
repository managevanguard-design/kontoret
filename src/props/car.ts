import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, cyl, roundedBox } from "../engine/geometry";

export function createSportsCoupe(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "garage_coupe";

  const paint = new THREE.MeshPhysicalMaterial({
    color: 0x16181c,
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0b1016,
    metalness: 0.2,
    roughness: 0.08,
    transmission: 0.35,
    transparent: true,
    opacity: 0.7,
  });

  const body = roundedBox(1.86, 0.42, 4.35, 0.12, paint);
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.42;
  g.add(body);

  const hood = roundedBox(1.72, 0.12, 1.35, 0.08, paint);
  hood.rotation.x = Math.PI / 2 + 0.08;
  hood.position.set(0, 0.62, 1.25);
  g.add(hood);

  const cabin = roundedBox(1.52, 0.38, 1.7, 0.1, paint);
  cabin.rotation.x = Math.PI / 2;
  cabin.position.set(0, 0.82, -0.15);
  g.add(cabin);

  const windshield = box(1.4, 0.36, 0.04, glass);
  windshield.position.set(0, 0.86, 0.62);
  windshield.rotation.x = -0.45;
  g.add(windshield);

  const rearGlass = box(1.32, 0.28, 0.04, glass);
  rearGlass.position.set(0, 0.86, -0.95);
  rearGlass.rotation.x = 0.4;
  g.add(rearGlass);

  const sideL = box(0.04, 0.28, 1.35, glass);
  sideL.position.set(-0.76, 0.84, -0.12);
  g.add(sideL);
  const sideR = box(0.04, 0.28, 1.35, glass);
  sideR.position.set(0.76, 0.84, -0.12);
  g.add(sideR);

  const splitter = box(1.7, 0.05, 0.18, mats.obsidian);
  splitter.position.set(0, 0.18, 2.12);
  g.add(splitter);

  const diffuser = box(1.55, 0.08, 0.16, mats.obsidian);
  diffuser.position.set(0, 0.2, -2.12);
  g.add(diffuser);

  const lampMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c20,
    emissive: 0xffe0b2,
    emissiveIntensity: 0.08,
    roughness: 0.2,
  });
  const hl = box(0.38, 0.08, 0.06, lampMat);
  hl.position.set(-0.58, 0.5, 2.16);
  g.add(hl);
  const hr = box(0.38, 0.08, 0.06, lampMat);
  hr.position.set(0.58, 0.5, 2.16);
  g.add(hr);

  const wheelXs = [-0.82, 0.82];
  const wheelZs = [1.28, -1.32];
  for (const x of wheelXs) {
    for (const z of wheelZs) {
      const tire = cyl(0.32, 0.32, 0.22, mats.rubber, 20);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(x, 0.32, z);
      g.add(tire);
      const rim = cyl(0.2, 0.2, 0.23, mats.steel, 16);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(x, 0.32, z);
      g.add(rim);
    }
  }

  const mirrorL = box(0.16, 0.06, 0.08, paint);
  mirrorL.position.set(-0.92, 0.78, 0.45);
  g.add(mirrorL);
  const mirrorR = box(0.16, 0.06, 0.08, paint);
  mirrorR.position.set(0.92, 0.78, 0.45);
  g.add(mirrorR);

  return g;
}
