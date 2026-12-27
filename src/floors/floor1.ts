import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, mesh } from "../engine/geometry";
import { applyScreenTexture, loadTexture, resolveProp } from "../engine/assets";
import { createWorkstation, setDeskLampState } from "../props/desk";
import { createArchitectLamp } from "../props/lamp";
import { createArcade } from "../props/arcade";
import { createElevator } from "../props/elevator";
import { createGuardianTrio } from "../props/angels";
import type { DeskState } from "../vite-env";
import { NIGHT_FERRY_DESKS } from "../state/desks";

export interface DeskRig {
  deskId: string;
  desk: THREE.Group;
  lamp: THREE.Group;
  spot: THREE.SpotLight;
}

export interface Floor1Build {
  group: THREE.Group;
  spawn: THREE.Vector3;
  lookAt: THREE.Vector3;
  elevator: THREE.Group;
  arcade: THREE.Group;
  angels: THREE.Group;
  desks: DeskRig[];
  lights: THREE.Light[];
  interactives: THREE.Object3D[];
  pinboard: THREE.Mesh;
}

const DESK_LAYOUT: Array<{ deskId: string; pos: [number, number, number]; rot: number }> = [
  { deskId: "nf_hyperdome", pos: [-2.6, 0, -1.4], rot: 0.18 },
  { deskId: "nf_redline", pos: [0.3, 0, -2.5], rot: 0 },
  { deskId: "nf_malecon", pos: [3.1, 0, -1.1], rot: -0.22 },
  { deskId: "nf_stormwatch", pos: [-1.4, 0, 1.6], rot: 0.35 },
  { deskId: "nf_grok_visuals", pos: [1.8, 0, 1.9], rot: -0.28 },
  { deskId: "nf_paused", pos: [4.3, 0, 2.6], rot: -0.45 },
];

export async function buildFloor1(mats: MaterialLibrary, desksState: DeskState[]): Promise<Floor1Build> {
  const group = new THREE.Group();
  group.name = "floor1";

  const W = 14.5;
  const D = 11.5;
  const H = 3.45;

  const floor = mesh(new THREE.PlaneGeometry(W, D), mats.floor);
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  const left = box(0.18, H, D, mats.concrete);
  left.position.set(-W / 2, H / 2, 0);
  group.add(left);

  const back = box(W, H, 0.18, mats.concrete);
  back.position.set(0, H / 2, -D / 2);
  group.add(back);

  const front = box(W, H, 0.18, mats.concrete);
  front.position.set(0, H / 2, D / 2);
  group.add(front);

  addUndulatingCeiling(group, mats, W, D, H);
  await addHarborWindows(group, W, D, H);

  const posters = await Promise.all([
    loadTexture("textures/poster_nf_1.png"),
    loadTexture("textures/poster_nf_2.png"),
    loadTexture("textures/poster_nf_3.png"),
  ]);
  posters.forEach((tex, i) => {
    const frame = box(0.82, 1.08, 0.04, mats.walnut);
    frame.position.set(-W / 2 + 0.14, 1.78, -2.4 + i * 1.05);
    frame.rotation.y = Math.PI / 2;
    group.add(frame);
    const poster = mesh(
      new THREE.PlaneGeometry(0.72, 0.96),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.18 }),
      { cast: false },
    );
    poster.position.set(-W / 2 + 0.17, 1.78, -2.4 + i * 1.05);
    poster.rotation.y = Math.PI / 2;
    group.add(poster);
  });

  const pinTex = await loadTexture("textures/wall_night_ferry_pinboard.png");
  const pinboard = mesh(
    new THREE.PlaneGeometry(2.35, 1.32),
    new THREE.MeshStandardMaterial({ map: pinTex, roughness: 0.65, emissive: 0xffffff, emissiveMap: pinTex, emissiveIntensity: 0.12 }),
    { cast: false, name: "nf_pinboard" },
  );
  pinboard.position.set(-W / 2 + 0.16, 1.62, 2.55);
  pinboard.rotation.y = Math.PI / 2;
  group.add(pinboard);

  const arcade = await resolveProp("arcade_night_ferry", () => createArcade(mats));
  arcade.position.set(-6.15, 0, 0.85);
  const arcadeGlow = new THREE.PointLight(0xffb86b, 1.4, 3.2, 2);
  arcadeGlow.position.set(-5.7, 1.35, 0.95);
  group.add(arcadeGlow);
  arcade.rotation.y = Math.PI / 2;
  group.add(arcade);

  const posterSpot = new THREE.SpotLight(0xffb86b, 5.2, 8, 0.78, 0.5, 2);
  posterSpot.position.set(-4.8, 3.05, -0.6);
  posterSpot.target.position.set(-7.1, 1.65, -0.4);
  posterSpot.castShadow = true;
  group.add(posterSpot);
  group.add(posterSpot.target);

  const elevator = createElevator(mats);
  elevator.position.set(0, 0, D / 2 - 0.2);
  elevator.rotation.y = Math.PI;
  group.add(elevator);

  const angels = createGuardianTrio(mats);
  angels.position.set(0.2, 0, 4.2);
  group.add(angels);

  const deskRigs: DeskRig[] = [];
  const interactives: THREE.Object3D[] = [elevator, arcade];
  const lights: THREE.Light[] = [posterSpot, arcadeGlow];

  const screenTex = await makeDeskScreenTexture();

  for (const layout of DESK_LAYOUT) {
    const state = desksState.find((d) => d.deskId === layout.deskId) ?? NIGHT_FERRY_DESKS[0];
    const desk = await resolveProp("desk_night_ferry", () => createWorkstation(mats, layout.deskId));
    desk.position.set(...layout.pos);
    desk.rotation.y = layout.rot;
    desk.userData.deskId = layout.deskId;
    desk.userData.interactive = "desk";
    group.add(desk);

    const lamp = await resolveProp("lamp_architect_desk", () => createArchitectLamp(mats));
    const lampLocal = new THREE.Vector3(-0.55, 0.76, -0.18);
    lampLocal.applyAxisAngle(new THREE.Vector3(0, 1, 0), layout.rot);
    lamp.position.set(layout.pos[0] + lampLocal.x, lampLocal.y, layout.pos[2] + lampLocal.z);
    lamp.rotation.y = layout.rot + 0.4;
    group.add(lamp);

    applyScreenTexture(desk, "screen_main", screenTex);
    applyScreenTexture(desk, "screen_side", screenTex);

    const spot = new THREE.SpotLight(0xffb86b, 0, 6.4, 0.78, 0.62, 2);
    spot.position.set(lamp.position.x, 1.32, lamp.position.z);
    spot.target.position.set(layout.pos[0], 0.75, layout.pos[2]);
    if (state.status !== "paused") {
      const bounce = new THREE.PointLight(0xffb86b, 1.15, 3.6, 2);
      bounce.position.set(layout.pos[0], 1.35, layout.pos[2]);
      group.add(bounce);
      lights.push(bounce);
    }
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0004;
    group.add(spot);
    group.add(spot.target);
    lights.push(spot);

    setDeskLampState(desk, lamp, state.status);
    spot.intensity = state.status === "paused" ? 0 : state.status === "waiting" ? 6.4 : 5.8;

    deskRigs.push({ deskId: layout.deskId, desk, lamp, spot });
    interactives.push(desk);
  }

  return {
    group,
    spawn: new THREE.Vector3(0, 1.65, 4.3),
    lookAt: new THREE.Vector3(0.2, 1.25, -1.6),
    elevator,
    arcade,
    angels,
    desks: deskRigs,
    lights,
    interactives,
    pinboard,
  };
}

