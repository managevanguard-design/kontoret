import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { cyl, mesh, roundedBox } from "../engine/geometry";

const ring = (pts: number[][], mat: THREE.Material) => mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(60), 96), mat);

/** The round leather island of the concept render. One piece: base, seat and a low back that grows out of the seat */
export function createRoundSofa(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const leather = mats.leather.clone(); leather.side = THREE.DoubleSide;
  const back = leather.clone(); for (const k of ["map", "normalMap", "roughnessMap"] as const) { back[k] = leather[k]!.clone(); back[k]!.repeat.set(5, 0.8); }
  const foot = cyl(1.12, 1.12, 0.07, mats.obsidian, 72); foot.position.y = 0.035; g.add(foot);
  g.add(ring([[0, 0.07], [1.1, 0.07], [1.2, 0.11], [1.21, 0.19], [1.17, 0.245], [1.1, 0.25]], leather));
  g.add(ring([[1.08, 0.25], [1.2, 0.27], [1.235, 0.345], [1.19, 0.43], [1.06, 0.462], [0.8, 0.462], [0.5, 0.455]], leather));
  g.add(ring([[0.66, 0.44], [0.635, 0.56], [0.6, 0.7], [0.55, 0.77], [0.48, 0.775], [0.43, 0.73], [0.41, 0.66], [0, 0.65]], back));
  return g;
}

/** Low dark-wood table, about the size of the one in Grok's pack */
export function createCoffeeTable(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group(), top = cyl(0.45, 0.45, 0.04, mats.walnut, 64), foot = cyl(0.2, 0.26, 0.31, mats.obsidian, 48);
  top.position.y = 0.34; foot.position.y = 0.16; g.add(top, foot);
  const book = roundedBox(0.24, 0.03, 0.17, 0.003, mats.charcoal); book.position.set(0.08, 0.376, 0.05); book.rotation.y = 0.4; g.add(book);
  return g;
}
