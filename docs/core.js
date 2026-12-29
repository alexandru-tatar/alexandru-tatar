// Shared data, maths, scene and render pipeline.
import * as T from './vendor/three.min.js';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
export const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const TOUCH = matchMedia('(pointer: coarse)').matches;
export const IVORY = '#f5f1e6', AMBER = '#ffb81f', BOARD = '#121417';

let seed = 11;
export const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

export const world = await (await fetch('world.json')).json();
await Promise.all([document.fonts.load('700 40px Barlow'), document.fonts.load('600 40px Barlow')]).catch(() => {});

export const SAVE = 'night-shift';
export const progress = { found: [], score: 0, time: 0, finished: false };
try { Object.assign(progress, JSON.parse(localStorage.getItem(SAVE)) ?? {}); } catch { /* storage is optional */ }
export const save = () => { try { localStorage.setItem(SAVE, JSON.stringify(progress)); } catch { /* storage is optional */ } };
export const stations = world.stations.map((s) => ({ ...s, z: s.y, lit: progress.found.includes(s.name) }));

// ------------------------------------------------------------------ renderer

const canvas = document.querySelector('#view');
let gl;
try {
  gl = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
} catch (error) {
  document.querySelector('.lede').textContent = 'This game needs WebGL, which is switched off or missing in this browser. The same map is on my GitHub profile.';
  document.querySelector('.actions').hidden = document.querySelector('#keys').hidden = true;
  throw error;
}
export const renderer = gl;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;

export const FOG = new T.Color('#465061');
export const scene = new T.Scene();
scene.fog = new T.FogExp2(FOG, .0021);
export const camera = new T.PerspectiveCamera(58, 1, .5, 3000);
export const SUN = new T.Vector3(.78, .3, .62).normalize(); // matches the glow in the sky image

export const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const loader = new T.TextureLoader();
export async function photo(name, { data = false } = {}) {
  const t = await loader.loadAsync(`textures/${name}.webp`);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = anisotropy;
  if (!data) t.colorSpace = T.SRGBColorSpace;
  return t;
}
export function canvasTexture(w, h, draw, { data = false, repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), c);
  const t = new T.CanvasTexture(c);
  if (!data) t.colorSpace = T.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}
export const glow = (color, power = 2) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(power) });

// ------------------------------------------- mirror for wet roads (y = 0 plane)

export const mirror = {
  hidden: [], // meshes that must not appear in the reflection
  camera: new T.PerspectiveCamera(),
  target: new T.WebGLRenderTarget(16, 16, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }),
  uniforms: { tMirror: { value: null }, mirrorMatrix: { value: new T.Matrix4() }, mirrorOn: { value: 1 } },
  render() {
    const m = this.camera, look = new T.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position);
    m.up.set(0, 1, 0).applyQuaternion(camera.quaternion); m.up.y *= -1;
    m.position.set(camera.position.x, -camera.position.y, camera.position.z);
    m.lookAt(look.x, -look.y, look.z);
    m.far = camera.far;
    m.updateMatrixWorld();
    m.projectionMatrix.copy(camera.projectionMatrix);
    m.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.uniforms.mirrorMatrix.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1)
      .multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const seen = this.hidden.filter((o) => o.visible);
    seen.forEach((o) => { o.visible = false; });
    this.uniforms.tMirror.value = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, m);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = true;
    this.uniforms.tMirror.value = this.target.texture;
    seen.forEach((o) => { o.visible = true; });
  },
};

// --------------------------------------------------------------- post effects

const composer = new T.EffectComposer(renderer, new T.WebGLRenderTarget(16, 16, { type: T.HalfFloatType, samples: TOUCH ? 2 : 4 }));
composer.addPass(new T.RenderPass(scene, camera));
const bloom = new T.UnrealBloomPass(new T.Vector2(16, 16), .3, .5, 1);
composer.addPass(bloom);
composer.addPass(new T.OutputPass());
const lens = new T.ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, rush: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, rush; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main(){
      vec2 d = vUv - .5; float r = dot(d, d);
      vec3 c = vec3(0.);
      // a little radial blur at speed, sharp in the middle
      for (int i = 0; i < 5; i++) c += texture2D(tDiffuse, vUv - d * r * rush * float(i) * .035).rgb;
      c /= 5.;
      c *= 1. - r * .85;
      c += (hash(vUv) - .5) * .022;
      gl_FragColor = vec4(c, 1.);
    }`,
});
composer.addPass(lens);

// quality drops step by step when a machine cannot keep up
export const quality = { level: TOUCH ? 1 : 2, ratio: Math.min(devicePixelRatio, TOUCH ? 1.25 : 1.5) };
export function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(quality.ratio);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(quality.ratio);
  composer.setSize(w, h);
  mirror.target.setSize(Math.round(w * quality.ratio * .45), Math.round(h * quality.ratio * .45));
  mirror.uniforms.mirrorOn.value = quality.level > 1 ? 1 : 0;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
export function lowerQuality() {
  if (quality.level > 1) quality.level = 1;
  else if (quality.ratio > .8) quality.ratio = Math.max(.75, quality.ratio - .4);
  else quality.level = 0;
  resize();
}
addEventListener('resize', resize);
resize();

export function draw(time, rush) {
  camera.updateMatrixWorld();
  if (quality.level > 1) mirror.render();
  if (quality.level === 0) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
  lens.uniforms.time.value = time % 10;
  lens.uniforms.rush.value = REDUCED ? 0 : rush;
  composer.render();
}