function addUndulatingCeiling(group: THREE.Group, mats: MaterialLibrary, W: number, D: number, H: number): void {
  const backing = mesh(new THREE.PlaneGeometry(W, D), mats.obsidian);
  backing.rotation.x = Math.PI / 2;
  backing.position.y = H;
  group.add(backing);

  const slatCount = 46;
  for (let i = 0; i < slatCount; i++) {
    const z = -D / 2 + 0.2 + (i / (slatCount - 1)) * (D - 0.4);
    const wave = Math.sin((i / slatCount) * Math.PI * 2.2) * 0.18 + Math.sin((i / slatCount) * Math.PI * 5.1) * 0.05;
    const slat = box(W - 0.3, 0.045, 0.07, mats.walnut);
    slat.position.set(0, H - 0.16 + wave, z);
    slat.rotation.x = Math.cos((i / slatCount) * Math.PI * 2.2) * 0.08;
    group.add(slat);
  }
}

async function addHarborWindows(group: THREE.Group, W: number, D: number, H: number): Promise<void> {
  const pano = await loadTexture("textures/env_harbor_night_panorama.png");
  const backdrop = mesh(
    new THREE.PlaneGeometry(18, 8),
    new THREE.MeshBasicMaterial({ map: pano }),
    { cast: false, receive: false },
  );
  backdrop.position.set(W / 2 + 2.4, 2.1, 0);
  backdrop.rotation.y = -Math.PI / 2;
  group.add(backdrop);

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x8aa0b8,
    roughness: 0.06,
    metalness: 0.05,
    transmission: 0.72,
    thickness: 0.05,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });

  const segments = 9;
  for (let i = 0; i < segments; i++) {
    const t = i / (segments - 1);
    const z = -D / 2 + 0.6 + t * (D - 1.2);
    const curve = Math.sin(t * Math.PI) * 0.35;
    const pane = mesh(new THREE.PlaneGeometry(0.08, H - 0.25), glassMat, { cast: false });
    pane.rotation.y = Math.PI / 2;
    pane.position.set(W / 2 - 0.08 - curve, H / 2, z);
    group.add(pane);

    const mullion = box(0.08, H - 0.1, 0.08, new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.4, metalness: 0.5 }));
    mullion.position.set(W / 2 - 0.06 - curve, H / 2, z - (D - 1.2) / segments / 2);
    group.add(mullion);
  }

  const header = box(0.16, 0.12, D - 0.4, new THREE.MeshStandardMaterial({ color: 0x14171c, metalness: 0.45, roughness: 0.4 }));
  header.position.set(W / 2 - 0.1, H - 0.08, 0);
  group.add(header);
}

async function makeDeskScreenTexture(): Promise<THREE.CanvasTexture> {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0b0d10";
  ctx.fillRect(0, 0, 512, 288);
  ctx.fillStyle = "#c8a165";
  ctx.font = "28px sans-serif";
  ctx.fillText("Night Ferry", 28, 64);
  ctx.fillStyle = "#8a8175";
  ctx.font = "18px sans-serif";
  ctx.fillText("Studio desk", 28, 98);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function applyDeskStatus(rig: DeskRig, status: DeskState["status"]): void {
  setDeskLampState(rig.desk, rig.lamp, status);
  rig.spot.intensity = status === "paused" ? 0 : status === "waiting" ? 6.4 : 5.8;
  rig.spot.color = new THREE.Color(status === "waiting" ? 0xf59e0b : 0xffb86b);
}
