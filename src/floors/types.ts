import type * as THREE from "three";
import type { DeskScreens } from "../ui/screens";
import type { StudioScreen } from "../ui/studioBoard";

export interface DeskRig {
  deskId: string;
  desk: THREE.Group;
  bulb: THREE.Mesh | null;
  spot: THREE.SpotLight;
  /** Lamp in the ceiling that makes the desk an island */
  glow: THREE.SpotLight;
  bounce: THREE.PointLight;
  bounceOn: number;
  haze: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  screens: DeskScreens;
}
export interface FloorBuild {
  group: THREE.Group;
  spawn: THREE.Vector3;
  lookAt: THREE.Vector3;
  /** Camera of the approved concept render */
  shot: { from: THREE.Vector3; to: THREE.Vector3 };
  bounds: [number, number, number, number];
  /** minX, maxX, minZ, maxZ */
  colliders: [number, number, number, number][];
  elevator: THREE.Group;
  angels: THREE.Group;
  jukebox: THREE.Group | null;
  desks: DeskRig[];
  pinboard: THREE.Mesh | null;
  /** Live status screen on the left wall of Floor 1 */
  studio?: StudioScreen;
  interactives: THREE.Object3D[];
}
