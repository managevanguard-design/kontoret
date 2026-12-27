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

const DESK_LAYOUT: Array<{ deskId: string; pos: [number, number, number]; rot: number; screen?: string }> = [
  { deskId: "nf_hyperdome", pos: [-2.6, 0, -1.4], rot: 0.18, screen: "screens/screen_hyperdome.png" },
  { deskId: "nf_redline", pos: [0.3, 0, -2.5], rot: 0, screen: "screens/screen_redline.png" },
  { deskId: "nf_malecon", pos: [3.1, 0, -1.1], rot: -0.22, screen: "screens/screen_malecon.png" },
  { deskId: "nf_stormwatch", pos: [-1.4, 0, 1.6], rot: 0.35, screen: "screens/screen_stormwatch.png" },
  { deskId: "nf_grok_visuals", pos: [1.8, 0, 1.9], rot: -0.28, screen: "screens/screen_hyperdome.png" },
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

  const back = box(W, H, 0.18, mats.walnut);
  back.position.set(0, H / 2, -D / 2);
  group.add(back);
  addWalnutSlatWallZ(group, mats, -D / 2 + 0.16, W, H);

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
    const frame = box(1.02, 1.34, 0.04, mats.walnut);
    frame.position.set(-W / 2 + 0.2, 1.82, -2.55 + i * 1.18);
    frame.rotation.y = Math.PI / 2;
    group.add(frame);
    const poster = mesh(
      new THREE.PlaneGeometry(0.92, 1.22),
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.55,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 0.58,
      }),
      { cast: false },
    );
    poster.position.set(-W / 2 + 0.23, 1.82, -2.55 + i * 1.18);
    poster.rotation.y = Math.PI / 2;
    group.add(poster);

    const fixture = box(0.28, 0.04, 0.08, mats.obsidian);
    fixture.position.set(-W / 2 + 0.42, 2.58, -2.55 + i * 1.18);
    fixture.rotation.y = Math.PI / 2;
    group.add(fixture);
    const fixtureGlow = box(0.22, 0.012, 0.04, new THREE.MeshStandardMaterial({
      color: 0xffb86b,
      emissive: 0xffb86b,
      emissiveIntensity: 2.2,
    }));
    fixtureGlow.position.set(-W / 2 + 0.4, 2.55, -2.55 + i * 1.18);
    fixtureGlow.rotation.y = Math.PI / 2;
    group.add(fixtureGlow);

    const picture = new THREE.SpotLight(0xffb86b, 16, 5.4, 0.64, 0.46, 1.55);
    picture.position.set(-W / 2 + 1.35, 2.95, -2.55 + i * 1.18);
    picture.target.position.set(-W / 2 + 0.2, 1.82, -2.55 + i * 1.18);
    group.add(picture);
    group.add(picture.target);
  });

  const pinTex = await loadTexture("textures/wall_night_ferry_pinboard.png");
  const pinboard = mesh(
    new THREE.PlaneGeometry(2.35, 1.32),
    new THREE.MeshStandardMaterial({
      map: pinTex,
      roughness: 0.65,
      emissive: 0xffffff,
      emissiveMap: pinTex,
      emissiveIntensity: 0.22,
    }),
    { cast: false, name: "nf_pinboard" },
  );
  pinboard.position.set(-W / 2 + 0.22, 1.62, 2.55);
  pinboard.rotation.y = Math.PI / 2;
  group.add(pinboard);

  const pinLight = new THREE.SpotLight(0xffb86b, 7, 5, 0.7, 0.5, 1.6);
  pinLight.position.set(-W / 2 + 1.5, 2.9, 2.55);
  pinLight.target.position.set(-W / 2 + 0.2, 1.62, 2.55);
  group.add(pinLight);
  group.add(pinLight.target);

  const arcade = await resolveProp("arcade_night_ferry", () => createArcade(mats));
  arcade.position.set(-5.85, 0, 1.55);
  arcade.rotation.y = Math.PI / 2;
  group.add(arcade);
  const arcadeGlow = new THREE.PointLight(0xffb86b, 3.4, 4.2, 1.6);
  arcadeGlow.position.set(-5.7, 1.35, 0.95);
  group.add(arcadeGlow);

  const posterFill = new THREE.PointLight(0xffb86b, 5.5, 5.5, 1.6);
  posterFill.position.set(-5.7, 2.05, -1.15);
  group.add(posterFill);

  const wallWash = new THREE.SpotLight(0xffb86b, 9, 8, 0.85, 0.55, 1.6);
  wallWash.position.set(-4.6, 3.05, -0.4);
  wallWash.target.position.set(-7.1, 1.5, -0.2);
  wallWash.castShadow = true;
  group.add(wallWash);
  group.add(wallWash.target);

  const elevator = createElevator(mats);
  elevator.position.set(0, 0, D / 2 - 0.2);
  elevator.rotation.y = Math.PI;
  group.add(elevator);

  const angels = createGuardianTrio(mats);
  angels.position.set(0.2, 0, 4.2);
  group.add(angels);

  const moon = new THREE.DirectionalLight(0x8eadd4, 0.72);
  moon.position.set(8, 4.5, 1.5);
  group.add(moon);

  const moonSpill = new THREE.SpotLight(0x7ea0cc, 6.2, 13, 0.95, 0.68, 1.65);
  moonSpill.position.set(6.4, 2.8, 0.2);
  moonSpill.target.position.set(2.2, 0.1, 0.4);
  group.add(moonSpill);
  group.add(moonSpill.target);

  const backWash = new THREE.SpotLight(0xffb86b, 10, 9, 0.9, 0.55, 1.6);
  backWash.position.set(0.2, 3.05, -2.4);
  backWash.target.position.set(0.1, 1.5, -5.4);
  group.add(backWash);
  group.add(backWash.target);

  const deskRigs: DeskRig[] = [];
  const interactives: THREE.Object3D[] = [elevator, arcade];
  const lights: THREE.Light[] = [wallWash, arcadeGlow, moonSpill, backWash, posterFill];

  const fallbackScreen = await makeDeskScreenTexture();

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

    const screenTex = layout.screen ? await loadTexture(layout.screen) : fallbackScreen;
    applyScreenTexture(desk, "screen_main", screenTex);
    applyScreenTexture(desk, "screen_side", screenTex);

    const spot = new THREE.SpotLight(0xffb86b, 0, 7.2, 0.82, 0.62, 1.6);
    spot.position.set(lamp.position.x, 1.34, lamp.position.z);
    spot.target.position.set(layout.pos[0], 0.75, layout.pos[2]);
    if (state.status !== "paused") {
      const bounce = new THREE.PointLight(0xffb86b, 2.2, 4.4, 1.7);
      bounce.position.set(layout.pos[0], 1.28, layout.pos[2]);
      group.add(bounce);
      lights.push(bounce);
      const screenSpill = new THREE.PointLight(0xffc48a, 1.6, 2.4, 1.7);
      screenSpill.position.set(layout.pos[0], 1.05, layout.pos[2] + 0.15);
      group.add(screenSpill);
      lights.push(screenSpill);
    }
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0004;
    group.add(spot);
    group.add(spot.target);
    lights.push(spot);

    setDeskLampState(desk, lamp, state.status);
    spot.intensity = state.status === "paused" ? 0 : state.status === "waiting" ? 5.2 : 4.6;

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

