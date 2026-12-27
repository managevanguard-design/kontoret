import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, cyl, mesh, roundedBox } from "../engine/geometry";

export function createWorkstation(mats: MaterialLibrary, deskId: string): THREE.Group {
  const g = new THREE.Group();
  g.name = `desk_${deskId}`;
  g.userData.deskId = deskId;
  g.userData.interactive = "desk";

  const top = roundedBox(1.68, 0.05, 0.82, 0.012, mats.walnut, "desk_top");
  top.position.y = 0.745;
  g.add(top);

  const apron = box(1.58, 0.06, 0.74, mats.walnut);
  apron.position.y = 0.7;
  g.add(apron);

  const frame = mats.obsidian;
  const legL = box(0.05, 0.7, 0.72, frame);
  legL.position.set(-0.78, 0.35, 0);
  g.add(legL);
  const legR = box(0.05, 0.7, 0.72, frame);
  legR.position.set(0.78, 0.35, 0);
  g.add(legR);
  const stretcher = box(1.5, 0.04, 0.04, frame);
  stretcher.position.set(0, 0.12, -0.3);
  g.add(stretcher);

  const pad = box(0.82, 0.006, 0.38, mats.wool, "desk_mat");
  pad.position.set(-0.04, 0.774, 0.12);
  g.add(pad);

  const keyboard = roundedBox(0.38, 0.018, 0.14, 0.004, mats.obsidian, "keyboard");
  keyboard.position.set(-0.08, 0.786, 0.14);
  g.add(keyboard);

  const mouse = mesh(new THREE.SphereGeometry(0.032, 12, 10), mats.obsidian, { name: "mouse" });
  mouse.scale.set(1, 0.45, 1.35);
  mouse.position.set(0.24, 0.788, 0.16);
  g.add(mouse);

  const arm = cyl(0.02, 0.024, 0.3, mats.steel, 12);
  arm.position.set(0.1, 0.92, -0.24);
  g.add(arm);
  const joint = mesh(new THREE.SphereGeometry(0.026, 12, 10), mats.steel);
  joint.position.set(0.1, 1.07, -0.24);
  g.add(joint);
  const boom = box(0.022, 0.022, 0.2, mats.steel);
  boom.position.set(0.1, 1.1, -0.15);
  g.add(boom);

  const bezel = box(0.9, 0.4, 0.03, mats.obsidian, "monitor_main_bezel");
  bezel.position.set(0.1, 1.14, -0.08);
  g.add(bezel);

  const screenMain = mesh(new THREE.PlaneGeometry(0.84, 0.36), mats.screen.clone(), {
    name: "screen_main",
    cast: false,
  });
  screenMain.position.set(0.1, 1.14, -0.06);
  g.add(screenMain);

  const sideArm = box(0.24, 0.02, 0.02, mats.steel);
  sideArm.position.set(-0.44, 1.12, -0.16);
  g.add(sideArm);

  const sideBezel = box(0.3, 0.52, 0.025, mats.obsidian, "monitor_side_bezel");
  sideBezel.position.set(-0.6, 1.14, -0.12);
  sideBezel.rotation.y = 0.28;
  g.add(sideBezel);

  const screenSide = box(0.27, 0.48, 0.008, mats.screen.clone(), "screen_side");
  screenSide.position.set(-0.595, 1.14, -0.105);
  screenSide.rotation.y = 0.28;
  g.add(screenSide);

  const pc = roundedBox(0.22, 0.3, 0.36, 0.01, mats.obsidian, "sff_pc_tower");
  pc.position.set(0.64, 0.92, -0.08);
  g.add(pc);

  const vent = box(0.17, 0.2, 0.01, mats.steel);
  vent.position.set(0.64, 0.94, 0.11);
  g.add(vent);

  const led = box(0.15, 0.008, 0.01, new THREE.MeshStandardMaterial({
    color: 0xffb86b,
    emissive: 0xffb86b,
    emissiveIntensity: 1.8,
  }), "pc_led_amber");
  led.position.set(0.64, 0.8, 0.11);
  g.add(led);

  const chair = createChair(mats);
  chair.position.set(0, 0, 0.64);
  g.add(chair);

  return g;
}

function createChair(mats: MaterialLibrary): THREE.Group {
  const c = new THREE.Group();
  c.name = "desk_chair";

  const seatMat = mats.charcoal;
  const seat = roundedBox(0.48, 0.08, 0.46, 0.03, seatMat);
  seat.position.y = 0.46;
  c.add(seat);

  const back = roundedBox(0.44, 0.54, 0.08, 0.03, seatMat);
  back.position.set(0, 0.8, 0.2);
  c.add(back);

  const head = roundedBox(0.3, 0.14, 0.08, 0.03, seatMat);
  head.position.set(0, 1.12, 0.2);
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
  armL.position.set(-0.27, 0.62, 0.02);
  c.add(armL);
  const armR = box(0.04, 0.03, 0.22, mats.charcoal);
  armR.position.set(0.27, 0.62, 0.02);
  c.add(armR);

  return c;
}

export function setDeskLampState(desk: THREE.Group, lamp: THREE.Group, status: "working" | "waiting" | "paused"): void {
  const lit = status !== "paused";
  const bulb = lamp.getObjectByName("lamp_bulb_emissive") as THREE.Mesh | undefined;
  if (bulb && bulb.material instanceof THREE.MeshStandardMaterial) {
    bulb.material.emissiveIntensity = lit ? (status === "waiting" ? 1.5 : 1.3) : 0;
    bulb.material.emissive = new THREE.Color(status === "waiting" ? 0xf59e0b : 0xffb86b);
  }
  const led = desk.getObjectByName("pc_led_amber") as THREE.Mesh | undefined;
  if (led && led.material instanceof THREE.MeshStandardMaterial) {
    led.material.emissiveIntensity = lit ? 1.8 : 0.05;
  }
  const screen = desk.getObjectByName("screen_main") as THREE.Mesh | undefined;
  if (screen && screen.material instanceof THREE.MeshStandardMaterial) {
    screen.material.emissiveIntensity = lit ? 0.92 : 0.08;
  }
  const side = desk.getObjectByName("screen_side") as THREE.Mesh | undefined;
  if (side && side.material instanceof THREE.MeshStandardMaterial) {
    side.material.emissiveIntensity = lit ? 0.88 : 0.06;
  }
}
