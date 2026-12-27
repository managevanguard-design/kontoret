import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, cyl } from "../engine/geometry";

export function createElevator(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "elevator";
  g.userData.interactive = "elevator";

  const frame = box(1.7, 2.5, 0.18, mats.walnut);
  frame.position.y = 1.25;
  g.add(frame);

  const doorMat = mats.brass.clone();
  doorMat.emissive = new THREE.Color(0xc8a165);
  doorMat.emissiveIntensity = 0.12;
  const doorL = box(0.72, 2.28, 0.06, doorMat, "elevator_door_L");
  doorL.position.set(-0.37, 1.2, 0.1);
  g.add(doorL);
  const doorR = box(0.72, 2.28, 0.06, doorMat, "elevator_door_R");
  doorR.position.set(0.37, 1.2, 0.1);
  g.add(doorR);

  const seam = box(0.02, 2.28, 0.07, mats.obsidian);
  seam.position.set(0, 1.2, 0.11);
  g.add(seam);

  const call = cyl(0.035, 0.035, 0.02, mats.brass, 16, "elevator_call");
  call.rotation.x = Math.PI / 2;
  call.position.set(0.98, 1.15, 0.12);
  g.add(call);

  return g;
}

export function setElevatorOpen(root: THREE.Group, open: boolean): void {
  const left = root.getObjectByName("elevator_door_L");
  const right = root.getObjectByName("elevator_door_R");
  if (left) left.position.x = open ? -0.78 : -0.37;
  if (right) right.position.x = open ? 0.78 : 0.37;
}
