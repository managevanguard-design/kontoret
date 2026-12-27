import * as THREE from "three";

export interface PbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

export interface MaterialLibrary {
  concrete: THREE.MeshStandardMaterial;
  walnut: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  leather: THREE.MeshPhysicalMaterial;
  obsidian: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  washi: THREE.MeshPhysicalMaterial;
  rubber: THREE.MeshStandardMaterial;
  charcoal: THREE.MeshStandardMaterial;
  wool: THREE.MeshStandardMaterial;
  screen: THREE.MeshStandardMaterial;
}

const loader = new THREE.TextureLoader();

function loadTex(url: string, colorSpace: THREE.ColorSpace, repeat: [number, number]): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeat[0], repeat[1]);
        tex.colorSpace = colorSpace;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      reject,
    );
  });
}

async function loadPbr(base: string, repeat: [number, number]): Promise<PbrSet> {
  const [map, normalMap, roughnessMap] = await Promise.all([
    loadTex(`${base}_albedo.png`, THREE.SRGBColorSpace, repeat),
    loadTex(`${base}_normal.png`, THREE.NoColorSpace, repeat),
    loadTex(`${base}_roughness.png`, THREE.NoColorSpace, repeat),
  ]);
  return { map, normalMap, roughnessMap };
}

function pbrMaterial(
  set: PbrSet,
  opts: { metalness: number; normalScale: number; color?: number },
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: set.map,
    normalMap: set.normalMap,
    roughnessMap: set.roughnessMap,
    metalness: opts.metalness,
    roughness: 1,
    normalScale: new THREE.Vector2(opts.normalScale, opts.normalScale),
    color: opts.color ?? 0xffffff,
    envMapIntensity: 1.05,
  });
}

export async function loadMaterials(assetRoot: string): Promise<MaterialLibrary> {
  const [concrete, walnut, brass, floor] = await Promise.all([
    loadPbr(`${assetRoot}/materials/mat_raw_concrete`, [4, 2]),
    loadPbr(`${assetRoot}/materials/mat_smoked_walnut`, [2, 2]),
    loadPbr(`${assetRoot}/materials/mat_brushed_brass`, [1, 1]),
    loadPbr(`${assetRoot}/materials/mat_dark_studio_floor`, [6, 6]),
  ]);

  return {
    concrete: pbrMaterial(concrete, { metalness: 0, normalScale: 0.85, color: 0xcfc8bc }),
    walnut: pbrMaterial(walnut, { metalness: 0, normalScale: 0.65, color: 0xc9a078 }),
    brass: pbrMaterial(brass, { metalness: 0.92, normalScale: 0.35, color: 0xffe2b0 }),
    floor: pbrMaterial(floor, { metalness: 0.16, normalScale: 0.5, color: 0x7a756e }),
    leather: new THREE.MeshPhysicalMaterial({
      color: 0x6b3d28,
      roughness: 0.5,
      metalness: 0.04,
      sheen: 0.75,
      sheenColor: new THREE.Color(0xa86a42),
      sheenRoughness: 0.36,
      clearcoat: 0.16,
      clearcoatRoughness: 0.46,
      envMapIntensity: 1.05,
    }),
    obsidian: new THREE.MeshStandardMaterial({
      color: 0x2a2e34,
      roughness: 0.4,
      metalness: 0.28,
      envMapIntensity: 0.95,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0x3c424a,
      roughness: 0.32,
      metalness: 0.82,
      envMapIntensity: 1.2,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x1a222c,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.55,
      thickness: 0.04,
      transparent: true,
      opacity: 0.55,
    }),
    washi: new THREE.MeshPhysicalMaterial({
      color: 0xffe0b2,
      roughness: 0.72,
      metalness: 0,
      transmission: 0.35,
      thickness: 0.08,
      transparent: true,
      opacity: 0.92,
      emissive: new THREE.Color(0xffb86b),
      emissiveIntensity: 0.85,
      side: THREE.DoubleSide,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x1c1e22,
      roughness: 0.86,
      metalness: 0.02,
      envMapIntensity: 0.55,
    }),
    charcoal: new THREE.MeshStandardMaterial({
      color: 0x3a3e44,
      roughness: 0.62,
      metalness: 0.08,
      envMapIntensity: 0.8,
    }),
    wool: new THREE.MeshStandardMaterial({
      color: 0x2c2a28,
      roughness: 0.92,
      metalness: 0,
      envMapIntensity: 0.55,
    }),
    screen: new THREE.MeshStandardMaterial({
      color: 0x0a0c10,
      roughness: 0.22,
      metalness: 0.1,
      emissive: new THREE.Color(0x1a140e),
      emissiveIntensity: 0.35,
    }),
  };
}

export function cloneMat<T extends THREE.Material>(mat: T): T {
  return mat.clone() as T;
}
