import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { cyl, mesh } from "../engine/geometry";

export function createRoundSofa(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "sofa_round_lobby";

  const plinth = cyl(0.98, 1.02, 0.08, mats.obsidian, 48);
  plinth.position.y = 0.04;
  g.add(plinth);

  const seat = mesh(new THREE.TorusGeometry(0.72, 0.28, 18, 48), mats.leather);
  seat.rotation.x = Math.PI / 2;
  seat.position.y = 0.34;
  seat.scale.set(1, 1, 0.72);
  g.add(seat);

  const cushion = mesh(new THREE.TorusGeometry(0.7, 0.2, 16, 48), mats.leather);
  cushion.rotation.x = Math.PI / 2;
  cushion.position.y = 0.46;
  cushion.scale.set(1, 1, 0.55);
  g.add(cushion);

  const bolster = mesh(new THREE.TorusGeometry(0.78, 0.11, 14, 48), mats.leather);
  bolster.rotation.x = Math.PI / 2;
  bolster.position.y = 0.52;
  g.add(bolster);

  const back = cyl(0.42, 0.46, 0.38, mats.leather, 32);
  back.position.y = 0.62;
  g.add(back);

  const backTop = mesh(new THREE.SphereGeometry(0.42, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), mats.leather);
  backTop.position.y = 0.8;
  g.add(backTop);

  return g;
}
