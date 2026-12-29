// Truck, traffic and trains.
import * as T from './vendor/three.min.js';
import { scene, world, canvasTexture, glow, rnd, clamp, lerp, ease, IVORY, AMBER, BOARD, TOUCH } from './core.js';
import { roads, pointOn, groundHeight, TRACK, DECK } from './city.js';

const merge = T.mergeGeometries;
/** Side profile [[z, y], ...] extruded across the width, with rounded edges. */
function profile(points, width, bevel = .08) {
  const shape = new T.Shape(points.map(([z, y]) => new T.Vector2(z, y)));
  const g = new T.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 });
  g.rotateY(-Math.PI / 2); g.translate(width / 2 - bevel, 0, 0);
  return g;
}
const block = (w, h, d, x, y, z) => { const g = new T.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const soft = (w, h, d, r, x, y, z) => { const g = new T.RoundedBoxGeometry(w, h, d, 3, r); g.translate(x, y, z); return g; };
const both = (make) => merge([make(-1), make(1)]);
const flat = (g) => (g.index ? g.toNonIndexed() : g);
const join = (...list) => merge(list.map(flat));

const paint = (color) => new T.MeshPhysicalMaterial({ color, metalness: .1, roughness: .38, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 1.9 });
const glass = new T.MeshPhysicalMaterial({ color: '#0b1016', metalness: .2, roughness: .06, clearcoat: 1, envMapIntensity: 2.6 });
const rubber = new T.MeshStandardMaterial({ color: '#141518', roughness: .85 });
const plastic = new T.MeshStandardMaterial({ color: '#1c1f23', roughness: .6 });
const chrome = new T.MeshStandardMaterial({ color: '#c3c8ce', metalness: 1, roughness: .28, envMapIntensity: 2 });
const headlight = glow('#fff1d0', 7), taillight = glow('#ff2414', 2.6);

function wheelGeometry(radius, width) {
  const tyre = new T.TorusGeometry(radius * .78, radius * .24, 10, 26); tyre.rotateY(Math.PI / 2); tyre.scale(width / (radius * .48), 1, 1);
  const rim = new T.CylinderGeometry(radius * .62, radius * .62, width * .8, 20); rim.rotateZ(Math.PI / 2);
  const parts = [];
  for (let i = 0; i < 8; i++) { const h = new T.CylinderGeometry(radius * .1, radius * .1, width * .86, 8); h.rotateZ(Math.PI / 2); const a = i / 8 * 6.283; h.translate(0, Math.cos(a) * radius * .42, Math.sin(a) * radius * .42); parts.push(h); }
  return { tyre, rim, holes: merge(parts) };
}

// --------------------------------------------------------------------- truck

export const truck = new T.Group(), body = new T.Group(), wheels = [];
export const brake = glow('#ff2414', 2.4);
{
  const add = (g, m, parent = body) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
  // cab
  add(profile([[2.15, .85], [4.62, .85], [4.7, 1.5], [4.66, 2.35], [4.28, 4.15], [3.9, 4.55], [2.15, 4.62]], 3.5, .13), paint(AMBER));
  const shield = new T.PlaneGeometry(3.05, 1.72); shield.rotateX(-.205); shield.translate(0, 3.27, 4.61);
  add(shield, glass);
  add(both((s) => { const g = new T.PlaneGeometry(1.35, 1.15); g.rotateY(s * Math.PI / 2); g.translate(s * 1.765, 3.3, 3.35); return g; }), glass);
  add(join(block(3.1, .8, .1, 0, 1.85, 4.8), block(3.62, .62, .5, 0, .92, 4.62), block(3.5, .5, 8.8, 0, .82, -.2), both((s) => block(.5, .16, 1.1, s * 1.55, 1.35, 3.1))), plastic);
  add(join(...[0, 1, 2].map((i) => block(2.6, .05, .06, 0, 1.62 + i * .22, 4.87))), chrome);
  add(both((s) => soft(.62, .34, .14, .05, s * 1.36, 1.28, 4.86)), headlight);
  add(both((s) => block(.85, .05, .1, s * 1.2, 2.32, 4.77)), glow('#ffb84a', 3));
  add(both((s) => soft(.2, .95, .42, .07, s * 2.06, 3.35, 4.2)), plastic);
  add(both((s) => block(.36, .06, .06, s * 1.9, 3.72, 4.16)), plastic);
  // wind deflector on the roof
  add(profile([[2.15, 4.6], [3.75, 4.6], [2.15, 5.55]], 2.9, .1), paint(AMBER));
  // cargo box with livery
  const side = canvasTexture(1024, 512, (g) => {
    g.fillStyle = IVORY; g.fillRect(0, 0, 1024, 512);
    Object.values(world.lines).forEach((l, i) => {
      g.strokeStyle = l.color; g.lineWidth = 17; g.beginPath();
      g.moveTo(-20, 330 + i * 24); g.lineTo(560 - i * 10, 330 + i * 24); g.lineTo(800 - i * 10, 90 + i * 24); g.lineTo(1060, 90 + i * 24); g.stroke();
    });
    g.fillStyle = BOARD; g.font = '700 104px Barlow, sans-serif';
    g.fillText('ALEXANDRU', 48, 142); g.fillText('TATAR', 48, 246);
    g.strokeStyle = 'rgb(0 0 0/.13)'; g.lineWidth = 2; for (let x = 0; x < 1024; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke(); }
    const dirt = g.createLinearGradient(0, 400, 0, 512); dirt.addColorStop(0, 'rgb(60 50 40/0)'); dirt.addColorStop(1, 'rgb(60 50 40/.4)'); g.fillStyle = dirt; g.fillRect(0, 0, 1024, 512);
  });
  add(soft(3.6, 4.1, 6.7, .09, 0, 3.25, -1.45), new T.MeshStandardMaterial({ color: IVORY, roughness: .45, envMapIntensity: 1.4 }));
  for (const s of [-1, 1]) { const g = new T.PlaneGeometry(6.5, 3.85); g.rotateY(s * Math.PI / 2); g.translate(s * 1.806, 3.26, -1.45); add(g, new T.MeshStandardMaterial({ map: side, roughness: .42, envMapIntensity: 1.3 })); }
  const back = new T.PlaneGeometry(3.42, 3.9); back.rotateY(Math.PI); back.translate(0, 3.25, -4.806);
  add(back, new T.MeshStandardMaterial({
    roughness: .42, envMapIntensity: 1.3, map: canvasTexture(512, 580, (g) => {
      g.fillStyle = '#ece7da'; g.fillRect(0, 0, 512, 580);
      g.fillStyle = 'rgb(0 0 0/.55)'; g.fillRect(254, 0, 4, 580);
      g.fillStyle = '#8d9196'; for (const x of [196, 306]) { g.fillRect(x, 14, 9, 552); g.fillRect(x - 12, 330, 34, 12); }
      for (const y of [60, 280, 500]) { g.fillRect(0, y, 34, 12); g.fillRect(478, y, 34, 12); }
      g.fillStyle = BOARD; g.font = '700 190px Barlow, sans-serif'; g.textAlign = 'center'; g.fillText('A', 98, 250); g.fillText('T', 412, 250);
      for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#d8372b' : '#f2f2ee'; g.fillRect(i * 32, 548, 32, 18); }
      const dirt = g.createLinearGradient(0, 380, 0, 580); dirt.addColorStop(0, 'rgb(50 42 34/0)'); dirt.addColorStop(1, 'rgb(50 42 34/.45)'); g.fillStyle = dirt; g.fillRect(0, 0, 512, 580);
    }),
  }));
  add(join(block(3.5, .28, .26, 0, .72, -4.78), both((s) => block(.09, .5, 3, s * 1.72, .8, -.1))), plastic);
  add(both((s) => soft(.62, .24, .12, .04, s * 1.35, 1.02, -4.86)), brake);
  add(both((s) => block(.14, .1, .06, s * 1.68, 5.2, -4.82)), taillight);
  const plate = new T.PlaneGeometry(.95, .22); plate.rotateY(Math.PI); plate.translate(0, .74, -4.92);
  add(plate, new T.MeshStandardMaterial({ map: canvasTexture(256, 60, (g) => { g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 256, 60); g.fillStyle = '#1b4db3'; g.fillRect(0, 0, 24, 60); g.fillStyle = '#111'; g.font = '700 46px Barlow, sans-serif'; g.textAlign = 'center'; g.fillText('KA AT 53', 140, 47); }) }));
  add(both((s) => profile([[1.75, 1.05], [1.95, 1.75], [2.6, 1.95], [3.3, 1.95], [3.9, 1.75], [4.1, 1.05]].map(([z, y]) => [z, y - .08]), .12, .02).translate(s * 1.76, 0, 0)), plastic);

  const parts = wheelGeometry(.78, .56);
  for (const [x, z] of [[-1.52, 2.95], [1.52, 2.95], [-1.52, -2.75], [1.52, -2.75]]) {
    const w = new T.Group(), tyre = new T.Group();
    add(parts.tyre, rubber, tyre); add(parts.rim, chrome, tyre); add(parts.holes, rubber, tyre);
    w.position.set(x, .78, z); w.add(tyre); w.front = z > 0; w.tyre = tyre;
    wheels.push(w); truck.add(w);
  }
  truck.add(body);
  scene.add(truck);
}
export const beams = new T.SpotLight('#ffe9c4', 900, 95, .46, .75, 1.7);
beams.position.set(0, 2, 5); beams.target.position.set(0, -.6, 34);
truck.add(beams, beams.target);

