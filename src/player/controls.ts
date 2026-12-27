import * as THREE from "three";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";

export class FirstPerson {
  readonly controls: PointerLockControls;
  readonly velocity = new THREE.Vector3();
  readonly keys = new Set<string>();
  enabled = true;
  eyeHeight = 1.65;
  bounds = { minX: -7.4, maxX: 7.4, minZ: -5.1, maxZ: 5.1 };

  constructor(
    camera: THREE.PerspectiveCamera,
    canvas: HTMLCanvasElement,
  ) {
    this.controls = new PointerLockControls(camera, canvas);
    window.addEventListener("keydown", (e) => this.keys.add(e.code));
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
  }

  lock(): void {
    if (this.enabled) this.controls.lock();
  }

  setBounds(minX: number, maxX: number, minZ: number, maxZ: number): void {
    this.bounds = { minX, maxX, minZ, maxZ };
  }

  update(dt: number): void {
    if (!this.controls.isLocked) return;
    const speed = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") ? 5.4 : 2.6;
    const forward = Number(this.keys.has("KeyW")) - Number(this.keys.has("KeyS"));
    const strafe = Number(this.keys.has("KeyD")) - Number(this.keys.has("KeyA"));
    this.controls.moveForward(forward * speed * dt);
    this.controls.moveRight(strafe * speed * dt);
    const obj = this.controls.object;
    obj.position.y = this.eyeHeight;
    obj.position.x = THREE.MathUtils.clamp(obj.position.x, this.bounds.minX, this.bounds.maxX);
    obj.position.z = THREE.MathUtils.clamp(obj.position.z, this.bounds.minZ, this.bounds.maxZ);
  }
}
