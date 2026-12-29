// The world: sky, roads, buildings, trees, lamps, ramps. One map pixel is one metre.
import * as T from './vendor/three.min.js';
import { world, stations, scene, mirror, photo, canvasTexture, glow, rnd, clamp, lerp, FOG, SUN, AMBER, TOUCH } from './core.js';

const [asphaltMap, asphaltNormal, asphaltRough, pavingMap, pavingNormal, grassMap, grassNormal, brickMap, plasterMap, skyMap, skyLight] = await Promise.all([
  photo('asphalt'), photo('asphalt-normal', { data: true }), photo('asphalt-rough', { data: true }), photo('paving'), photo('paving-normal', { data: true }),
  photo('grass'), photo('grass-normal', { data: true }), photo('brick'), photo('plaster'), photo('sky'), new T.HDRLoader().loadAsync('textures/sky.hdr'),
]);

// ---------------------------------------------------------------- sky, light

skyLight.mapping = T.EquirectangularReflectionMapping;
scene.environment = skyLight;
scene.environmentIntensity = .34;
skyMap.wrapT = T.ClampToEdgeWrapping; skyMap.generateMipmaps = false; skyMap.minFilter = T.LinearFilter; skyMap.needsUpdate = true;
export const sky = new T.Mesh(new T.SphereGeometry(2400, 32, 24), new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, fog: false,
  uniforms: { map: { value: skyMap }, haze: { value: FOG }, sun: { value: SUN } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D map; uniform vec3 haze, sun; varying vec3 d;
    void main(){
      vec3 n = normalize(d);
      float v = asin(clamp(n.y, -1., 1.)) / 3.14159265;            // 0 at the horizon, .5 straight up
      vec3 c = texture2D(map, vec2(atan(n.z, n.x) / 6.2831853 + .5, clamp((v + .0195) / .5195, 0., 1.))).rgb;
      c = mix(vec3(dot(c, vec3(.3, .5, .2))), c, .8);
      c = c * c * vec3(.62, .75, .92) + c * vec3(.06, .085, .12);   // darker and bluer than the photo
      c = mix(haze * .95 + vec3(.55, .26, .08) * pow(max(dot(normalize(vec3(n.x, 0., n.z)), normalize(vec3(sun.x, 0., sun.z))), 0.), 5.), c, smoothstep(-.005, .1, n.y));
      gl_FragColor = vec4(c, 1.);
    }`,
}));
sky.frustumCulled = false;
scene.add(sky);
scene.add(new T.HemisphereLight('#8ea4d8', '#3b322c', .55));
export const sun = new T.DirectionalLight('#ffb98a', 1.5);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(TOUCH ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 10, far: 420 });
sun.shadow.bias = -.0006; sun.shadow.normalBias = .06;
scene.add(sun, sun.target);
export function moveSun(x, z) { // snapped, so shadow edges do not crawl
  const g = 6; x = Math.round(x / g) * g; z = Math.round(z / g) * g;
  sun.target.position.set(x, 0, z);
  sun.position.set(x, 0, z).addScaledVector(SUN, 210);
}

// ------------------------------------------------------------------- helpers

/** Collects quads that share a material into one mesh. */
class Batch {
  constructor() { this.p = []; this.u = []; this.c = []; this.i = []; }
  quad(corners, uvs, color = [1, 1, 1]) {
    const b = this.p.length / 3;
    corners.forEach((c, k) => { this.p.push(c[0], c[1], c[2]); this.u.push(uvs[k][0], uvs[k][1]); this.c.push(...color); });
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  /** Box walls (and top) with UVs from `uv(width, side)` -> [u0, v0, u1, v1]. */
  box(x0, y0, z0, x1, y1, z1, uv, color, top = true) {
    const f = (w, side) => { const [a, b, c, d] = uv(w, side); return [[a, b], [c, b], [c, d], [a, d]]; };
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], f(x1 - x0, 0), color);
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], f(x1 - x0, 1), color);
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], f(z1 - z0, 2), color);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], f(z1 - z0, 3), color);
    if (top) this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [[x0 / 6, z1 / 6], [x1 / 6, z1 / 6], [x1 / 6, z0 / 6], [x0 / 6, z0 / 6]], color);
  }
  mesh(material, { cast = true, receive = true } = {}) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('uv', new T.BufferAttribute(new Float32Array(this.u), 2));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(this.c), 3));
    g.setIndex(this.i);
    g.computeVertexNormals();
    const m = new T.Mesh(g, material);
    m.castShadow = cast; m.receiveShadow = receive;
    scene.add(m);
    return m;
  }
}
const metres = (scale) => (w) => [0, 0, w / scale, 1];

export function scatter(geometry, material, list, { cast = true, receive = false } = {}) {
  const mesh = new T.InstancedMesh(geometry, material, list.length), m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
  list.forEach(({ x, y = 0, z, scale = 1, tall = scale, turn = 0, color }, i) => {
    mesh.setMatrixAt(i, m.compose(new T.Vector3(x, y, z), q.setFromEuler(e.set(0, turn, 0)), new T.Vector3(scale, tall, scale)));
    if (color) mesh.setColorAt(i, color);
  });
  mesh.castShadow = cast; mesh.receiveShadow = receive; mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

// --------------------------------------------------------------------- roads

export const ROAD = 11, WALK = 5, TURN = 27; // half width of the road, width of the pavement, radius of turning circles

function densify(points, radius = 26) {
  const out = [{ x: points[0][0], z: points[0][1] }];
  const to = (x, z) => {
    const a = out.at(-1), n = Math.max(1, Math.round(Math.hypot(x - a.x, z - a.z) / 2));
    for (let i = 1; i <= n; i++) out.push({ x: lerp(a.x, x, i / n), z: lerp(a.z, z, i / n) });
  };
  for (let i = 1; i < points.length - 1; i++) {
    const b = points[i];
    const toward = (p) => {
      const k = Math.min(radius / Math.hypot(p[0] - b[0], p[1] - b[1]), .5);
      return [lerp(b[0], p[0], k), lerp(b[1], p[1], k)];
    };
    const s = toward(points[i - 1]), e = toward(points[i + 1]);
    to(...s);
    for (let j = 1; j <= 16; j++) {
      const t = j / 16, q = (k) => (1 - t) ** 2 * s[k] + 2 * t * (1 - t) * b[k] + t * t * e[k];
      out.push({ x: q(0), z: q(1) });
    }
  }
  to(...points.at(-1));
  out.forEach((p, i) => {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z);
    p.dx = (b.x - a.x) / l; p.dz = (b.z - a.z) / l;
    p.s = i ? out[i - 1].s + Math.hypot(p.x - out[i - 1].x, p.z - out[i - 1].z) : 0;
  });
  return out;
}
export function pointOn(path, s) {
  let a = 0, b = path.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (path[m].s <= s) a = m; else b = m; }
  const p = path[a], q = path[b], t = clamp((s - p.s) / (q.s - p.s || 1), 0, 1);
  return { x: lerp(p.x, q.x, t), z: lerp(p.z, q.z, t), dx: lerp(p.dx, q.dx, t), dz: lerp(p.dz, q.dz, t) };
}
export const roads = world.routes.map((r, i) => ({ id: i, line: r.line, color: world.lines[r.line].color, path: densify(r.points) }));
roads.forEach((r) => { r.length = r.path.at(-1).s; });

// spatial hash, because the city asks for the nearest road many thousand times
const HASH = 30, roadHash = new Map(), roadPoints = [];
roads.forEach((r) => r.path.forEach((p) => {
  const q = { ...p, color: r.color, line: r.line, road: r.id };
  roadPoints.push(q);
  const k = `${Math.floor(p.x / HASH)},${Math.floor(p.z / HASH)}`;
  if (!roadHash.has(k)) roadHash.set(k, []);
  roadHash.get(k).push(q);
}));
export function nearestRoad(x, z, except = -1) {
  let best = null, d = Infinity;
  const test = (list) => { for (const p of list) { if (p.road === except) continue; const q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < d) { d = q; best = p; } } };
  const cx = Math.floor(x / HASH), cz = Math.floor(z / HASH);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) test(roadHash.get(`${cx + i},${cz + j}`) ?? []);
  if ((!best || d > HASH * HASH) && except < 0) test(roadPoints);
  return { point: best, distance: Math.sqrt(d) };
}
const crossing = (r, x, z, reach) => nearestRoad(x, z, r.id).distance < reach;

/** Strip along a path between two offsets (and heights). `keep` can leave gaps. */
function strip(batch, r, o0, o1, y0, y1, scale, color, keep = () => true) {
  const at = (p, o, y) => [p.x - p.dz * o, y, p.z + p.dx * o];
  const across = Math.hypot(o1 - o0, y1 - y0);
  for (let i = 1; i < r.path.length; i++) {
    const a = r.path[i - 1], b = r.path[i], mid = (o0 + o1) / 2;
    if (!keep((a.x + b.x) / 2 - a.dz * mid, (a.z + b.z) / 2 + a.dx * mid, (a.s + b.s) / 2)) continue;
    batch.quad([at(a, o0, y0), at(a, o1, y1), at(b, o1, y1), at(b, o0, y0)], [[0, a.s / scale], [across / scale, a.s / scale], [across / scale, b.s / scale], [0, b.s / scale]], color);
  }
}

const NOISE = `
  float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + 1.), f.x), f.y); }`;
/** Wet surface: puddles from noise, planar reflection from the mirror pass. */
function wet(material, amount) {
  material.envMapIntensity = .3;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, mirror.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mirrorMatrix; varying vec4 vMirror; varying vec3 vGround;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wp4 = modelMatrix * vec4(transformed, 1.); vGround = wp4.xyz; vMirror = mirrorMatrix * wp4;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D tMirror; uniform float mirrorOn; varying vec4 vMirror; varying vec3 vGround;${NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float puddle = smoothstep(.5, .68, vnoise(vGround.xz * .06) * .75 + vnoise(vGround.xz * .31) * .3) * ${amount.toFixed(2)};
        diffuseColor.rgb *= mix(.72, .4, puddle);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor * .8, .07, puddle);')
      .replace('#include <opaque_fragment>', `
        if (mirrorOn > .5) {
          vec3 toEye = normalize(cameraPosition - vGround);
          float fresnel = .035 + .965 * pow(1. - clamp(toEye.y, 0., 1.), 4.);
          vec2 bump = (texture2D(normalMap, vNormalMapUv).xy - .5) * mix(.05, .006, puddle);
          vec2 m = vMirror.xy / vMirror.w + bump;
          float blur = mix(3.2, .4, puddle);
          vec3 r = vec3(0.);
          for (int i = 0; i < 5; i++) r += textureLod(tMirror, m + vec2(0., float(i - 2) * .009 * blur), blur).rgb;
          outgoingLight = mix(outgoingLight, r / 5., fresnel * mix(.5, .95, puddle));
        }
        #include <opaque_fragment>`);
  };
  return material;
}

