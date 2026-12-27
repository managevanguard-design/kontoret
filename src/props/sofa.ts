import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { cyl, mesh, roundedBox } from "../engine/geometry";

const ring = (pts: number[][], mat: THREE.Material) => mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(60), 96), mat);

/** The round leather island of the concept render, in one piece: base, seat and a low back that grows out of the seat */
export function createRoundSofa(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  const leather = mats.leather.clone(); leather.side = THREE.DoubleSide;
  const foot = cyl(1.12, 1.12, 0.07, mats.obsidian, 72); foot.position.y = 0.035; g.add(foot);
  g.add(ring([[0, 0.07], [1.1, 0.07], [1.2, 0.11], [1.21, 0.19], [1.17, 0.245], [1.1, 0.25]], leather));
  g.add(ring([[1.08, 0.25], [1.2, 0.27], [1.235, 0.345], [1.19, 0.43], [1.06, 0.462], [0.8, 0.462], [0.5, 0.455]], leather));
  g.add(ring([[0.66, 0.44], [0.635, 0.56], [0.6, 0.7], [0.55, 0.77], [0.48, 0.775], [0.43, 0.73], [0.41, 0.66], [0, 0.65]], leather));
  const seam = new THREE.MeshStandardMaterial({ color: 0x0c0a08, roughness: 0.8 });
  for (let i = 0; i < 6; i++) { // stitched seams
    const a = (i / 6) * Math.PI * 2 + 0.4, at = (r: number, y: number) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(1.2, 0.27), at(1.236, 0.345), at(1.19, 0.432), at(1.05, 0.464), at(0.67, 0.462)]), 24, 0.0045, 6), seam, { cast: false }));
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0.662, 0.46), at(0.636, 0.56), at(0.601, 0.7), at(0.55, 0.772), at(0.48, 0.777)]), 20, 0.0045, 6), seam, { cast: false }));
  }
  return g;
}

/** Low dark-wood table, about the size of the one in Grok's pack */
export function createCoffeeTable(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group(), top = cyl(0.45, 0.45, 0.04, mats.walnut, 64), foot = cyl(0.2, 0.26, 0.31, mats.obsidian, 48);
  top.position.y = 0.34; foot.position.y = 0.16; g.add(top, foot);
  const book = roundedBox(0.24, 0.03, 0.17, 0.003, mats.charcoal); book.position.set(0.08, 0.376, 0.05); book.rotation.y = 0.4; g.add(book);
  return g;
}
