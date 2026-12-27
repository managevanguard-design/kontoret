import * as THREE from "three";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";

export class FirstPerson {
  readonly controls: PointerLockControls;
  readonly velocity = new THREE.Vector3();
  readonly keys = new Set<string>();
  enabled = true;
  eyeHeight = 1.65;
  private bounds: number[] = [-7, 7, -5, 5];
  private colliders: [number, number, number, number][] = [];

  constructor(
    camera: THREE.PerspectiveCamera,
    canvas: HTMLCanvasElement,
  ) {
    this.controls = new PointerLockControls(camera, canvas);
    window.addEventListener("keydown", (e) => { if (this.controls.isLocked) this.keys.add(e.code); });
    window.addEventListener("blur", () => this.keys.clear());
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
  }

  lock(): void {
    if (this.enabled) this.controls.lock();
  }

  setRoom(bounds: number[], colliders: [number, number, number, number][]): void {
    this.bounds = bounds;
    this.colliders = colliders;
  }

  private blocked(x: number, z: number): boolean {
    const r = 0.26;
    return this.colliders.some(([a, b, c, d]) => x > a - r && x < b + r && z > c - r && z < d + r);
  }

  update(dt: number): void {
    if (!this.controls.isLocked) return this.keys.clear();
    const down = (...c: string[]) => Number(c.some((k) => this.keys.has(k)));
    let f = down("KeyW", "ArrowUp") - down("KeyS", "ArrowDown"), s = down("KeyD", "ArrowRight") - down("KeyA", "ArrowLeft");
    const l = Math.hypot(f, s), speed = down("ShiftLeft", "ShiftRight") ? 5.4 : 2.9, k = 1 - Math.exp(-dt * 11);
    if (l > 1) { f /= l; s /= l; }
    this.velocity.x += (s * speed - this.velocity.x) * k;
    this.velocity.z += (f * speed - this.velocity.z) * k;
    const o = this.controls.object, x0 = o.position.x, z0 = o.position.z, free = this.blocked(x0, z0);
    this.controls.moveForward(this.velocity.z * dt);
    this.controls.moveRight(this.velocity.x * dt);
    const x1 = THREE.MathUtils.clamp(o.position.x, this.bounds[0], this.bounds[1]), z1 = THREE.MathUtils.clamp(o.position.z, this.bounds[2], this.bounds[3]);
    // Slide along furniture instead of stopping
    o.position.x = free || !this.blocked(x1, z0) ? x1 : x0;
    o.position.z = free || !this.blocked(o.position.x, z1) ? z1 : z0;
    o.position.y = this.eyeHeight;
  }
}
