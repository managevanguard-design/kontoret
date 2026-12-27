import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, mesh } from "../engine/geometry";
import { loadTexture, resolveProp } from "../engine/assets";
import { createJukebox } from "../props/jukebox";
import { createCoffeeTable, createLoungeRug, createRoundSofa } from "../props/sofa";
import { createWashiLantern } from "../props/lantern";
import { createElevator } from "../props/elevator";
import { createGuardianTrio } from "../props/angels";

export interface Floor0Build {
  group: THREE.Group;
  spawn: THREE.Vector3;
  lookAt: THREE.Vector3;
  jukebox: THREE.Group;
  elevator: THREE.Group;
  lantern: THREE.Group;
  angels: THREE.Group;
  lights: THREE.Light[];
  interactives: THREE.Object3D[];
}

function ledStrip(w: number, h: number, d: number, intensity = 2.4): THREE.Mesh {
  return box(w, h, d, new THREE.MeshStandardMaterial({
    color: 0xffb86b,
    emissive: 0xffb86b,
    emissiveIntensity: intensity,
  }));
}

export async function buildFloor0(mats: MaterialLibrary): Promise<Floor0Build> {
  const group = new THREE.Group();
  group.name = "floor0";

  const W = 16;
  const D = 11;
  const H = 3.6;

  const floor = mesh(new THREE.PlaneGeometry(W, D), mats.floor);
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);

  const ceiling = mesh(new THREE.PlaneGeometry(W, D), mats.concrete);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;
  group.add(ceiling);

  const back = box(W, H, 0.18, mats.concrete);
  back.position.set(0, H / 2, -D / 2);
  group.add(back);

  const front = box(W, H, 0.18, mats.concrete);
  front.position.set(0, H / 2, D / 2);
  group.add(front);

  const left = box(0.18, H, D, mats.concrete);
  left.position.set(-W / 2, H / 2, 0);
  group.add(left);

  const right = box(0.18, H, D, mats.concrete);
  right.position.set(W / 2, H / 2, 0);
  group.add(right);

  const garageBack = box(5.8, H, 0.16, mats.concrete);
  garageBack.position.set(-5.0, H / 2, -D / 2 + 0.18);
  group.add(garageBack);

  const garageDoor = box(5.2, 2.55, 0.08, mats.obsidian);
  garageDoor.position.set(-5.05, 1.32, -D / 2 + 0.3);
  group.add(garageDoor);

  const pillar = box(0.78, H, 0.78, mats.concrete);
  pillar.position.set(-2.05, H / 2, 0.55);
  group.add(pillar);

  const lintel = box(6.1, 0.5, 0.82, mats.concrete);
  lintel.position.set(-4.95, H - 0.25, 0.55);
  group.add(lintel);

  const walnutWall = box(6.6, H, 0.1, mats.walnut);
  walnutWall.position.set(2.55, H / 2, -D / 2 + 0.16);
  group.add(walnutWall);
  addWalnutSlats(group, mats, 2.55, -D / 2 + 0.24, 6.4, H);

  const coveMat = new THREE.MeshStandardMaterial({
    color: 0xffb86b,
    emissive: 0xffb86b,
    emissiveIntensity: 2.6,
  });
  const coveBack = box(W - 0.6, 0.035, 0.05, coveMat);
  coveBack.position.set(0, 0.05, -D / 2 + 0.28);
  group.add(coveBack);
  const coveLeft = box(0.05, 0.035, D - 0.6, coveMat);
  coveLeft.position.set(-W / 2 + 0.22, 0.05, 0);
  group.add(coveLeft);
  const coveRight = box(0.05, 0.035, D - 0.6, coveMat);
  coveRight.position.set(W / 2 - 0.22, 0.05, 0);
  group.add(coveRight);
  const ceilingCove = box(W - 1.2, 0.028, 0.045, coveMat);
  ceilingCove.position.set(0.4, H - 0.08, -D / 2 + 0.32);
  group.add(ceilingCove);
  const beamCove = ledStrip(5.4, 0.025, 0.04, 2.2);
  beamCove.position.set(-5.0, H - 0.62, -1.55);
  group.add(beamCove);

  const garageSlit = ledStrip(5.0, 0.035, 0.07, 2.8);
  garageSlit.position.set(-5.05, 0.05, -D / 2 + 0.38);
  group.add(garageSlit);

  const beam = box(5.5, 0.16, 0.24, mats.concrete);
  beam.position.set(-5.0, H - 0.55, -1.55);
  group.add(beam);

  const jukebox = await resolveProp("jukebox_lobby", () => createJukebox(mats));
  jukebox.position.set(0.55, 0, -4.28);
  jukebox.scale.setScalar(1.12);
  group.add(jukebox);

  const rug = createLoungeRug();
  rug.position.set(2.55, 0.012, 0.35);
  group.add(rug);

  const sofa = await resolveProp("sofa_round_lobby", () => createRoundSofa(mats));
  sofa.position.set(2.55, 0, 0.35);
  group.add(sofa);

  const table = createCoffeeTable(mats);
  table.position.set(1.35, 0, 1.15);
  group.add(table);

  const lantern = await resolveProp("lamp_washi_lantern", () => createWashiLantern(mats));
  lantern.position.set(2.55, 1.62, 0.15);
  group.add(lantern);

  const elevator = createElevator(mats);
  elevator.position.set(5.35, 0, -4.82);
  group.add(elevator);

  const elevatorCove = ledStrip(2.2, 0.03, 0.05, 2.3);
  elevatorCove.position.set(5.35, 2.78, -4.68);
  group.add(elevatorCove);

  const directoryTex = await loadTexture("textures/wall_elevator_directory_f0_f5.png");
  const directory = mesh(
    new THREE.PlaneGeometry(0.78, 0.78),
    new THREE.MeshStandardMaterial({
      map: directoryTex,
      roughness: 0.55,
      metalness: 0.1,
      emissive: 0xffffff,
      emissiveMap: directoryTex,
      emissiveIntensity: 0.22,
    }),
    { cast: false },
  );
  directory.position.set(6.55, 1.55, -D / 2 + 0.22);
  group.add(directory);

  const angels = createGuardianTrio(mats);
  angels.position.set(6.4, 0, -3.6);
  group.add(angels);

  const lights: THREE.Light[] = [];

  const lanternLight = new THREE.PointLight(0xffb86b, 12, 12, 1.6);
  lanternLight.position.set(2.55, 2.25, 0.15);
  lanternLight.castShadow = true;
  lanternLight.shadow.mapSize.set(1024, 1024);
  group.add(lanternLight);
  lights.push(lanternLight);

  const lanternBounce = new THREE.PointLight(0xffc48a, 4.4, 8, 1.7);
  lanternBounce.position.set(2.55, 0.75, 0.15);
  group.add(lanternBounce);
  lights.push(lanternBounce);

  const jukeLight = new THREE.PointLight(0xffa94d, 9.5, 8, 1.55);
  jukeLight.position.set(0.85, 1.35, -3.85);
  group.add(jukeLight);
  lights.push(jukeLight);

  const garageFill = new THREE.PointLight(0xffb86b, 7.2, 11, 1.6);
  garageFill.position.set(-5.05, 0.55, -4.4);
  group.add(garageFill);
  lights.push(garageFill);

  const garageKey = new THREE.SpotLight(0xffc48a, 28, 15, 0.95, 0.48, 1.55);
  garageKey.position.set(-4.4, 3.25, 1.4);
  garageKey.target.position.set(-5.05, 0.4, -1.2);
  garageKey.castShadow = true;
  group.add(garageKey);
  group.add(garageKey.target);
  lights.push(garageKey);

  const garageSpot2 = new THREE.SpotLight(0xffc48a, 14, 13, 0.82, 0.55, 1.6);
  garageSpot2.position.set(-5.8, 3.2, -2.5);
  garageSpot2.target.position.set(-5.05, 0.4, -1.2);
  group.add(garageSpot2);
  group.add(garageSpot2.target);
  lights.push(garageSpot2);

  const elevatorWash = new THREE.SpotLight(0xffb86b, 12, 9, 0.55, 0.5, 1.55);
  elevatorWash.position.set(5.05, 3.2, -3.1);
  elevatorWash.target.position.set(5.35, 1.25, -4.82);
  group.add(elevatorWash);
  group.add(elevatorWash.target);
  lights.push(elevatorWash);

  const walnutWash = new THREE.SpotLight(0xffb86b, 11, 9, 0.8, 0.55, 1.6);
  walnutWash.position.set(2.4, 3.15, -2.6);
  walnutWash.target.position.set(2.5, 1.6, -5.2);
  group.add(walnutWash);
  group.add(walnutWash.target);
  lights.push(walnutWash);

  const coveFill = new THREE.PointLight(0xffb86b, 4.2, 9, 1.65);
  coveFill.position.set(0.4, 0.4, -4.5);
  group.add(coveFill);
  lights.push(coveFill);

  const lobbyFill = new THREE.PointLight(0xffc48a, 3.4, 10, 1.7);
  lobbyFill.position.set(1.2, 2.4, 1.6);
  group.add(lobbyFill);
  lights.push(lobbyFill);

  return {
    group,
    spawn: new THREE.Vector3(-1.4, 1.65, 3.4),
    lookAt: new THREE.Vector3(2.2, 1.3, -1.2),
    jukebox,
    elevator,
    lantern,
    angels,
    lights,
    interactives: [jukebox, elevator],
  };
}

function addWalnutSlats(
  group: THREE.Group,
  mats: MaterialLibrary,
  cx: number,
  z: number,
  width: number,
  H: number,
): void {
  const count = 26;
  for (let i = 0; i < count; i++) {
    const x = cx - width / 2 + (i / (count - 1)) * width;
    const slat = box(0.055, H - 0.18, 0.045, mats.walnut);
    slat.position.set(x, H / 2, z);
    group.add(slat);
  }
}
