import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, cyl } from "../engine/geometry";

export function createElevator(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "elevator";
  g.userData.interactive = "elevator";

  const surround = box(2.15, 2.7, 0.22, mats.walnut);
  surround.position.y = 1.35;
  g.add(surround);

  for (let i = 0; i < 9; i++) {
    const slat = box(0.06, 2.55, 0.04, mats.walnut);
    slat.position.set(-0.98 + i * 0.245, 1.32, 0.13);
    g.add(slat);
  }

  const brassL = box(0.08, 2.42, 0.08, mats.brass);
  brassL.position.set(-0.82, 1.22, 0.16);
  g.add(brassL);
  const brassR = box(0.08, 2.42, 0.08, mats.brass);
  brassR.position.set(0.82, 1.22, 0.16);
  g.add(brassR);
  const brassTop = box(1.72, 0.08, 0.08, mats.brass);
  brassTop.position.set(0, 2.42, 0.16);
  g.add(brassTop);

  const doorMat = mats.brass.clone();
  doorMat.emissive = new THREE.Color(0xc8a165);
  doorMat.emissiveIntensity = 0.08;
  doorMat.envMapIntensity = 1.2;
  const doorL = box(0.72, 2.28, 0.06, doorMat, "elevator_door_L");
  doorL.position.set(-0.37, 1.2, 0.18);
  g.add(doorL);
  const doorR = box(0.72, 2.28, 0.06, doorMat, "elevator_door_R");
  doorR.position.set(0.37, 1.2, 0.18);
  g.add(doorR);

  const seam = box(0.02, 2.28, 0.07, mats.obsidian);
  seam.position.set(0, 1.2, 0.2);
  g.add(seam);

  const call = cyl(0.035, 0.035, 0.02, mats.brass, 16, "elevator_call");
  call.rotation.x = Math.PI / 2;
  call.position.set(1.02, 1.15, 0.2);
  g.add(call);

  const threshold = box(1.7, 0.025, 0.18, new THREE.MeshStandardMaterial({
    color: 0xffb86b,
    emissive: 0xffb86b,
    emissiveIntensity: 1.6,
  }));
  threshold.position.set(0, 0.02, 0.28);
  g.add(threshold);

  return g;
}

export function setElevatorOpen(root: THREE.Group, open: boolean): void {
  const left = root.getObjectByName("elevator_door_L");
  const right = root.getObjectByName("elevator_door_R");
  if (left) left.position.x = open ? -0.78 : -0.37;
  if (right) right.position.x = open ? 0.78 : 0.37;
}
