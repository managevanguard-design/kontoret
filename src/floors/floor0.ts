import * as THREE from "three";
import type { MaterialLibrary } from "../engine/materials";
import { box, mesh } from "../engine/geometry";
import { loadTexture, resolveProp } from "../engine/assets";
import { createJukebox } from "../props/jukebox";
import { createRoundSofa } from "../props/sofa";
import { createWashiLantern } from "../props/lantern";
import { createSportsCoupe } from "../props/car";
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

  const back = box(W, H, 0.18, mats.walnut);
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

  const garageBack = box(5.6, H, 0.16, mats.concrete);
  garageBack.position.set(-5.1, H / 2, -D / 2 + 0.2);
  group.add(garageBack);

  const pillar = box(0.7, H, 0.7, mats.concrete);
  pillar.position.set(-2.15, H / 2, 0.15);
  group.add(pillar);

  const lintel = box(5.8, 0.45, 0.7, mats.concrete);
  lintel.position.set(-5.05, H - 0.22, 0.15);
  group.add(lintel);

  const walnutPanel = box(6.4, H, 0.08, mats.walnut);
  walnutPanel.position.set(2.4, H / 2, -D / 2 + 0.14);
  group.add(walnutPanel);

  const strip = box(5.2, 0.03, 0.06, new THREE.MeshStandardMaterial({
    color: 0xffb86b,
    emissive: 0xffb86b,
    emissiveIntensity: 1.4,
  }));
  strip.position.set(-5.1, 0.04, -D / 2 + 0.35);
  group.add(strip);

  const car = createSportsCoupe(mats);
  car.position.set(-4.55, 0, -0.35);
  car.rotation.y = Math.PI / 2;
  group.add(car);

  const jukebox = await resolveProp("jukebox_lobby", () => createJukebox(mats));
  jukebox.position.set(0.55, 0, -4.55);
  group.add(jukebox);

  const sofa = await resolveProp("sofa_round_lobby", () => createRoundSofa(mats));
  sofa.position.set(2.55, 0, -0.15);
  group.add(sofa);

  const lantern = await resolveProp("lamp_washi_lantern", () => createWashiLantern(mats));
  lantern.position.set(2.55, 1.55, -0.15);
  group.add(lantern);

  const elevator = createElevator(mats);
  elevator.position.set(5.15, 0, -4.85);
  group.add(elevator);

  const directoryTex = await loadTexture("textures/wall_elevator_directory_f0_f5.png");
  const directory = mesh(
    new THREE.PlaneGeometry(0.78, 0.78),
    new THREE.MeshStandardMaterial({ map: directoryTex, roughness: 0.55, metalness: 0.1 }),
    { cast: false },
  );
  directory.position.set(5.15, 1.55, -D / 2 + 0.2);
  group.add(directory);

  const angels = createGuardianTrio(mats);
  angels.position.set(6.4, 0, -3.6);
  group.add(angels);

  const lights: THREE.Light[] = [];

  const lanternLight = new THREE.PointLight(0xffb86b, 6.4, 9.5, 2);
  lanternLight.position.set(2.55, 2.2, -0.15);
  lanternLight.castShadow = true;
  lanternLight.shadow.mapSize.set(1024, 1024);
  group.add(lanternLight);
  lights.push(lanternLight);

  const jukeLight = new THREE.PointLight(0xffa94d, 3.4, 5.2, 2);
  jukeLight.position.set(0.55, 1.2, -4.05);
  group.add(jukeLight);
  lights.push(jukeLight);

  const garageFill = new THREE.PointLight(0xffb86b, 2.2, 8, 2);
  garageFill.position.set(-5.1, 0.55, -4.4);
  group.add(garageFill);
  lights.push(garageFill);

  const garageKey = new THREE.SpotLight(0xffc48a, 7.2, 12, 0.95, 0.45, 2);
  garageKey.position.set(-3.8, 3.15, 1.8);
  garageKey.target.position.set(-4.55, 0.45, -0.35);
  garageKey.castShadow = true;
  group.add(garageKey);
  group.add(garageKey.target);
  lights.push(garageKey);

  const elevatorWash = new THREE.SpotLight(0xffb86b, 4.2, 8, 0.5, 0.5, 2);
  elevatorWash.position.set(4.9, 3.15, -3.2);
  elevatorWash.target.position.set(5.15, 1.2, -4.85);
  group.add(elevatorWash);
  group.add(elevatorWash.target);
  lights.push(elevatorWash);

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
