import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Drop 1 block-outs. A file with another size is a finished model and replaces the drawn prop. */
const STARTER_SIZES: Record<string, number> = {
  "arcade_night_ferry.glb": 1114676, "ceiling_slat_module.glb": 348144, "desk_night_ferry.glb": 298480, "jukebox_lobby.glb": 617276,
  "lamp_architect_desk.glb": 338508, "lamp_washi_lantern.glb": 123328, "sofa_round_lobby.glb": 47296,
};

/** Slots for the furniture pack: the first file name that exists is used */
export const SLOTS = {
  sofa: ["sofa", "sofa_round_lobby"],
  desk: ["desk", "desk_night_ferry"],
  desk_chair: ["desk_chair"],
  desk_lamp: ["desk_lamp", "lamp_architect_desk"],
  lantern: ["lantern", "lamp_washi_lantern"],
  jukebox: ["jukebox_lobby_arched", "jukebox", "jukebox_lobby"],
  mug: ["coffee_mug_dark_ceramic"],
  arcade: ["arcade", "arcade_night_ferry"],
} as const;
export type Slot = keyof typeof SLOTS;

const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const cache = new Map<string, Promise<THREE.Group | null>>();

export const assetUrl = (p: string): string => `./assets/${p.replace(/^\/+/, "")}`;

export async function loadTexture(path: string, srgb = true): Promise<THREE.Texture> {
  const tex = await texLoader.loadAsync(assetUrl(path));
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Small corrections, so the pack belongs in this room */
function tune(m: THREE.MeshStandardMaterial): void {
  m.envMapIntensity = 0.5;
}

function fileFor(slot: Slot): string | null {
  for (const n of SLOTS[slot]) {
    const f = `${n}.glb`, size = __MODELS__[f];
    if (size && size !== STARTER_SIZES[f]) return f;
  }
  return null;
}

/** The finished model standing on the floor, or null while its slot is empty */
export async function loadSlot(slot: Slot): Promise<THREE.Group | null> {
  const file = fileFor(slot);
  if (!file) return null;
  if (!cache.has(file)) {
    cache.set(file, gltfLoader.loadAsync(assetUrl(`models/${file}`)).then((g) => {
      const root = g.scene;
      root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; for (const x of [m.material].flat() as THREE.MeshStandardMaterial[]) tune(x); } });
      return root;
    }).catch((e) => { console.warn(`Modellen ${file} kunne ikke indlæses`, e); return null; }));
  }
  const root = await cache.get(file)!;
  if (!root) return null;
  const holder = new THREE.Group();
  holder.add(root.clone(true));
  holder.name = slot;
  return holder;
}

export async function resolveSlot(slot: Slot, drawn: () => THREE.Group): Promise<THREE.Group> {
  return (await loadSlot(slot)) ?? drawn();
}
