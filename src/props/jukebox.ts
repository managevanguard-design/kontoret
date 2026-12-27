import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { archShape, box, cyl, mesh } from "../engine/geometry";

export function createJukebox(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "jukebox_lobby";

  const plinth = mesh(archShape(0.96, 0.22, 0.58), mats.obsidian);
  plinth.position.y = 0;
  g.add(plinth);

  const brassBand = box(0.98, 0.028, 0.6, mats.brass);
  brassBand.position.y = 0.24;
  g.add(brassBand);

  const body = mesh(archShape(0.92, 0.92, 0.54), mats.walnut);
  body.position.y = 0.26;
  g.add(body);

  const trim = mesh(archShape(0.96, 0.94, 0.04), mats.brass);
  trim.position.set(0, 0.26, 0.27);
  g.add(trim);

  const inner = mesh(archShape(0.84, 0.86, 0.02), mats.walnut);
  inner.position.set(0, 0.3, 0.275);
  g.add(inner);

  const windowFrame = box(0.62, 0.52, 0.03, mats.brass);
  windowFrame.position.set(0, 0.92, 0.29);
  g.add(windowFrame);

  const glass = box(0.56, 0.46, 0.012, mats.glass);
  glass.position.set(0, 0.92, 0.305);
  glass.castShadow = false;
  g.add(glass);

  const glow = new THREE.Group();
  glow.name = "jukebox_glow";
  const tubeMat = new THREE.MeshStandardMaterial({
    color: 0xffc48a,
    emissive: 0xffb86b,
    emissiveIntensity: 3.2,
    roughness: 0.25,
    metalness: 0.05,
    transparent: true,
    opacity: 0.95,
  });
  for (let i = 0; i < 5; i++) {
    const tube = cyl(0.018, 0.018, 0.22, tubeMat, 12, `vacuum_tube_${i}`);
    tube.position.set(-0.2 + i * 0.1, 1.02, 0.22);
    tube.castShadow = false;
    glow.add(tube);
    const cap = cyl(0.022, 0.022, 0.02, mats.brass, 10);
    cap.position.set(-0.2 + i * 0.1, 1.14, 0.22);
    glow.add(cap);
  }
  g.add(glow);

  for (let i = 0; i < 2; i++) {
    const meter = cyl(0.055, 0.055, 0.02, mats.obsidian, 20);
    meter.rotation.x = Math.PI / 2;
    meter.position.set(-0.14 + i * 0.28, 0.78, 0.3);
    g.add(meter);
    const face = cyl(0.046, 0.046, 0.008, new THREE.MeshStandardMaterial({
      color: 0xf0e2c4,
      roughness: 0.4,
      emissive: 0xffb86b,
      emissiveIntensity: 0.25,
    }), 20);
    face.rotation.x = Math.PI / 2;
    face.position.set(-0.14 + i * 0.28, 0.78, 0.314);
    g.add(face);
  }

  const dialPanel = box(0.7, 0.12, 0.03, mats.obsidian);
  dialPanel.position.set(0, 0.48, 0.29);
  g.add(dialPanel);

  for (let i = 0; i < 3; i++) {
    const dial = cyl(0.038, 0.038, 0.028, mats.brass, 20, `jukebox_dial_${i + 1}`);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(-0.2 + i * 0.2, 0.48, 0.32);
    g.add(dial);
  }

  const grille = box(0.7, 0.08, 0.02, mats.steel);
  grille.position.set(0, 0.34, 0.285);
  g.add(grille);

  g.userData.interactive = "music_player";
  g.userData.glow = glow;
  return g;
}

export function pulseJukebox(root: THREE.Group, level: number, playing: boolean): void {
  const glow = root.getObjectByName("jukebox_glow");
  if (!glow) return;
  glow.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    if (mat.emissiveIntensity !== undefined && m.name.startsWith("vacuum_tube")) {
      mat.emissiveIntensity = playing ? 1.6 + level * 3.2 : 1.8;
    }
  });
}