function addWalnutSlatWallZ(group: THREE.Group, mats: MaterialLibrary, z: number, W: number, H: number): void {
  const count = 34;
  for (let i = 0; i < count; i++) {
    const x = -W / 2 + 0.4 + (i / (count - 1)) * (W - 0.8);
    const slat = box(0.06, H - 0.18, 0.045, mats.walnut);
    slat.position.set(x, H / 2, z);
    group.add(slat);
  }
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

  for (let i = 0; i < 5; i++) {
    const beam = box(0.16, 0.18, D - 0.5, mats.walnut);
    beam.position.set(-4.5 + i * 2.2, H - 0.28, 0);
    group.add(beam);
  }
}

async function addHarborWindows(group: THREE.Group, W: number, D: number, H: number): Promise<void> {
  const pano = await loadTexture("textures/env_harbor_night_panorama.png");
  const sky = mesh(
    new THREE.PlaneGeometry(20, 10),
    new THREE.MeshBasicMaterial({ color: 0x1c2d48 }),
    { cast: false, receive: false },
  );
  sky.position.set(W / 2 + 2.7, 2.4, 0);
  sky.rotation.y = -Math.PI / 2;
  group.add(sky);

  const backdrop = mesh(
    new THREE.PlaneGeometry(18, 8),
    new THREE.MeshBasicMaterial({ map: pano, color: 0xd8e4f4, toneMapped: false }),
    { cast: false, receive: false },
  );
  backdrop.position.set(W / 2 + 2.4, 2.1, 0);
  backdrop.rotation.y = -Math.PI / 2;
  group.add(backdrop);

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x9bb4cc,
    roughness: 0.05,
    metalness: 0.04,
    transmission: 0.78,
    thickness: 0.04,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    envMapIntensity: 1.1,
  });

  const steel = new THREE.MeshStandardMaterial({
    color: 0x12151a,
    roughness: 0.38,
    metalness: 0.62,
    envMapIntensity: 0.9,
  });

  const segments = 8;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = -D / 2 + 0.45 + t * (D - 0.9);
    const curve = Math.sin(t * Math.PI) * 0.28;
    const mullion = box(0.1, H - 0.08, 0.1, steel);
    mullion.position.set(W / 2 - 0.08 - curve, H / 2, z);
    group.add(mullion);
  }

  for (let i = 0; i < segments; i++) {
    const t = (i + 0.5) / segments;
    const z = -D / 2 + 0.45 + t * (D - 0.9);
    const curve = Math.sin(t * Math.PI) * 0.28;
    const pane = mesh(new THREE.PlaneGeometry((D - 0.9) / segments - 0.08, H - 0.28), glassMat, { cast: false });
    pane.rotation.y = Math.PI / 2;
    pane.position.set(W / 2 - 0.1 - curve, H / 2, z);
    group.add(pane);
  }

  const header = box(0.16, 0.12, D - 0.3, steel);
  header.position.set(W / 2 - 0.1, H - 0.08, 0);
  group.add(header);
  const sill = box(0.18, 0.1, D - 0.3, steel);
  sill.position.set(W / 2 - 0.1, 0.08, 0);
  group.add(sill);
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
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function applyDeskStatus(rig: DeskRig, status: DeskState["status"]): void {
  setDeskLampState(rig.desk, rig.lamp, status);
  rig.spot.intensity = status === "paused" ? 0 : status === "waiting" ? 5.2 : 4.6;
  rig.spot.color = new THREE.Color(status === "waiting" ? 0xf59e0b : 0xffb86b);
}