// ------------------------------------------------------------------- traffic

const CARS = TOUCH ? 22 : 40, LANE = 5.2;
export const cars = [];
{
  let k = 0;
  while (cars.length < CARS) {
    const r = roads[k++ % roads.length];
    if (r.length < 250) continue;
    const dir = k % 2 ? 1 : -1;
    cars.push({ road: r, dir, side: dir, s: 40 + rnd() * (r.length - 60), v: 0, top: 13 + rnd() * 9, x: 0, z: 0, y: 0, heading: 0, wait: 0, px: 0, pz: 0 });
  }
}
const paints = ['#d9dce0', '#1b1d21', '#7d8288', '#25364f', '#7c1a1c', '#c9c3b4', '#38505a', '#e8e8e6'];
const fleet = (() => {
  const wheel = wheelGeometry(.46, .32), at = (g) => join(...[[-1.05, 1.75], [1.05, 1.75], [-1.05, -1.7], [1.05, -1.7]].map(([x, z]) => flat(g.clone()).translate(x, .46, z)));
  const smooth = (points, z) => { // eased interpolation through [z, value] pairs
    const k = Math.max(1, points.findIndex(([q]) => q >= z)), [a, va] = points[k - 1], [b, vb] = points[k], t = clamp((z - a) / (b - a), 0, 1);
    return lerp(va, vb, t * t * (3 - 2 * t));
  };
  /** Skin over cross-sections: `ring(z)` returns the right half as [x, y] from bottom to top. */
  const loft = (slices, ring) => {
    const p = [], idx = [], rows = slices.map(ring), n = rows[0].length * 2;
    rows.forEach((half, i) => [...half, ...half.map(([x, y]) => [-x, y]).reverse()].forEach(([x, y]) => p.push(x, y, slices[i])));
    for (let i = 1; i < rows.length; i++) for (let k = 0; k < n; k++) { const a = (i - 1) * n + k, b = (i - 1) * n + (k + 1) % n; idx.push(a, b, a + n, b, b + n, a + n); }
    for (const [row, flip] of [[0, true], [rows.length - 1, false]]) for (let k = 1; k < n - 1; k++) { const o = row * n; idx.push(o, ...(flip ? [o + k + 1, o + k] : [o + k, o + k + 1])); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3));
    g.setIndex(idx); g.computeVertexNormals();
    g.setAttribute('uv', new T.BufferAttribute(new Float32Array(p.length / 3 * 2), 2));
    return g;
  };
  const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  const deck = [[-3.05, .98], [-2.8, 1.3], [-1.8, 1.42], [.9, 1.4], [1.6, 1.32], [2.6, 1.08], [3, .8]];
  const wide = [[-3.05, .86], [-2.6, 1.1], [-1.2, 1.18], [1.6, 1.18], [2.5, 1.08], [3, .8]];
  const shell = loft([...steps(-3.05, -2.6, 6), ...steps(-2.5, 2.4, 22), ...steps(2.5, 3, 7)], (z) => {
    const w = smooth(wide, z), t = smooth(deck, z), low = .42 + .12 * Math.max(0, Math.abs(z) - 2.4);
    return [[w * .5, low], [w * .93, low + .02], [w * .985, low + .14], [w, lerp(low, t, .45)], [w * .985, lerp(low, t, .7)], [w * .95, t - .09], [w * .88, t - .02], [w * .6, t + .02], [w * .2, t + .035]];
  });
  const top = [[-2.45, 1.36], [-1.9, 1.72], [-1.2, 2], [-.4, 2.07], [.2, 2.02], [.75, 1.75], [1.5, 1.34]];
  const cabinRing = (grow, from) => (z) => {
    const h = Math.max(1.36, smooth(top, z)) + grow, k = clamp((h - 1.34) / .72, 0, 1), w = 1.04 + grow;
    const x = (y) => w - .24 * clamp((y - 1.34) / .72, 0, 1), y0 = Math.min(h - .01, from);
    return [[x(y0) * .5, y0], [x(y0), y0], [x(lerp(y0, h, .5)), lerp(y0, h, .5)], [x(h) * lerp(1, .97, k), h - .07 * k], [x(h) * .88, h - .015 * k], [x(h) * .4, h + .01]];
  };
  const cabin = loft(steps(-2.45, 1.5, 24), cabinRing(0, 1.3));
  const roof = loft(steps(-1.45, .25, 10), cabinRing(.012, 1.955));
  const arches = join(...[-1.7, 1.75].flatMap((z) => [-1, 1].map((k) => { const g = new T.CylinderGeometry(.56, .56, .1, 24); g.rotateZ(Math.PI / 2); g.translate(k * 1.135, .5, z); return g; })));
  const trim = join(arches, block(1.5, .2, .1, 0, .62, 2.93), block(1.7, .16, .1, 0, .56, -3), both((k) => soft(.24, .15, .16, .05, k * 1.2, 1.46, .95)), block(2.2, .1, 4.4, 0, .43, 0));
  const layers = [
    [join(shell, roof), paint('#ffffff'), true], [trim, plastic], [flat(cabin), glass], [at(wheel.tyre), rubber], [at(wheel.rim), chrome],
    [both((s) => soft(.46, .13, .3, .05, s * .72, .84, 2.8)), headlight], [both((s) => soft(.6, .12, .2, .04, s * .62, 1, -2.98)), taillight],
  ];
  return layers.map(([g, m, tinted]) => {
    const mesh = new T.InstancedMesh(g, m, CARS);
    if (tinted) cars.forEach((_, i) => mesh.setColorAt(i, new T.Color(paints[i * 5 % paints.length])));
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  });
})();
const m4 = new T.Matrix4(), quat = new T.Quaternion(), euler = new T.Euler(0, 0, 0, 'YXZ'), one = new T.Vector3(1, 1, 1), at = new T.Vector3();
export function updateCars(dt, player) {
  for (const c of cars) {
    // look ahead for the player and for other cars
    let free = 60;
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
    const check = (x, z) => {
      const ax = x - c.x, az = z - c.z, ahead = ax * fx + az * fz;
      if (ahead > 0 && ahead < free && Math.abs(ax * fz - az * fx) < 2.9) free = ahead;
    };
    if (player.y < 3) check(player.x, player.z);
    if (c.wait < 3) for (const o of cars) if (o !== c) check(o.x, o.z);
    const goal = c.hit > 0 ? 0 : clamp((free - 9) * 1.2, 0, c.top);
    c.hit = Math.max(0, (c.hit ?? 0) - dt);
    c.wait = goal < 1 ? c.wait + dt : Math.max(0, c.wait - dt * .7); // impatience solves gridlock at crossings
    c.v = lerp(c.v, goal, ease(goal < c.v ? 3.5 : 1, dt));
    c.s += c.dir * c.v * dt;
    if (c.s > c.road.length - 7) c.dir = -1; else if (c.s < 7) c.dir = 1;
    c.side = lerp(c.side, c.dir, ease(1.8, dt)); // U-turn at the end of the line
    c.px *= Math.exp(-1.2 * dt); c.pz *= Math.exp(-1.2 * dt);
    const p = pointOn(c.road.path, c.s), o = c.side * LANE;
    c.x = p.x - p.dz * o + c.px; c.z = p.z + p.dx * o + c.pz;
    const want = Math.atan2(p.dx, p.dz) + (1 - c.side) * Math.PI / 2;
    c.heading = want;
    const h = groundHeight(c.x, c.z), slope = groundHeight(c.x + fx * 1.5, c.z + fz * 1.5) - groundHeight(c.x - fx * 1.5, c.z - fz * 1.5);
    c.y = h; c.pitch = lerp(c.pitch ?? 0, -Math.atan2(slope, 3), ease(10, dt));
  }
  cars.forEach((c, i) => {
    m4.compose(at.set(c.x, c.y, c.z), quat.setFromEuler(euler.set(c.pitch, c.heading, 0)), one);
    fleet.forEach((mesh) => mesh.setMatrixAt(i, m4));
  });
  fleet.forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; });
}

