import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, cyl, mesh } from "../engine/geometry";

export function createArchitectLamp(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "lamp_architect_desk";

  const base = cyl(0.11, 0.12, 0.028, mats.obsidian, 28);
  base.position.y = 0.014;
  g.add(base);

  const stem = cyl(0.014, 0.014, 0.32, mats.brass, 12);
  stem.position.set(0, 0.18, -0.02);
  g.add(stem);

  const joint1 = mesh(new THREE.SphereGeometry(0.02, 12, 10), mats.brass);
  joint1.position.set(0, 0.35, -0.02);
  g.add(joint1);

  const arm = box(0.018, 0.018, 0.3, mats.obsidian);
  arm.position.set(0, 0.44, 0.12);
  arm.rotation.x = -0.55;
  g.add(arm);

  const joint2 = mesh(new THREE.SphereGeometry(0.018, 12, 10), mats.brass);
  joint2.position.set(0, 0.52, 0.24);
  g.add(joint2);

  const shade = mesh(new THREE.ConeGeometry(0.1, 0.14, 24, 1, true), mats.obsidian);
  shade.position.set(0, 0.47, 0.3);
  shade.rotation.x = Math.PI + 0.55;
  g.add(shade);

  const inner = mesh(new THREE.ConeGeometry(0.092, 0.12, 24, 1, true), new THREE.MeshStandardMaterial({
    color: 0xffe0b2,
    emissive: 0xffb86b,
    emissiveIntensity: 0.55,
    side: THREE.BackSide,
    roughness: 0.4,
  }), { cast: false });
  inner.position.copy(shade.position);
  inner.rotation.copy(shade.rotation);
  g.add(inner);

  const bulb = mesh(new THREE.SphereGeometry(0.03, 12, 10), new THREE.MeshStandardMaterial({
    color: 0xffe0b2,
    emissive: 0xffb86b,
    emissiveIntensity: 1.35,
    roughness: 0.3,
  }), { name: "lamp_bulb_emissive", cast: false });
  bulb.position.set(0, 0.42, 0.3);
  g.add(bulb);

  return g;
}
