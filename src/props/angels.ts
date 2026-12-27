import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, cyl, mesh } from "../engine/geometry";

export function createGuardianTrio(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "guardian_angels";
  for (let i = 0; i < 3; i++) {
    const man = createAngel(mats);
    man.position.set((i - 1) * 0.55, 0, 0);
    g.add(man);
  }
  g.visible = false;
  return g;
}

function createAngel(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.55, metalness: 0.08 });
  const shirt = new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.7 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xc4a48a, roughness: 0.65 });

  const legs = box(0.28, 0.82, 0.16, suit);
  legs.position.y = 0.41;
  g.add(legs);
  const torso = box(0.36, 0.58, 0.2, suit);
  torso.position.y = 1.1;
  g.add(torso);
  const collar = box(0.16, 0.08, 0.12, shirt);
  collar.position.set(0, 1.38, 0.04);
  g.add(collar);
  const head = mesh(new THREE.SphereGeometry(0.11, 14, 12), skin);
  head.position.y = 1.54;
  g.add(head);
  const glasses = box(0.18, 0.04, 0.04, mats.obsidian);
  glasses.position.set(0, 1.55, 0.1);
  g.add(glasses);
  const armL = cyl(0.045, 0.04, 0.52, suit, 8);
  armL.position.set(-0.22, 1.08, 0);
  g.add(armL);
  const armR = cyl(0.045, 0.04, 0.52, suit, 8);
  armR.position.set(0.22, 1.08, 0);
  g.add(armR);
  return g;
}
