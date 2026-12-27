import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { archShape, box, cyl, mesh } from "../engine/geometry";

export function createJukebox(mats: MaterialLibrary): THREE.Group {
  const g = new THREE.Group();
  g.name = "jukebox_lobby";

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x2a2420,
    roughness: 0.38,
    metalness: 0.42,
    envMapIntensity: 1.1,
  });

  const plinth = mesh(archShape(1.12, 0.28, 0.62), mats.obsidian);
  g.add(plinth);

  const brassBand = box(1.14, 0.03, 0.64, mats.brass);
  brassBand.position.y = 0.3;
  g.add(brassBand);

  const body = mesh(archShape(1.06, 1.18, 0.58), bodyMat);
  body.position.y = 0.32;
  g.add(body);

  const face = mesh(archShape(0.96, 1.08, 0.04), mats.walnut);
  face.position.set(0, 0.36, 0.3);
  g.add(face);

  const trim = mesh(archShape(1.1, 1.2, 0.035), mats.brass);
  trim.position.set(0, 0.32, 0.3);
  g.add(trim);

  const windowFrame = box(0.72, 0.58, 0.03, mats.brass);
  windowFrame.position.set(0, 1.12, 0.33);
  g.add(windowFrame);

  const glass = box(0.66, 0.52, 0.012, mats.glass);
  glass.position.set(0, 1.12, 0.345);
  glass.castShadow = false;
  g.add(glass);

  const glow = new THREE.Group();
  glow.name = "jukebox_glow";
  const tubeMat = new THREE.MeshStandardMaterial({
    color: 0xffc48a,
    emissive: 0xffb86b,
    emissiveIntensity: 3.6,
    roughness: 0.22,
    metalness: 0.05,
    transparent: true,
    opacity: 0.96,
  });
  for (let i = 0; i < 5; i++) {
    const tube = cyl(0.02, 0.02, 0.26, tubeMat, 12, `vacuum_tube_${i}`);
    tube.position.set(-0.22 + i * 0.11, 1.18, 0.26);
    tube.castShadow = false;
    glow.add(tube);
    const cap = cyl(0.024, 0.024, 0.022, mats.brass, 10);
    cap.position.set(-0.22 + i * 0.11, 1.32, 0.26);
    glow.add(cap);
  }
  g.add(glow);

  for (let i = 0; i < 2; i++) {
    const meter = cyl(0.06, 0.06, 0.02, mats.obsidian, 20);
    meter.rotation.x = Math.PI / 2;
    meter.position.set(-0.16 + i * 0.32, 0.92, 0.34);
    g.add(meter);
    const faceMeter = cyl(0.05, 0.05, 0.008, new THREE.MeshStandardMaterial({
      color: 0xf0e2c4,
      roughness: 0.4,
      emissive: 0xffb86b,
      emissiveIntensity: 0.45,
    }), 20);
    faceMeter.rotation.x = Math.PI / 2;
    faceMeter.position.set(-0.16 + i * 0.32, 0.92, 0.354);
    g.add(faceMeter);
  }

  const dialPanel = box(0.78, 0.14, 0.03, mats.obsidian);
  dialPanel.position.set(0, 0.58, 0.33);
  g.add(dialPanel);

  for (let i = 0; i < 3; i++) {
    const dial = cyl(0.042, 0.042, 0.03, mats.brass, 20, `jukebox_dial_${i + 1}`);
    dial.rotation.x = Math.PI / 2;
    dial.position.set(-0.22 + i * 0.22, 0.58, 0.36);
    g.add(dial);
  }

  const grille = box(0.78, 0.09, 0.02, mats.steel);
  grille.position.set(0, 0.42, 0.325);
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
      mat.emissiveIntensity = playing ? 2.2 + level * 3.4 : 2.4;
    }
  });
}
