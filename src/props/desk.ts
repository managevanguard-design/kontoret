import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, curvedScreen, cyl, mesh, roundedBox } from "../engine/geometry";

export function createWorkstation(mats: MaterialLibrary, deskId: string): THREE.Group {
  const g = new THREE.Group();
  g.name = `desk_${deskId}`;
  g.userData.deskId = deskId;
  g.userData.interactive = "desk";

  const top = roundedBox(1.62, 0.045, 0.78, 0.012, mats.walnut, "desk_top");
  top.rotation.x = Math.PI / 2;
  top.position.y = 0.74;
  g.add(top);

  const legMat = mats.steel;
  const legPositions: Array<[number, number]> = [
    [-0.74, -0.32],
    [-0.74, 0.32],
    [0.74, -0.32],
    [0.74, 0.32],
  ];
  for (const [x, z] of legPositions) {
    const leg = box(0.04, 0.72, 0.04, legMat);
    leg.position.set(x, 0.36, z);
    g.add(leg);
  }
  const footL = box(0.04, 0.03, 0.7, legMat);
  footL.position.set(-0.74, 0.02, 0);
  g.add(footL);
  const footR = box(0.04, 0.03, 0.7, legMat);
  footR.position.set(0.74, 0.02, 0);
  g.add(footR);

  const pad = box(0.78, 0.006, 0.36, mats.wool, "desk_mat");
  pad.position.set(-0.05, 0.766, 0.12);
  g.add(pad);

  const keyboard = roundedBox(0.36, 0.018, 0.13, 0.004, mats.obsidian, "keyboard");
  keyboard.rotation.x = Math.PI / 2;
  keyboard.position.set(-0.08, 0.778, 0.14);
  g.add(keyboard);

  const mouse = mesh(new THREE.SphereGeometry(0.032, 12, 10), mats.obsidian, { name: "mouse" });
  mouse.scale.set(1, 0.45, 1.35);
  mouse.position.set(0.22, 0.78, 0.16);
  g.add(mouse);

  const arm = cyl(0.018, 0.022, 0.28, mats.steel, 12);
  arm.position.set(0.08, 0.9, -0.22);
  g.add(arm);
  const joint = mesh(new THREE.SphereGeometry(0.024, 12, 10), mats.steel);
  joint.position.set(0.08, 1.04, -0.22);
  g.add(joint);
  const boom = box(0.02, 0.02, 0.18, mats.steel);
  boom.position.set(0.08, 1.08, -0.14);
  g.add(boom);

  const bezel = box(0.86, 0.38, 0.03, mats.obsidian, "monitor_main_bezel");
  bezel.position.set(0.08, 1.12, -0.08);
  g.add(bezel);

  const screenMain = mesh(curvedScreen(0.8, 0.34, 1.35), mats.screen.clone(), {
    name: "screen_main",
    cast: false,
  });
  screenMain.position.set(0.08, 1.12, 0.02);
  g.add(screenMain);

  const sideArm = box(0.22, 0.02, 0.02, mats.steel);
  sideArm.position.set(-0.42, 1.1, -0.16);
  g.add(sideArm);

  const sideBezel = box(0.28, 0.5, 0.025, mats.obsidian, "monitor_side_bezel");
  sideBezel.position.set(-0.58, 1.12, -0.12);
  sideBezel.rotation.y = 0.28;
  g.add(sideBezel);

  const screenSide = box(0.25, 0.46, 0.008, mats.screen.clone(), "screen_side");
  screenSide.position.set(-0.575, 1.12, -0.105);
  screenSide.rotation.y = 0.28;
  g.add(screenSide);

  const pc = roundedBox(0.2, 0.28, 0.34, 0.01, mats.obsidian, "sff_pc_tower");
  pc.rotation.x = Math.PI / 2;
  pc.position.set(0.62, 0.9, -0.08);
  g.add(pc);

  const vent = box(0.16, 0.18, 0.01, mats.steel);
  vent.position.set(0.62, 0.92, 0.1);
  g.add(vent);

  const led = box(0.14, 0.008, 0.01, new THREE.MeshStandardMaterial({
    color: 0xffb86b,
    emissive: 0xffb86b,
    emissiveIntensity: 1.6,
  }), "pc_led_amber");
  led.position.set(0.62, 0.78, 0.1);
  g.add(led);

  const chair = createChair(mats);
  chair.position.set(0, 0, 0.62);
  g.add(chair);

  return g;
}

function createChair(mats: MaterialLibrary): THREE.Group {
  const c = new THREE.Group();
  c.name = "desk_chair";

  const seat = roundedBox(0.46, 0.07, 0.44, 0.03, mats.leather);
  seat.rotation.x = Math.PI / 2;
  seat.position.y = 0.46;
  c.add(seat);

  const back = roundedBox(0.42, 0.52, 0.07, 0.03, mats.leather);
  back.position.set(0, 0.78, 0.2);
  c.add(back);

  const head = roundedBox(0.28, 0.14, 0.08, 0.03, mats.leather);
  head.position.set(0, 1.1, 0.2);
  c.add(head);

  const post = cyl(0.025, 0.03, 0.28, mats.steel, 12);
  post.position.y = 0.28;
  c.add(post);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = box(0.22, 0.02, 0.03, mats.steel);
    spoke.position.set(Math.sin(a) * 0.12, 0.12, Math.cos(a) * 0.12);
    spoke.rotation.y = a;
    c.add(spoke);
    const wheel = cyl(0.025, 0.025, 0.02, mats.rubber, 10);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(Math.sin(a) * 0.24, 0.025, Math.cos(a) * 0.24);
    c.add(wheel);
  }

  const armL = box(0.04, 0.03, 0.22, mats.charcoal);
  armL.position.set(-0.26, 0.62, 0.02);
  c.add(armL);
  const armR = box(0.04, 0.03, 0.22, mats.charcoal);
  armR.position.set(0.26, 0.62, 0.02);
  c.add(armR);

  return c;
}

export function setDeskLampState(desk: THREE.Group, lamp: THREE.Group, status: "working" | "waiting" | "paused"): void {
  const lit = status !== "paused";
  const bulb = lamp.getObjectByName("lamp_bulb_emissive") as THREE.Mesh | undefined;
  if (bulb && bulb.material instanceof THREE.MeshStandardMaterial) {
    bulb.material.emissiveIntensity = lit ? (status === "waiting" ? 2.6 : 2.2) : 0;
    bulb.material.emissive = new THREE.Color(status === "waiting" ? 0xf59e0b : 0xffb86b);
  }
  const led = desk.getObjectByName("pc_led_amber") as THREE.Mesh | undefined;
  if (led && led.material instanceof THREE.MeshStandardMaterial) {
    led.material.emissiveIntensity = lit ? 1.6 : 0.05;
  }
  const screen = desk.getObjectByName("screen_main") as THREE.Mesh | undefined;
  if (screen && screen.material instanceof THREE.MeshStandardMaterial) {
    screen.material.emissiveIntensity = lit ? 0.55 : 0.04;
  }
}