// -------------------------------------------------------------------- trains

const trains = [];
{
  const hull = profile([[-5.9, .5], [5.9, .5], [5.9, 3.6], [5.6, 3.95], [-5.6, 3.95], [-5.9, 3.6]], 3, .22);
  const windows = canvasTexture(1024, 128, (g) => {
    g.fillStyle = '#05070a'; g.fillRect(0, 0, 1024, 128);
    for (let i = 0; i < 8; i++) {
      const x = i * 128 + 8, r = g.createLinearGradient(0, 0, 0, 128); r.addColorStop(0, '#fff4d8'); r.addColorStop(1, '#a88554');
      g.fillStyle = r; g.beginPath(); g.roundRect(x, 10, 112, 108, 10); g.fill();
      g.fillStyle = 'rgb(20 16 14/.85)'; // passengers
      for (let k = 0; k < 2; k++) if ((i * 7 + k * 3) % 5 < 3) { const px = x + 26 + k * 52; g.beginPath(); g.arc(px, 66, 11, 0, 7); g.fill(); g.beginPath(); g.roundRect(px - 18, 78, 36, 44, 12); g.fill(); }
    }
  });
  const windowMaterial = new T.MeshBasicMaterial({ map: windows, color: new T.Color(1.7, 1.7, 1.7) });
  const silver = new T.MeshPhysicalMaterial({ color: '#c9ced4', metalness: .75, roughness: .32, clearcoat: .6, envMapIntensity: 1.8 });
  const band = both((s) => { const g = new T.PlaneGeometry(10.8, 1.25); g.rotateY(s * Math.PI / 2); g.translate(s * 1.515, 2.75, 0); return g; });
  const stripe = both((s) => block(.05, .34, 11.4, s * 1.51, 1.55, 0));
  const under = join(block(2.4, .5, 9.5, 0, .35, 0), block(1.8, .22, 5, 0, 4.08, 0));
  roads.forEach((r, n) => {
    if (r.length < 250) return;
    const units = [0, 1, 2, 3].map((i) => {
      const g = new T.Group();
      for (const [geo, mat] of [[hull, silver], [band, windowMaterial], [stripe, glow(r.color, 1.8)], [under, plastic]]) { const o = new T.Mesh(geo, mat); o.castShadow = mat === silver; g.add(o); }
      if (i === 0 || i === 3) {
        const e = i ? -1 : 1, front = new T.Mesh(new T.PlaneGeometry(2.2, 1.3), glass), lamps = new T.Mesh(both((s) => block(.36, .16, .08, s * .95, 1.35, e * 5.95)), i ? taillight : headlight);
        front.position.set(0, 2.75, e * 6.13); if (i) front.rotation.y = Math.PI;
        g.add(front, lamps);
      }
      scene.add(g);
      return g;
    });
    trains.push({ path: r.path, length: r.length, cars: units, s: 60 + n * 37, dir: 1, speed: 24 + n * 2, v: 0 });
  });
}
export function updateTrains(dt) {
  for (const t of trains) {
    const left = t.dir > 0 ? t.length - 2 - t.s : t.s - 54; // brake into the terminus
    t.v = lerp(t.v, clamp(left * .5 + 1, 1, t.speed), ease(1.2, dt));
    t.s += t.dir * t.v * dt;
    if (t.s > t.length - 2 || t.s < 54) { t.dir *= -1; t.v = 0; t.s = clamp(t.s, 54, t.length - 2); }
    t.cars.forEach((c, i) => {
      const p = pointOn(t.path, t.s - i * 12.5);
      c.position.set(p.x - p.dz * TRACK, DECK + .1, p.z + p.dx * TRACK);
      c.rotation.y = Math.atan2(p.dx, p.dz);
    });
  }
}
