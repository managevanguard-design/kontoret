import * as THREE from "three";

type Std = THREE.MeshStandardMaterial;
export interface MaterialLibrary {
  floor: Std; concrete: Std; brass: Std; rug: Std; leather: Std;
  /** Smooth veneer for furniture */
  walnut: Std;
  /** Boards standing upright, one picture for each 1.6 m */
  walnutWall: Std;
  /** The same boards lying down, for the rolling ceiling */
  walnutBeam: Std;
  obsidian: Std; steel: Std; rubber: Std; charcoal: Std; wool: Std;
  glass: THREE.MeshPhysicalMaterial;
}

const loader = new THREE.TextureLoader();
interface Opts { repeat?: [number, number]; upright?: boolean; ao?: boolean; metal?: boolean; color?: number; normal: number; env: number; roughness?: number; metalness?: number }

/** One texture set. The settings follow VISUAL_UPGRADE_SPEC.md, sections 2 and 3. */
async function pbr(root: string, name: string, o: Opts): Promise<Std> {
  const get = async (part: string, srgb = false): Promise<THREE.Texture> => {
    const t = await loader.loadAsync(`${root}/materials/${name}_${part}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16;
    t.repeat.set(...(o.repeat ?? [1, 1]));
    if (o.upright) { t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; }
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [map, normalMap, roughnessMap, aoMap, metalnessMap] = await Promise.all([get("albedo", true), get("normal_gl"), get("roughness"), o.ao ? get("ao") : null, o.metal ? get("metalness") : null]);
  return new THREE.MeshStandardMaterial({
    map, normalMap, roughnessMap, aoMap, metalnessMap, color: o.color ?? 0xffffff, roughness: o.roughness ?? 1, metalness: o.metalness ?? 0,
    normalScale: new THREE.Vector2(o.normal, o.normal), envMapIntensity: o.env,
  });
}

export async function loadMaterials(root: string): Promise<MaterialLibrary> {
  const [floor, concrete, brass, rug, leather, walnut, walnutWall, walnutBeam] = await Promise.all([
    pbr(root, "floor_polished_concrete", { repeat: [6, 4.4], ao: true, color: 0xb4aea6, normal: 0.1, env: 0.42, roughness: 1.35 }),
    pbr(root, "wall_dark_concrete", { ao: true, color: 0x6b6660, normal: 0.7, env: 0.3 }),
    pbr(root, "metal_brushed_brass", { upright: true, metal: true, metalness: 1, color: 0xd9b47a, normal: 0.5, env: 1 }),
    pbr(root, "rug_dark_woven", { repeat: [3, 3], ao: true, color: 0xd8a684, normal: 1, env: 0.15 }),
    pbr(root, "leather_dark_tufted", { repeat: [9, 2], color: 0xd8b49c, normal: 0.9, env: 0.45 }),
    pbr(root, "smoked_walnut", { normal: 0.5, env: 0.35, roughness: 0.9 }),
    pbr(root, "wall_walnut_slats", { upright: true, ao: true, normal: 0.8, env: 0.35, roughness: 0.85 }),
    pbr(root, "wall_walnut_slats", { repeat: [1, 1], normal: 0.6, env: 0.35, roughness: 0.85 }),
  ]);
  return {
    floor, concrete, brass, rug, leather, walnut, walnutWall, walnutBeam,
    obsidian: new THREE.MeshStandardMaterial({
      color: 0x0c0e12,
      roughness: 0.42,
      metalness: 0.18,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0x1a1d22,
      roughness: 0.38,
      metalness: 0.72,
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
    rubber: new THREE.MeshStandardMaterial({
      color: 0x111214,
      roughness: 0.86,
      metalness: 0.02,
    }),
    charcoal: new THREE.MeshStandardMaterial({
      color: 0x2a2d32,
      roughness: 0.62,
      metalness: 0.08,
    }),
    wool: new THREE.MeshStandardMaterial({
      color: 0x1c1e22,
      roughness: 0.92,
      metalness: 0,
    }),
  };
}

