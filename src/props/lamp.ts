import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { cyl, mesh } from "../engine/geometry";

/** Jointed desk lamp. The head points to +x and shines down on the desk. */
export function createArchitectLamp(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const base = cyl(0.085, 0.092, 0.024, mats.obsidian, 36); base.position.y = 0.012; g.add(base);
  const pts = [new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(-0.09, 0.27, 0), new THREE.Vector3(0.1, 0.47, 0)];
  for (let i = 0; i < 2; i++) {
    const a = pts[i], b = pts[i + 1], rod = cyl(0.008, 0.008, a.distanceTo(b), mats.brass, 12);
    rod.position.copy(a).add(b).multiplyScalar(0.5); rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(rod);
    const j = mesh(new THREE.SphereGeometry(0.017, 16, 12), mats.brass); j.position.copy(b); g.add(j);
  }
  const head = new THREE.Group(); head.position.copy(pts[2]); head.rotation.z = 0.5;
  const shade = mesh(new THREE.LatheGeometry([[0.018, 0.02], [0.03, 0.0], [0.05, -0.02], [0.078, -0.07], [0.086, -0.1], [0.083, -0.1], [0.073, -0.068], [0.045, -0.022]].map(([x, y]) => new THREE.Vector2(x, y)), 36), shadeMat);
  const bulb = mesh(new THREE.SphereGeometry(0.036, 18, 14), new THREE.MeshStandardMaterial({ color: 0xffe0b2, emissive: 0xffb86b, emissiveIntensity: 0 }), { name: "lamp_bulb_emissive", cast: false, receive: false });
  bulb.position.y = -0.066; head.add(shade, bulb); g.add(head);
  return g;
}
const shadeMat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.35, metalness: 0.5, side: THREE.DoubleSide });
