import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { SSAOPass } from "three/examples/jsm/postprocessing/SSAOPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

export interface PostFx {
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  ssao: SSAOPass;
  setSize: (w: number, h: number) => void;
  setQuality: (level: "high" | "medium" | "low") => void;
  render: () => void;
}

export function createPostFx(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
): PostFx {
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const ssao = new SSAOPass(scene, camera, size.x, size.y);
  ssao.kernelRadius = 0.42;
  ssao.minDistance = 0.002;
  ssao.maxDistance = 0.14;
  composer.addPass(ssao);

  // A sharp glint in the polished floor can exceed what the picture buffer holds, and bloom would spread it as a black field
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "uniform sampler2D tDiffuse;varying vec2 u;void main(){vec4 c=texture2D(tDiffuse,u);if(isnan(c.r+c.g+c.b)||isinf(c.r+c.g+c.b))c=vec4(.01,.008,.006,1.);gl_FragColor=vec4(min(c.rgb,vec3(8.)),1.);}",
  }));

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.35, 0.4, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  return {
    composer,
    bloom,
    ssao,
    setSize(w, h) {
      composer.setSize(w, h);
      ssao.setSize(w, h);
      bloom.setSize(w, h);
    },
    setQuality(level) {
      if (level === "high") {
        ssao.enabled = true;
        bloom.enabled = true;
        bloom.strength = 0.35;
      } else if (level === "medium") {
        ssao.enabled = false;
        bloom.enabled = true;
        bloom.strength = 0.35;
      } else {
        ssao.enabled = false;
        bloom.enabled = false;
      }
    },
    render() {
      composer.render();
    },
  };
}
