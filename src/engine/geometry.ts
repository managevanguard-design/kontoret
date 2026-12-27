import * as THREE from "three";

export function mesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  opts?: { cast?: boolean; receive?: boolean; name?: string },
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = opts?.cast ?? true;
  m.receiveShadow = opts?.receive ?? true;
  if (opts?.name) m.name = opts.name;
  return m;
}

export function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  name?: string,
): THREE.Mesh {
  return mesh(new THREE.BoxGeometry(w, h, d), mat, { name });
}

export function roundedBox(
  w: number,
  h: number,
  d: number,
  radius: number,
  mat: THREE.Material,
  name?: string,
): THREE.Mesh {
  const r = Math.min(radius, w / 2, h / 2, d / 2);
  const shape = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: r * 0.45,
    bevelSize: r * 0.45,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -d / 2);
  geo.computeVertexNormals();
  return mesh(geo, mat, { name });
}

export function cyl(
  rTop: number,
  rBot: number,
  h: number,
  mat: THREE.Material,
  segs = 24,
  name?: string,
): THREE.Mesh {
  return mesh(new THREE.CylinderGeometry(rTop, rBot, h, segs), mat, { name });
}

export function archShape(width: number, bodyH: number, depth: number): THREE.ExtrudeGeometry {
  const hw = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(-hw, bodyH);
  shape.absarc(0, bodyH, hw, Math.PI, 0, true);
  shape.lineTo(hw, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

export function curvedScreen(width: number, height: number, radius: number, segs = 32): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius, radius, height, segs, 1, true, -width / (2 * radius), width / radius);
  geo.rotateY(Math.PI);
  return geo;
}

export function enableShadows(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
}

/** A box whose texture keeps its real size: one picture for every `size` metres, whatever the shape */
export function tiledBox(w: number, h: number, d: number, mat: THREE.MeshStandardMaterial, size = 2.6): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv, rep = mat.map?.repeat ?? new THREE.Vector2(1, 1);
  const face = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const [a, b] = face[Math.floor(i / 4)]; uv.setXY(i, (uv.getX(i) * a) / size / rep.x, (uv.getY(i) * b) / size / rep.y); }
  return mesh(geo, mat);
}
