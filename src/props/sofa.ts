import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { cyl, mesh } from "../engine/geometry";

export function createRoundSofa(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "sofa_round_lobby";

  const boucle = mats.leather.clone();
  boucle.color = new THREE.Color(0x6a3c28);
  boucle.roughness = 0.62;
  boucle.sheen = 0.9;
  boucle.sheenColor = new THREE.Color(0xb07448);

  const plinth = cyl(1.22, 1.26, 0.08, mats.obsidian, 48);
  plinth.position.y = 0.04;
  g.add(plinth);

  const seat = mesh(new THREE.CylinderGeometry(1.16, 1.18, 0.22, 48), boucle);
  seat.position.y = 0.23;
  g.add(seat);

  const cushion = mesh(new THREE.CylinderGeometry(0.88, 0.9, 0.1, 40), boucle);
  cushion.position.y = 0.38;
  g.add(cushion);

  const back = mesh(
    new THREE.CylinderGeometry(1.02, 1.06, 0.42, 36, 1, false, Math.PI * 0.62, Math.PI * 0.92),
    boucle,
  );
  back.position.set(0, 0.52, 0);
  g.add(back);

  const backCap = mesh(
    new THREE.CylinderGeometry(1.02, 1.02, 0.08, 36, 1, false, Math.PI * 0.62, Math.PI * 0.92),
    boucle,
  );
  backCap.position.set(0, 0.74, 0);
  g.add(backCap);

  return g;
}

export function createLoungeRug(): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#3a2c24";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2200; i++) {
    const v = 42 + Math.random() * 36;
    ctx.fillStyle = `rgba(${v + 22},${v + 10},${v},0.4)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(2.05, 48),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0, envMapIntensity: 0.45 }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.y = 0.012;
  rug.receiveShadow = true;
  rug.name = "lounge_rug";
  return rug;
}

export function createCoffeeTable(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "coffee_table";
  const top = cyl(0.46, 0.46, 0.05, new THREE.MeshStandardMaterial({
    color: 0x4a4e54,
    roughness: 0.34,
    metalness: 0.22,
    envMapIntensity: 1.05,
  }), 32);
  top.position.y = 0.34;
  g.add(top);
  const stem = cyl(0.06, 0.08, 0.3, mats.obsidian, 16);
  stem.position.y = 0.17;
  g.add(stem);
  const accent = cyl(0.045, 0.045, 0.07, new THREE.MeshStandardMaterial({
    color: 0xffb86b,
    emissive: 0xffb86b,
    emissiveIntensity: 1.6,
  }), 12);
  accent.position.set(0.12, 0.4, 0.04);
  g.add(accent);
  return g;
}
