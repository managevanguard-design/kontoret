import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, cyl, mesh } from "../engine/geometry";

export function createArchitectLamp(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "lamp_architect_desk";

  const base = cyl(0.09, 0.1, 0.022, mats.obsidian, 28);
  base.position.y = 0.011;
  g.add(base);

  const stem = cyl(0.012, 0.012, 0.28, mats.brass, 12);
  stem.position.set(0, 0.16, -0.02);
  g.add(stem);

  const joint1 = mesh(new THREE.SphereGeometry(0.018, 12, 10), mats.brass);
  joint1.position.set(0, 0.31, -0.02);
  g.add(joint1);

  const arm = box(0.016, 0.016, 0.26, mats.steel);
  arm.position.set(0, 0.4, 0.1);
  arm.rotation.x = -0.55;
  g.add(arm);

  const joint2 = mesh(new THREE.SphereGeometry(0.016, 12, 10), mats.brass);
  joint2.position.set(0, 0.48, 0.2);
  g.add(joint2);

  const shade = mesh(new THREE.ConeGeometry(0.085, 0.12, 24, 1, true), mats.obsidian);
  shade.position.set(0, 0.44, 0.26);
  shade.rotation.x = Math.PI + 0.55;
  g.add(shade);

  const bulb = mesh(new THREE.SphereGeometry(0.028, 12, 10), new THREE.MeshStandardMaterial({
    color: 0xffe0b2,
    emissive: 0xffb86b,
    emissiveIntensity: 2.2,
    roughness: 0.3,
  }), { name: "lamp_bulb_emissive", cast: false });
  bulb.position.set(0, 0.4, 0.26);
  g.add(bulb);

  return g;
}
