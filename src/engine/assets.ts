import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const STARTER_SIZES: Record<string, number> = {
  "arcade_night_ferry.glb": 1114676,
  "ceiling_slat_module.glb": 348144,
  "desk_night_ferry.glb": 298480,
  "jukebox_lobby.glb": 617276,
  "lamp_architect_desk.glb": 338508,
  "lamp_washi_lantern.glb": 123328,
  "sofa_round_lobby.glb": 47296,
};

const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();

export function assetUrl(path: string): string {
  return `./assets/${path.replace(/^\/+/, "")}`;
}

export async function loadTexture(path: string, srgb = true): Promise<THREE.Texture> {
  const tex = await texLoader.loadAsync(assetUrl(path));
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  return tex;
}

async function glbIsCustomOverride(fileName: string): Promise<boolean> {
  try {
    const res = await fetch(assetUrl(`models/${fileName}`), { method: "HEAD" });
    if (!res.ok) return false;
    const len = Number(res.headers.get("content-length") || "0");
    const starter = STARTER_SIZES[fileName];
    if (!starter) return true;
    if (!len) {
      const buf = await fetch(assetUrl(`models/${fileName}`)).then((r) => r.arrayBuffer());
      return buf.byteLength !== starter;
    }
    return len !== starter;
  } catch {
    return false;
  }
}

export async function loadPropOverride(modelName: string): Promise<THREE.Group | null> {
  const fileName = modelName.endsWith(".glb") ? modelName : `${modelName}.glb`;
  const custom = await glbIsCustomOverride(fileName);
  if (!custom) return null;
  const gltf = await gltfLoader.loadAsync(assetUrl(`models/${fileName}`));
  const root = gltf.scene;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  return root;
}

export async function resolveProp(
  modelName: string,
  procedural: () => THREE.Group,
): Promise<THREE.Group> {
  const override = await loadPropOverride(modelName);
  return override ?? procedural();
}

export function findNamed(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  return root.getObjectByName(name) ?? undefined;
}

export function setEmissive(root: THREE.Object3D, name: string, intensity: number, color = 0xffb86b): void {
  const node = findNamed(root, name);
  if (!node) return;
  node.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if ("emissive" in std) {
        std.emissive = new THREE.Color(color);
        std.emissiveIntensity = intensity;
        std.needsUpdate = true;
      }
    }
  });
}

export function applyScreenTexture(root: THREE.Object3D, nodeName: string, texture: THREE.Texture): void {
  const node = findNamed(root, nodeName);
  if (!node) return;
  node.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = new THREE.MeshStandardMaterial({
      map: texture,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: texture,
      emissiveIntensity: 0.92,
      roughness: 0.28,
      metalness: 0.05,
    });
    mesh.material = mat;
  });
}
