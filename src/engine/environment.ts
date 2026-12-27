import * as THREE from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { assetUrl } from "./assets";

/** Night reflections from the harbour picture. It is never shown as a background. */
export async function nightEnvironment(renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
  const hdr = await new RGBELoader().loadAsync(assetUrl("hdri/shanghai_bund_2k.hdr"));
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer), out = pmrem.fromEquirectangular(hdr).texture;
  hdr.dispose(); pmrem.dispose();
  return out;
}

const vertexShader = "varying float h;varying vec3 n;varying vec3 v;void main(){h=uv.y;n=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}";
const fragmentShader = "uniform vec3 c;uniform float o;varying float h;varying vec3 n;varying vec3 v;void main(){float f=pow(abs(dot(normalize(n),normalize(v))),1.5);gl_FragColor=vec4(c,o*pow(h,1.4)*f);}";
/** Haze below a lamp. The top of the cone is its origin. */
export function lightCone(top: number, bottom: number, height: number, opacity: number): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const g = new THREE.CylinderGeometry(top, bottom, height, 48, 1, true); g.translate(0, -height / 2, 0);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(0xffb86b) }, o: { value: opacity } }, vertexShader, fragmentShader }));
  m.renderOrder = 10; m.raycast = () => undefined;
  return m;
}
