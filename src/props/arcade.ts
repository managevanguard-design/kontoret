import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, cyl, mesh, roundedBox } from "../engine/geometry";

export function createArcade(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "arcade_night_ferry";
  g.userData.interactive = "arcade";

  const body = roundedBox(0.68, 1.62, 0.7, 0.02, mats.obsidian);
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.84;
  g.add(body);

  const sideL = box(0.03, 1.7, 0.74, mats.walnut, "arcade_walnut_side_L");
  sideL.position.set(-0.35, 0.85, 0);
  g.add(sideL);
  const sideR = box(0.03, 1.7, 0.74, mats.walnut, "arcade_walnut_side_R");
  sideR.position.set(0.35, 0.85, 0);
  g.add(sideR);

  const hood = box(0.7, 0.22, 0.62, mats.obsidian, "arcade_marquee_hood");
  hood.position.set(0, 1.68, 0.02);
  g.add(hood);

  const marquee = box(0.5, 0.08, 0.02, new THREE.MeshStandardMaterial({
    color: 0xc8a165,
    emissive: 0xc8a165,
    emissiveIntensity: 0.35,
    metalness: 0.8,
    roughness: 0.35,
  }));
  marquee.position.set(0, 1.68, 0.34);
  g.add(marquee);

  const screen = box(0.5, 0.38, 0.02, new THREE.MeshStandardMaterial({
    color: 0x1a1208,
    emissive: 0xc8a165,
    emissiveIntensity: 0.7,
    roughness: 0.25,
  }), "arcade_screen");
  screen.position.set(0, 1.28, 0.28);
  screen.rotation.x = -0.18;
  g.add(screen);

  const deck = box(0.64, 0.08, 0.28, mats.obsidian, "arcade_control_deck");
  deck.position.set(0, 0.96, 0.28);
  deck.rotation.x = -0.2;
  g.add(deck);

  const stick = cyl(0.012, 0.012, 0.08, mats.steel, 10);
  stick.position.set(-0.16, 1.04, 0.3);
  g.add(stick);
  const ball = mesh(new THREE.SphereGeometry(0.028, 12, 10), mats.brass);
  ball.position.set(-0.16, 1.09, 0.3);
  g.add(ball);

  for (let i = 0; i < 3; i++) {
    const btn = cyl(0.018, 0.018, 0.016, mats.brass, 12);
    btn.position.set(0.04 + i * 0.07, 1.02, 0.32);
    g.add(btn);
  }

  const coin = box(0.16, 0.22, 0.02, mats.steel);
  coin.position.set(0, 0.55, 0.36);
  g.add(coin);

  return g;
}
