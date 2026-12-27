import * as THREE from "three";

export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x2a221c);

  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(14, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x2c241e, side: THREE.BackSide }),
  );
  envScene.add(shell);

  const warmPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 4.2),
    new THREE.MeshBasicMaterial({ color: 0xffc48a }),
  );
  warmPanel.position.set(0, 4.6, -4.2);
  warmPanel.lookAt(0, 0.4, 0);
  envScene.add(warmPanel);

  const warmFill = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 3),
    new THREE.MeshBasicMaterial({ color: 0xe0a060 }),
  );
  warmFill.position.set(-5.2, 2.6, 2.4);
  warmFill.lookAt(0, 1, 0);
  envScene.add(warmFill);

  const warmSide = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 2.4),
    new THREE.MeshBasicMaterial({ color: 0xc8894a }),
  );
  warmSide.position.set(3.4, 2.2, 4.2);
  warmSide.lookAt(0, 1, 0);
  envScene.add(warmSide);

  const coolWindow = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 4.6),
    new THREE.MeshBasicMaterial({ color: 0x3a5678 }),
  );
  coolWindow.position.set(6.2, 2.8, 0);
  coolWindow.lookAt(0, 1.4, 0);
  envScene.add(coolWindow);

  const floorBounce = new THREE.Mesh(
    new THREE.CircleGeometry(9, 24),
    new THREE.MeshBasicMaterial({ color: 0x3a2e26 }),
  );
  floorBounce.rotation.x = -Math.PI / 2;
  floorBounce.position.y = -1.2;
  envScene.add(floorBounce);

  const target = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  envScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat.dispose();
    }
  });
  return target.texture;
}