{
  const road = new Batch(), walk = new Batch(), kerb = new Batch(), paint = new Batch(), lamp = new Map();
  roads.forEach((r, i) => {
    const y = .02 + i * .006;
    strip(road, r, -ROAD, ROAD, y, y, 9, [1, 1, 1]);
    const open = (x, z) => !crossing(r, x, z, ROAD + .3);
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-ROAD - WALK, -ROAD] : [ROAD, ROAD + WALK];
      strip(walk, r, a, b, .2, .2, 5, [1, 1, 1], open);
      strip(kerb, r, s < 0 ? -ROAD : ROAD, s < 0 ? -ROAD + .01 : ROAD - .01, s < 0 ? .2 : .2, .0, 3, [1, 1, 1], open);
      strip(kerb, r, s * (ROAD + WALK), s * (ROAD + WALK) + .01, .2, 0, 3, [.7, .7, .7], open);
      // line colour as a light strip in the kerb
      if (!lamp.has(r.color)) lamp.set(r.color, new Batch());
      strip(lamp.get(r.color), r, s * (ROAD + .02) - .13, s * (ROAD + .02) + .13, .225, .225, 1, [1, 1, 1], open);
      strip(paint, r, s * (ROAD - .9) - .11, s * (ROAD - .9) + .11, y + .03, y + .03, 1, [1, 1, 1], open);
    }
    strip(paint, r, -.13, .13, y + .03, y + .03, 1, [1, 1, 1], (x, z, s) => s % 12 < 5 && open(x, z));
  });
  // turning circles at the end of every line
  for (const r of roads) for (const p of [r.path[0], r.path.at(-1)]) {
    for (let i = 0; i < 40; i++) {
      const at = (k, d) => [p.x + Math.cos(k / 40 * 6.28319) * d, .012, p.z + Math.sin(k / 40 * 6.28319) * d], q = [at(i, 0), at(i, TURN), at(i + 1, TURN), at(i + 1, 0)];
      road.quad(q, q.map((c) => [c[0] / 9, c[2] / 9]));
    }
  }
  // zebra crossings next to every stop
  for (const s of stations) {
    if (s.hidden) continue;
    const { point: p } = nearestRoad(s.x, s.z);
    for (const d of [-13, 13]) {
      const cx = s.x + p.dx * d, cz = s.z + p.dz * d;
      if (nearestRoad(cx, cz).distance > 1 || nearestRoad(cx, cz, p.road).distance < ROAD + 4) continue;
      for (let o = -ROAD + 1.6; o < ROAD - 1.4; o += 1.5) {
        const at = (u, v) => [cx + p.dx * v - p.dz * u, .1, cz + p.dz * v + p.dx * u];
        paint.quad([at(o, -1.7), at(o + .75, -1.7), at(o + .75, 1.7), at(o, 1.7)], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
    }
  }
  const surface = { side: T.DoubleSide };
  mirror.hidden.push(
    road.mesh(wet(new T.MeshStandardMaterial({ map: asphaltMap, normalMap: asphaltNormal, roughnessMap: asphaltRough, color: '#9fa3aa', ...surface }), 1), { cast: false }),
    walk.mesh(wet(new T.MeshStandardMaterial({ map: pavingMap, normalMap: pavingNormal, roughness: .8, color: '#a3a6ad', ...surface }), .55), { cast: false }),
    kerb.mesh(new T.MeshStandardMaterial({ color: '#77797c', roughness: .9, ...surface }), { cast: false }),
    paint.mesh(new T.MeshStandardMaterial({ color: '#c9ccd0', roughness: .55, transparent: true, opacity: .8, ...surface }), { cast: false }));
  for (const [color, batch] of lamp) { const m = glow(color, 1.35); m.side = T.DoubleSide; mirror.hidden.push(batch.mesh(m, { cast: false, receive: false })); }

  grassMap.repeat.setScalar(520); grassNormal.repeat.setScalar(520);
  const ground = new T.Mesh(new T.PlaneGeometry(5200, 5200), new T.MeshStandardMaterial({ map: grassMap, normalMap: grassNormal, roughness: 1, color: '#6d7a68', envMapIntensity: .6 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(500, -.02, 530); ground.receiveShadow = true;
  scene.add(ground);
  mirror.hidden.push(ground);
}

// ----------------------------------------------------------------- buildings

/** One facade tile set: 8 x 8 windows as colour, glow, roughness and height. */
function facade({ base, wall, frame, w, h, glass, lit, metal = 0, blinds = .3 }) {
  const N = 8, C = 128, size = N * C;
  const layers = Object.fromEntries(['color', 'light', 'surface', 'height'].map((k) => {
    const c = document.createElement('canvas'); c.width = c.height = size;
    return [k, c.getContext('2d')];
  }));
  const { color, light, surface, height } = layers;
  if (base) { const p = color.createPattern(base.image, 'repeat'); color.fillStyle = p; color.fillRect(0, 0, size, size); color.globalCompositeOperation = 'multiply'; }
  color.fillStyle = wall; color.fillRect(0, 0, size, size); color.globalCompositeOperation = 'source-over';
  light.fillStyle = '#000'; light.fillRect(0, 0, size, size);
  surface.fillStyle = `rgb(0,${metal ? 90 : 225},${metal * 255})`; surface.fillRect(0, 0, size, size); // g rough, b metal
  height.fillStyle = '#fff'; height.fillRect(0, 0, size, size);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = x * C + (C - w * C) / 2, py = y * C + (C - h * C) * .45, pw = w * C, ph = h * C;
    color.fillStyle = frame; color.fillRect(px - 4, py - 4, pw + 8, ph + 8);
    if (!metal) { color.fillStyle = 'rgb(0 0 0/.35)'; color.fillRect(px - 6, py + ph + 7, pw + 12, 5); color.fillStyle = '#b9b6ae'; color.fillRect(px - 8, py + ph + 2, pw + 16, 5); }
    const g = color.createLinearGradient(0, py, 0, py + ph);
    g.addColorStop(0, glass); g.addColorStop(1, '#0b0e13');
    color.fillStyle = g; color.fillRect(px, py, pw, ph);
    surface.fillStyle = 'rgb(0,22,150)'; surface.fillRect(px, py, pw, ph);
    height.fillStyle = '#333'; height.fillRect(px, py, pw, ph);
    if (rnd() < lit) {
      const warm = ['#ffcf8a', '#ffdca6', '#ffc172', '#f3ead6', '#cfe0ff'][Math.floor(rnd() * 5)], k = .35 + rnd() * .65;
      const room = light.createRadialGradient(px + pw * (.3 + rnd() * .4), py + ph * .12, 3, px + pw / 2, py + ph * .4, ph * 1.1);
      room.addColorStop(0, warm); room.addColorStop(1, '#241406');
      light.globalAlpha = k; light.fillStyle = room; light.fillRect(px, py, pw, ph);
      light.fillStyle = 'rgb(20 12 6/.75)'; // furniture and people
      for (let i = 0; i < 3; i++) { const fw = pw * (.1 + rnd() * .25), fh = ph * (.12 + rnd() * .38); light.fillRect(px + rnd() * (pw - fw), py + ph - fh, fw, fh); }
      if (rnd() < blinds) { light.fillStyle = 'rgb(60 42 24/.8)'; light.fillRect(px, py, pw, ph * (.2 + rnd() * .5)); }
      if (rnd() < blinds) { light.fillStyle = 'rgb(90 60 34/.7)'; light.fillRect(px, py, pw * .22, ph); light.fillRect(px + pw * .78, py, pw * .22, ph); }
      light.globalAlpha = 1;
    }
    for (const c of [color, light]) { c.fillStyle = c === color ? frame : '#000'; c.fillRect(px + pw / 2 - 2, py, 4, ph); if (!metal) c.fillRect(px, py + ph * .3, pw, 3); }
  }
  const tex = (c, data) => { const t = new T.CanvasTexture(c.canvas); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (!data) t.colorSpace = T.SRGBColorSpace; return t; };
  const rm = tex(surface, true);
  return new T.MeshStandardMaterial({
    map: tex(color), emissiveMap: tex(light), emissive: '#fff', emissiveIntensity: 1.5, roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1,
    bumpMap: tex(height, true), bumpScale: 3, vertexColors: true, envMapIntensity: 2.2,
  });
}
/** Lit shop fronts for the ground floor. */
function shops() {
  const N = 8, C = 256, W = N * C, H = 256;
  const names = ['CAFE', 'BAKERY', 'BOOKS', 'BAR', 'RAMEN', 'RECORDS', 'FLOWERS', 'PIZZA'], tone = ['#ffd49a', '#ffe7bf', '#ffb56b', '#ff8f7a', '#ffc98c', '#a9d4ff', '#ffd9e0', '#ffbe70'];
  const paint = (lightOnly) => canvasTexture(W, H, (g) => {
    g.fillStyle = lightOnly ? '#000' : '#2a2c30'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < N; i++) {
      const x = i * C, shut = i % 4 === 3;
      if (!lightOnly) { g.fillStyle = '#1a1c1f'; g.fillRect(x + 8, 62, C - 16, 186); }
      if (!shut) {
        const room = g.createLinearGradient(0, 70, 0, 240); room.addColorStop(0, tone[i]); room.addColorStop(1, '#4a2a12');
        g.fillStyle = lightOnly ? room : '#111'; g.fillRect(x + 16, 70, C - 32, 172);
        g.fillStyle = 'rgb(30 16 8/.8)';
        for (let k = 0; k < 7; k++) { const h = 26 + (k * 37 + i * 19) % 70; g.fillRect(x + 22 + k * 30, 242 - h, 20, h); }
        g.fillStyle = lightOnly ? '#000' : '#33363b'; g.fillRect(x + C * .62, 70, 6, 172); g.fillRect(x + 16, 104, C - 32, 4);
      } else if (!lightOnly) { for (let y = 70; y < 242; y += 9) { g.fillStyle = y % 18 ? '#4a4d52' : '#3b3e43'; g.fillRect(x + 16, y, C - 32, 8); } }
      g.fillStyle = lightOnly ? (shut ? '#000' : tone[i]) : '#e9e4d8'; g.font = '700 38px Barlow, sans-serif'; g.textAlign = 'center';
      g.fillText(names[i], x + C / 2, 46);
    }
  }, { repeat: true });
  return new T.MeshStandardMaterial({ map: paint(false), emissiveMap: paint(true), emissive: '#fff', emissiveIntensity: 1.9, roughness: .45, metalness: .1, envMapIntensity: 1.5 });
}

const CELL = 40, grid = new Map();
export const buildingAt = (x, z, r) => (grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []).find((b) => x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r);
const trees = [], firs = [];
{
  const styles = [
    { m: facade({ wall: '#27313d', frame: '#3b444f', w: .94, h: .9, glass: '#31485e', lit: .34, metal: .7, blinds: .15 }), cell: 4.4, tall: true },
    { m: facade({ base: brickMap, wall: '#d9b9a6', frame: '#d8d2c4', w: .46, h: .62, glass: '#232c38', lit: .38 }), cell: 4.2 },
    { m: facade({ base: plasterMap, wall: '#ded3c0', frame: '#6a5a4b', w: .44, h: .6, glass: '#222a34', lit: .36 }), cell: 4.2 },
    { m: facade({ base: plasterMap, wall: '#9aa1aa', frame: '#2b2f35', w: .82, h: .5, glass: '#2a3948', lit: .42, blinds: .4 }), cell: 4.4, tall: true },
  ].map((s) => ({ ...s, batch: new Batch() }));
  const shop = new Batch(), roof = new Batch(), trim = new Map(), beacons = [];
  const tint = new T.Color(), white = new T.Color('#ffffff');
  for (let gx = -170; gx < 1180; gx += 29) for (let gz = -120; gz < 1190; gz += 29) {
    const x = gx + rnd() * 7, z = gz + rnd() * 7, w = 8.5 + rnd() * 4.5, d = 8.5 + rnd() * 4.5;
    const { point, distance } = nearestRoad(x, z);
    const gap = Math.min(...[[-w, -d], [w, -d], [-w, d], [w, d], [0, -d], [0, d], [w, 0], [-w, 0]].map(([a, b]) => nearestRoad(x + a, z + b).distance));
    const clear = stations.every((s) => Math.hypot(s.x - x, s.z - z) > (s.hidden ? 42 : 30)) && Math.hypot(x - 46, z - 90) > 52;
    const city = distance < 78 && x > 20 && x < 990 && z > 30 && z < 1040;
    if (city && clear && gap > ROAD + WALK + .8 && rnd() < .9) {
      const want = 16 + rnd() ** 2 * 62 * clamp(1.5 - Math.hypot(x - 420, z - 540) / 620, .35, 1.2);
      const pick = want > 38 ? styles[rnd() < .6 ? 0 : 3] : styles[[1, 2, 3, 1, 2][Math.floor(rnd() * 5)]];
      const h = 5 + Math.round((want - 5) / pick.cell) * pick.cell, b = { x0: x - w, x1: x + w, z0: z - d, z1: z + d, h };
      tint.set(point.color).lerp(white, .8).multiplyScalar(.8 + rnd() * .3);
      const color = tint.toArray(), ou = Math.floor(rnd() * 8), ov = Math.floor(rnd() * 8);
      const windows = (top, bottom) => (width, side) => { const n = Math.max(1, Math.round(width / pick.cell)); const u = ou + side * 3; return [u / 8, ov / 8, (u + n) / 8, (ov + (top - bottom) / pick.cell) / 8]; };
      shop.box(b.x0 + .25, 0, b.z0 + .25, b.x1 - .25, 5, b.z1 - .25, (width, side) => { const n = Math.max(1, Math.round(width / 7)); return [(ou + side * 2) / 8, 0, (ou + side * 2 + n) / 8, 1]; }, [1, 1, 1], false);
      const setback = h > 44 ? 5 + Math.round((h - 5) * .7 / pick.cell) * pick.cell : h;
      pick.batch.box(b.x0, 5, b.z0, b.x1, setback, b.z1, windows(setback, 5), color, false);
      const deck = (x0, z0, x1, z1, y) => { // roof, parapet, machinery
        roof.box(x0 - .25, y, z0 - .25, x1 + .25, y + .9, z1 + .25, metres(6), [.62, .63, .66]);
        for (let i = 0; i < 3; i++) { const ax = lerp(x0 + 2, x1 - 4, rnd()), az = lerp(z0 + 2, z1 - 4, rnd()), s = 1 + rnd() * 1.6; roof.box(ax, y + .9, az, ax + s * 1.5, y + 1.6 + rnd() * 1.4, az + s, metres(6), [.45, .47, .5]); }
      };
      deck(b.x0, b.z0, b.x1, b.z1, setback);
      if (h > setback) { pick.batch.box(b.x0 + 2.4, setback + .9, b.z0 + 2.4, b.x1 - 2.4, h, b.z1 - 2.4, windows(h, setback), color, false); deck(b.x0 + 2.4, b.z0 + 2.4, b.x1 - 2.4, b.z1 - 2.4, h); }
      if (h > 48) { roof.box(x - .15, h, z - .15, x + .15, h + 9, z + .15, metres(6), [.5, .5, .5]); beacons.push({ x, y: h + 9.2, z }); }
      if (rnd() < .4) { // district colour as a roof line
        if (!trim.has(point.color)) trim.set(point.color, new Batch());
        const t = trim.get(point.color), y = setback + .35;
        t.box(b.x0 - .32, y, b.z0 - .32, b.x1 + .32, y + .22, b.z1 + .32, metres(1), [1, 1, 1], false);
      }
      for (let cx = Math.floor((b.x0 - 4) / CELL); cx <= Math.floor((b.x1 + 4) / CELL); cx++) for (let cz = Math.floor((b.z0 - 4) / CELL); cz <= Math.floor((b.z1 + 4) / CELL); cz++) {
        const k = `${cx},${cz}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(b);
      }
    } else if (clear) {
      for (let i = 0; i < (city ? 1 : 3); i++) {
        const tx = x + rnd() * 24 - 12, tz = z + rnd() * 24 - 12, s = .8 + rnd() * .6;
        if (nearestRoad(tx, tz).distance > ROAD + WALK + 3 && Math.hypot(tx - 46, tz - 90) > 42 && !buildingAt(tx, tz, 3)) (city || rnd() < .4 ? trees : firs).push({ x: tx, z: tz, scale: s, turn: rnd() * 6 });
      }
    }
  }
  styles.forEach((s) => s.batch.mesh(s.m));
  shop.mesh(shops());
  roof.mesh(new T.MeshStandardMaterial({ map: plasterMap, vertexColors: true, roughness: .95 }));
  for (const [color, t] of trim) t.mesh(glow(color, 1.3), { cast: false, receive: false });
  scatter(new T.SphereGeometry(.35, 8, 6), glow('#ff2a1c', 5), beacons, { cast: false });
}

// --------------------------------------------------------------------- trees

{
  const leaves = (dark, light, needle) => canvasTexture(256, 256, (g) => {
    for (let i = 0; i < (needle ? 420 : 210); i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 104, k = rnd();
      g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(needle ? Math.PI / 2 + (rnd() - .5) : rnd() * 6.283);
      g.fillStyle = k < .5 ? dark : light; g.globalAlpha = .9;
      g.beginPath(); g.ellipse(0, 0, needle ? 15 : 13, needle ? 2.2 : 5.5, 0, 0, 7); g.fill(); g.restore();
    }
  });
  const foliage = (texture) => {
    const m = new T.MeshStandardMaterial({ map: texture, alphaTest: .4, side: T.DoubleSide, roughness: .9, vertexColors: true, envMapIntensity: .8 });
    // light the crown as one volume instead of as single cards
    m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); };
    return m;
  };
  const crown = (cards, place) => {
    const p = [], n = [], u = [], c = [], idx = [], q = new T.Quaternion(), v = new T.Vector3();
    for (let i = 0; i < cards; i++) {
      const { x, y, z, size, out, shade } = place(i / cards);
      q.setFromEuler(new T.Euler(rnd() * 6, rnd() * 6, rnd() * 6));
      const b = p.length / 3;
      for (const [a, d] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        v.set(a * size, d * size, 0).applyQuaternion(q);
        p.push(x + v.x, y + v.y, z + v.z); n.push(...out); u.push((a + 1) / 2, (d + 1) / 2); c.push(shade, shade, shade);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new T.BufferGeometry();
    for (const [k, list, s] of [['position', p, 3], ['normal', n, 3], ['uv', u, 2], ['color', c, 3]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(list), s));
    g.setIndex(idx);
    return g;
  };
  const round = crown(44, () => {
    const a = rnd() * 6.283, e = Math.acos(1 - 2 * rnd()), r = .55 + rnd() * .45, o = [Math.sin(e) * Math.cos(a), Math.cos(e), Math.sin(e) * Math.sin(a)];
    return { x: o[0] * r * 3.4, y: 7.6 + o[1] * r * 3.1, z: o[2] * r * 3.4, size: 1.7, out: o, shade: clamp(.55 + o[1] * .3 + r * .25, .3, 1.1) };
  });
  const fir = crown(52, (t) => {
    const a = rnd() * 6.283, r = (1 - t) * 3 * (.5 + rnd() * .5), o = new T.Vector3(Math.cos(a), .5, Math.sin(a)).normalize().toArray();
    return { x: Math.cos(a) * r, y: 2 + t * 11, z: Math.sin(a) * r, size: 1.75 - t, out: o, shade: .5 + t * .45 };
  });
  const bark = new T.MeshStandardMaterial({ color: '#4b3b2e', roughness: 1 });
  const trunk = new T.CylinderGeometry(.18, .36, 6, 7); trunk.translate(0, 3, 0);
  scatter(round, foliage(leaves('#2f5a2c', '#5f8a3f')), trees);
  scatter(fir, foliage(leaves('#1d3f2c', '#3a6241', true)), firs);
  scatter(trunk, bark, [...trees, ...firs]);
}

// ------------------------------------------------- hills around the city

{
  const ring = 150, rows = 22, p = [], c = [], idx = [], low = new T.Color('#33402f'), high = new T.Color('#4c5262'), mix = new T.Color();
  const wave = (x, z) => Math.sin(x * .0061 + 1) * Math.cos(z * .0053) + .5 * Math.sin(x * .017 + z * .013) + .25 * Math.sin(x * .041 - z * .037) + .12 * Math.sin(x * .093 + z * .08);
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= ring; i++) {
    const a = i / ring * 6.28318, r = 830 + j * 62, x = 500 + Math.cos(a) * r, z = 530 + Math.sin(a) * r, t = j / rows;
    const y = Math.max(-1, Math.sin(Math.min(1, t * 1.5) * Math.PI / 2) * (95 + wave(x, z) * 75) - 6) * (j ? 1 : 0) - 1;
    p.push(x, y, z); mix.copy(low).lerp(high, clamp(y / 150, 0, 1)); c.push(mix.r, mix.g, mix.b);
    if (i && j) { const k = j * (ring + 1) + i, l = k - ring - 1; idx.push(l - 1, k - 1, l, l, k - 1, k); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('color', new T.BufferAttribute(new Float32Array(c), 3));
  g.setIndex(idx); g.computeVertexNormals();
  scene.add(new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide })));
}

// -------------------------------------------------------------- street lamps

const lampHeads = [];
{
  const list = [];
  roads.forEach((r) => {
    let side = 1;
    for (let s = 12; s < r.length - 4; s += 30) {
      const p = pointOn(r.path, s), o = side * (ROAD + 1.1), x = p.x - p.dz * o, z = p.z + p.dx * o;
      side = -side;
      if (crossing(r, x, z, ROAD + 1.5) || lampHeads.some((l) => Math.hypot(l.x - x, l.z - z) < 14)) continue;
      const nx = p.dz * Math.sign(o), nz = -p.dx * Math.sign(o); // towards the road
      list.push({ x, z, turn: Math.atan2(nx, nz) });
      lampHeads.push({ x: x + nx * 3.4, z: z + nz * 3.4 });
    }
  });
  const pole = new T.CylinderGeometry(.1, .17, 10, 8); pole.translate(0, 5, 0);
  const arm = new T.CylinderGeometry(.07, .08, 3.6, 6); arm.rotateX(Math.PI / 2 - .06); arm.translate(0, 10, 1.75);
  const head = new T.BoxGeometry(.5, .16, 1.3); head.translate(0, 10.1, 3.5);
  const bulb = new T.BoxGeometry(.4, .04, 1.1); bulb.translate(0, 10, 3.5);
  scatter(T.mergeGeometries([pole, arm, head]), new T.MeshStandardMaterial({ color: '#3c4147', metalness: .8, roughness: .45 }), list);
  scatter(bulb, glow('#ffd9a0', 9), list, { cast: false });
  const pool = new T.PlaneGeometry(27, 27); pool.rotateX(-Math.PI / 2);
  mirror.hidden.push(scatter(pool, new T.MeshBasicMaterial({
    color: '#ffb866', transparent: true, opacity: .34, blending: T.AdditiveBlending, depthWrite: false,
    map: canvasTexture(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 2, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(.35, '#777'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }),
  }), lampHeads.map((l) => ({ x: l.x, y: .26, z: l.z })), { cast: false }));
}
// a few real lights travel along with the truck and sit in the closest lamps
const lampLights = Array.from({ length: TOUCH ? 2 : 4 }, () => { const l = new T.PointLight('#ffc98a', 0, 34, 1.6); scene.add(l); return l; });
export function updateLamps(x, z) {
  const near = lampHeads.map((l) => [(l.x - x) ** 2 + (l.z - z) ** 2, l]).sort((a, b) => a[0] - b[0]);
  lampLights.forEach((light, i) => {
    const [d, l] = near[i];
    light.position.set(l.x, 9.6, l.z);
    light.intensity = 260 * clamp(1.25 - Math.sqrt(d) / 48, 0, 1);
  });
}

// --------------------------------------------------------------------- ramps

const RAMP = { long: 15, wide: 7, high: 4.6 };
const ramps = [[740, 730], [392, 600], [735, 305], [762, 508], [622, 980], [385, 980], [640, 90], [385, 730], [920, 880], [330, 660]].map(([x, z]) => nearestRoad(x, z).point);
{
  const { long: L, wide: W, high: H } = RAMP;
  const plate = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#8b8f94'; g.fillRect(0, 0, 512, 512);
    g.fillStyle = 'rgb(255 255 255/.16)';
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { g.save(); g.translate(x * 16 + 8, y * 16 + 8); g.rotate((x + y) % 2 ? .78 : -.78); g.fillRect(-5, -1.5, 10, 3); g.restore(); }
    for (const x of [0, 448]) { g.save(); g.beginPath(); g.rect(x, 0, 64, 512); g.clip(); g.fillStyle = '#17191c'; g.fillRect(x, 0, 64, 512); g.fillStyle = AMBER; for (let y = -64; y < 576; y += 64) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 64, y + 40); g.lineTo(x + 64, y + 72); g.lineTo(x, y + 32); g.fill(); } g.restore(); }
  });
  const batch = new Batch();
  for (const r of ramps) {
    const at = (u, y, v) => [r.x + r.dx * v + r.dz * u, y, r.z + r.dz * v - r.dx * u], uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    batch.quad([at(W, .05, -L), at(-W, .05, -L), at(-W, H, 0), at(W, H, 0)], uv);
    batch.quad([at(-W, .05, L), at(W, .05, L), at(W, H, 0), at(-W, H, 0)], uv);
    for (const s of [-1, 1]) batch.quad([at(s * W, 0, -L), at(s * W, 0, L), at(s * W, H, 0), at(s * W, H, 0)], [[.2, 0], [.8, 0], [.5, .3], [.5, .3]], [.4, .4, .42]);
  }
  batch.mesh(new T.MeshStandardMaterial({ map: plate, metalness: .55, roughness: .42, side: T.DoubleSide, vertexColors: true }));
}
export function groundHeight(x, z) {
  for (const r of ramps) {
    const along = (x - r.x) * r.dx + (z - r.z) * r.dz, side = (x - r.x) * r.dz - (z - r.z) * r.dx;
    if (Math.abs(along) < RAMP.long && Math.abs(side) < RAMP.wide) return RAMP.high * (1 - Math.abs(along) / RAMP.long);
  }
  return 0;
}

// ------------------------------------------------------------ elevated track

export const TRACK = 19, DECK = 12;
{
  const beam = new Batch(), rail = new Batch(), pillars = [];
  for (const r of roads) {
    if (r.length < 250) continue;
    const c = [.8, .8, .82];
    strip(beam, r, TRACK - 1.7, TRACK + 1.7, DECK, DECK, 4, c);
    strip(beam, r, TRACK + .9, TRACK - .9, DECK - 1.6, DECK - 1.6, 4, c);
    strip(beam, r, TRACK - .9, TRACK - 1.7, DECK - 1.6, DECK, 4, c);
    strip(beam, r, TRACK + 1.7, TRACK + .9, DECK, DECK - 1.6, 4, c);
    for (const o of [-.75, .75]) strip(rail, r, TRACK + o - .09, TRACK + o + .09, DECK + .16, DECK + .16, 1, c);
    for (let s = 14; s < r.length; s += 34) {
      const p = pointOn(r.path, s), x = p.x - p.dz * TRACK, z = p.z + p.dx * TRACK;
      if (nearestRoad(x, z).distance > ROAD + 1.5) pillars.push({ x, z });
    }
  }
  const concrete = new T.MeshStandardMaterial({ map: plasterMap, color: '#a4a7ab', roughness: .9, side: T.DoubleSide });
  beam.mesh(concrete);
  rail.mesh(new T.MeshStandardMaterial({ color: '#aeb4bb', metalness: .9, roughness: .3, side: T.DoubleSide }), { cast: false });
  const pillar = new T.CylinderGeometry(.75, .95, DECK - 1.5, 14); pillar.translate(0, (DECK - 1.5) / 2, 0);
  const cap = new T.CylinderGeometry(1.7, .8, 1.3, 14); cap.translate(0, DECK - 2.1, 0);
  scatter(T.mergeGeometries([pillar, cap]), concrete, pillars, { receive: true });
}

// ---------------------------------------------------------------------- rain

const rainClock = { value: 0 }, rainEye = { value: new T.Vector3() };
{
  const n = TOUCH ? 700 : 1800, p = new Float32Array(n * 6), e = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const x = rnd() * 70, y = rnd() * 40, z = rnd() * 70; p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(p, 3));
  g.setAttribute('end', new T.BufferAttribute(e, 1));
  const rain = new T.LineSegments(g, new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time: rainClock, eye: rainEye },
    vertexShader: `uniform float time; uniform vec3 eye; attribute float end; varying float a;
      void main(){ vec3 q = position; q.y -= time * 34.; q = mod(q - eye, vec3(70., 40., 70.)) - vec3(35., 16., 35.) + eye;
        q.y += end * .75; q.x += end * .06; a = .2 * (1. - smoothstep(12., 34., distance(q, eye)));
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
    fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(.68, .75, .88, a); }',
  }));
  rain.frustumCulled = false;
  scene.add(rain);
  mirror.hidden.push(rain);
}
export function updateSky(eye, clock) {
  sky.position.set(eye.x, 0, eye.z);
  rainClock.value = clock % 1000; rainEye.value.copy(eye);
}
