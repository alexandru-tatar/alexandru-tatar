// Night Shift: the README transit map as an open world. This file holds the rules.
// core.js renders, city.js builds the world, vehicles.js everything with wheels.
import * as T from './vendor/three.min.js';
import { world, stations, progress, save, SAVE, scene, camera, draw, quality, lowerQuality, mirror, canvasTexture, glow, clamp, lerp, ease, REDUCED, TOUCH, IVORY, AMBER, BOARD } from './core.js';
import { roads, nearestRoad, pointOn, buildingAt, groundHeight, moveSun, updateLamps, updateSky, scatter, ROAD } from './city.js';
import { truck, body, wheels, brake, cars, updateCars, updateTrains } from './vehicles.js';

const $ = (q) => document.querySelector(q);
const CAPTURE = new URLSearchParams(location.search).has('capture'); // stepped by hand, for screenshots

// ------------------------------------------------------------------ stations

function drawBadge(g, s, cx, cy, r, lit) {
  const color = world.lines[s.line].color;
  g.beginPath(); g.arc(cx, cy, r, 0, 7);
  g.fillStyle = lit ? IVORY : '#2b3037'; g.fill();
  g.lineWidth = r * .16; g.strokeStyle = lit ? color : '#7d848d'; g.stroke();
  if (s.icon) {
    const size = r * 1.12;
    g.save(); g.translate(cx - size / 2, cy - size / 2); g.scale(size / 24, size / 24);
    g.fillStyle = lit ? s.color : '#8b929b'; g.fill(new Path2D(s.icon)); g.restore();
  } else {
    g.font = '700 100px Barlow, sans-serif';
    const size = Math.min(r * 1.05, r * 1.35 / (g.measureText(s.text).width / 100));
    g.font = `700 ${size}px Barlow, sans-serif`;
    g.textAlign = 'center'; g.fillStyle = lit ? BOARD : '#8b929b';
    g.fillText(s.text, cx, cy + size * .35);
  }
}
const signTexture = (s) => canvasTexture(320, 320, (g) => {
  drawBadge(g, s, 160, 122, 104, s.lit);
  g.font = '700 44px Barlow, sans-serif'; g.textAlign = 'center';
  const w = Math.min(312, g.measureText(s.name).width + 34);
  g.fillStyle = s.lit ? world.lines[s.line].color : BOARD;
  g.beginPath(); g.roundRect(160 - w / 2, 246, w, 60, 14); g.fill();
  g.fillStyle = s.lit ? BOARD : IVORY;
  g.fillText(s.name, 160, 291, 290);
});
// Light columns are cards that turn towards the camera, soft at the edges.
const beamTexture = canvasTexture(64, 256, (g) => {
  const across = g.createLinearGradient(0, 0, 64, 0);
  [[0, '#000'], [.35, '#333'], [.5, '#fff'], [.65, '#333'], [1, '#000']].forEach(([p, c]) => across.addColorStop(p, c));
  g.fillStyle = across; g.fillRect(0, 0, 64, 256);
  const up = g.createLinearGradient(0, 0, 0, 256); up.addColorStop(0, '#000'); up.addColorStop(1, '#fff');
  g.globalCompositeOperation = 'multiply'; g.fillStyle = up; g.fillRect(0, 0, 64, 256);
});
const beamGeometry = new T.PlaneGeometry(9, 150); beamGeometry.translate(0, 75, 0);
const signGeometry = new T.PlaneGeometry(1, 1);
const steel = new T.MeshStandardMaterial({ color: '#4a5057', metalness: .8, roughness: .4 });
const masts = [];
stations.forEach((s) => {
  const color = world.lines[s.line].color, { point: p } = nearestRoad(s.x, s.z);
  s.group = new T.Group();
  s.group.position.set(s.x, 0, s.z);
  s.reach = s.big ? 19 : 15;
  s.ring = new T.Mesh(new T.RingGeometry(s.reach - 2.6, s.reach - 2.2, 72), glow(s.lit ? color : '#dfe6f0', s.lit ? 1.4 : .9));
  s.ring.rotation.x = -Math.PI / 2; s.ring.position.y = .24;
  s.beam = new T.Mesh(beamGeometry, new T.MeshBasicMaterial({ color, map: beamTexture, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, opacity: .3, fog: false }));
  s.beam.visible = !s.lit && !s.hidden;
  // the sign stands on a mast next to the road, on the corner at crossings
  s.size = s.big ? 10.5 : 8;
  const out = ROAD + 2.4, side = s.hidden ? 0 : -out, along = s.hidden ? 0 : nearestRoad(s.x, s.z, p.road).distance < 2 ? out : 0;
  s.sign = new T.Mesh(signGeometry, new T.MeshBasicMaterial({ map: signTexture(s), color: '#d4d4d4', transparent: true, alphaTest: .3 }));
  s.sign.position.set(-p.dz * side + p.dx * along, s.big ? 11.5 : 9.6, p.dx * side + p.dz * along);
  masts.push({ x: s.x + s.sign.position.x, z: s.z + s.sign.position.z, tall: s.sign.position.y - s.size * .3 });
  s.group.add(s.ring, s.beam, s.sign);
  scene.add(s.group);
});
{
  const mast = new T.CylinderGeometry(.16, .22, 1, 10); mast.translate(0, .5, 0);
  scatter(mast, steel, masts);
}

// ------------------------------------------------------------------- parcels

const parcels = [];
{
  const cube = new T.RoundedBoxGeometry(2, 1.7, 2.3, 2, .06);
  const card = new T.MeshStandardMaterial({
    roughness: .85, map: canvasTexture(256, 256, (g) => {
      g.fillStyle = '#b98a57'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 500; i++) { g.fillStyle = `rgb(${i % 2 ? '255 230 190' : '70 40 15'}/.06)`; g.fillRect(Math.random() * 256, Math.random() * 256, 40, 1); }
      g.fillStyle = AMBER; g.fillRect(108, 0, 40, 256);
      g.fillStyle = '#f2efe6'; g.fillRect(20, 150, 72, 50); g.fillStyle = '#222'; for (let i = 0; i < 14; i++) g.fillRect(26 + i * 4.4, 158, 1 + i % 3, 22);
    }),
  });
  roads.forEach((r) => {
    for (let s = 45; s < r.length - 20; s += 58) {
      const p = pointOn(r.path, s), o = (parcels.length % 3 - 1) * 5.5;
      const x = p.x - p.dz * o, z = p.z + p.dx * o;
      if (groundHeight(x, z) || stations.some((q) => Math.hypot(q.x - x, q.z - z) < 14)) continue;
      const m = new T.Mesh(cube, card);
      m.castShadow = true; m.position.set(x, 2, z);
      scene.add(m);
      parcels.push({ m, x, z, wait: 0 });
    }
  });
}

const arrow = new T.Mesh(new T.ConeGeometry(.55, 1.9, 4), new T.MeshBasicMaterial({ color: AMBER, depthTest: false, fog: false }));
arrow.geometry.rotateX(Math.PI / 2); arrow.geometry.scale(1, .35, 1);
arrow.renderOrder = 5;
scene.add(arrow);
mirror.hidden.push(arrow);

// ----------------------------------------------------------------- particles

const MAX = 700, sparks = Array.from({ length: MAX }, () => ({ life: 0 }));
const sparkGeometry = new T.BufferGeometry();
const sparkPos = new Float32Array(MAX * 3).fill(-999), sparkCol = new Float32Array(MAX * 3);
sparkGeometry.setAttribute('position', new T.BufferAttribute(sparkPos, 3).setUsage(T.DynamicDrawUsage));
sparkGeometry.setAttribute('color', new T.BufferAttribute(sparkCol, 3).setUsage(T.DynamicDrawUsage));
const sparkMesh = new T.Points(sparkGeometry, new T.PointsMaterial({ size: .55, map: canvasTexture(32, 32, (g) => { const r = g.createRadialGradient(16, 16, 1, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(.4, '#999'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }), vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
sparkMesh.frustumCulled = false;
scene.add(sparkMesh);
let nextSpark = 0;
const tmp = new T.Color();
function burst(x, y, z, color, count, power, life = 1) {
  tmp.set(color);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * 6.283, e = Math.random() * 1.5, v = power * (.4 + Math.random() * .6);
    Object.assign(sparks[nextSpark = (nextSpark + 1) % MAX], {
      x, y, z, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v, vz: Math.sin(a) * Math.cos(e) * v,
      life, full: life, r: tmp.r, g: tmp.g, b: tmp.b,
    });
  }
}
function updateSparks(dt) {
  sparks.forEach((p, i) => {
    if (p.life <= 0) return;
    p.life -= dt; p.vy -= 22 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < .3) { p.y = .3; p.vy *= -.4; }
    const k = Math.max(0, p.life / p.full);
    sparkPos.set(p.life > 0 ? [p.x, p.y, p.z] : [0, -999, 0], i * 3);
    sparkCol.set([p.r * k * 3, p.g * k * 3, p.b * k * 3], i * 3);
  });
  sparkGeometry.attributes.position.needsUpdate = sparkGeometry.attributes.color.needsUpdate = true;
}

// --------------------------------------------------------------------- sound

const sound = {
  on: true,
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext ?? window.webkitAudioContext;
    if (!C) return;
    const c = this.ctx = new C();
    this.master = c.createGain(); this.master.gain.value = this.on ? .5 : 0; this.master.connect(c.destination);
    this.motor = c.createOscillator(); this.motor.type = 'sawtooth';
    this.filter = c.createBiquadFilter(); this.filter.type = 'lowpass';
    this.hum = c.createGain(); this.hum.gain.value = 0;
    this.motor.connect(this.filter).connect(this.hum).connect(this.master);
    this.motor.start();
  },
  engine(speed, boosting) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = Math.abs(speed) / 95;
    this.motor.frequency.setTargetAtTime(42 + (k * 3.2 % 1) * 38 + k * 46, t, .06);
    this.filter.frequency.setTargetAtTime(190 + k * 700 + (boosting ? 500 : 0), t, .1);
    this.hum.gain.setTargetAtTime(state.playing ? .07 + k * .06 : 0, t, .1);
  },
  notes(list, type = 'triangle', gap = .08, volume = .22) {
    if (!this.ctx) return;
    list.forEach((f, i) => {
      const t = this.ctx.currentTime + i * gap, o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(.001, t + .35);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + .4);
    });
  },
  toggle() {
    this.on = !this.on;
    if (this.ctx) this.master.gain.setTargetAtTime(this.on ? .5 : 0, this.ctx.currentTime, .05);
    $('#sound').textContent = this.on ? 'Sound on' : 'Sound off';
    $('#sound').setAttribute('aria-pressed', this.on);
  },
};

// --------------------------------------------------------------------- input

const held = new Set(), stick = { x: 0, y: 0 };
const pressed = (...codes) => codes.some((c) => held.has(c));
addEventListener('keydown', (e) => {
  if (!state.playing || e.metaKey || e.ctrlKey || e.altKey) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  held.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Space') hop();
  if (e.code === 'KeyM') openMap();
  if (e.code === 'KeyR') respawn();
  if (e.code === 'KeyN') sound.toggle();
  if (e.code === 'KeyE' && !$('#card').hidden) $('#card a').click();
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
{
  const pad = $('#stick'), knob = $('#stick i');
  const move = (e) => {
    const b = pad.getBoundingClientRect();
    let x = (e.clientX - b.left - b.width / 2) / 50, y = (e.clientY - b.top - b.height / 2) / 50;
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    stick.x = x; stick.y = y; knob.style.transform = `translate(${x * 40}px,${y * 40}px)`;
  };
  const end = () => { stick.x = stick.y = 0; knob.style.transform = ''; };
  pad.onpointerdown = (e) => { pad.setPointerCapture(e.pointerId); move(e); };
  pad.onpointermove = (e) => { if (pad.hasPointerCapture(e.pointerId)) move(e); };
  pad.onpointerup = pad.onpointercancel = end;
  const boost = $('#t-boost');
  boost.onpointerdown = (e) => { boost.setPointerCapture(e.pointerId); held.add('ShiftLeft'); };
  boost.onpointerup = boost.onpointercancel = () => held.delete('ShiftLeft');
  $('#t-hop').onpointerdown = hop;
}

// ------------------------------------------------------------------- driving

const START = { x: 58, z: 90, heading: Math.PI / 2 };
const state = { playing: false, order: null, clock: 0, shake: 0 };
const car = { ...START, y: 0, vx: 0, vz: 0, vy: 0, speed: 0, boost: 100, air: 0, grounded: true, steer: 0, last: 0 };

function place(x, z, heading) {
  Object.assign(car, { x, z, heading, y: groundHeight(x, z), vx: 0, vz: 0, vy: 0, speed: 0, air: 0, grounded: true, last: groundHeight(x, z) });
  snapCamera();
}
function respawn() {
  const { point } = nearestRoad(car.x, car.z);
  place(point.x, point.z, Math.atan2(point.dx, point.dz));
}
function hop() {
  if (!state.playing || !car.grounded) return;
  car.vy = 15; car.grounded = false; car.y += .1;
  sound.notes([220, 330], 'square', .05, .06);
}

function drive(dt) {
  const throttle = clamp((pressed('KeyW', 'ArrowUp') ? 1 : 0) - (pressed('KeyS', 'ArrowDown') ? 1 : 0) + (Math.abs(stick.y) > .2 ? -stick.y * 1.15 : 0), -1, 1);
  const turn = clamp((pressed('KeyA', 'ArrowLeft') ? 1 : 0) - (pressed('KeyD', 'ArrowRight') ? 1 : 0) - (Math.abs(stick.x) > .12 ? stick.x : 0), -1, 1);
  const wantsBoost = pressed('ShiftLeft', 'ShiftRight') && car.boost > 0 && throttle >= 0;
  car.boosting = wantsBoost && (car.boosting || car.boost > 8);
  car.boost = clamp(car.boost + (car.boosting ? -30 : 9) * dt, 0, 100);
  car.steer += (turn - car.steer) * ease(9, dt);

  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  let forward = car.vx * fx + car.vz * fz;
  if (car.grounded) {
    const top = car.boosting ? 95 : 58;
    if (car.boosting) forward += 78 * dt;
    else if (throttle > 0) forward += 40 * throttle * dt;
    else if (throttle < 0) forward += (forward > 1 ? 85 : 30) * throttle * dt;
    else forward -= forward * .7 * dt;
    if (forward > top) forward = lerp(forward, top, ease(1.6, dt));
    forward = Math.max(forward, -20);
  }
  const rate = car.steer * 2.3 * clamp(Math.abs(forward) / 16, 0, 1) * (1 - .4 * clamp(forward / 95, 0, 1)) * Math.sign(forward || 1);
  car.heading += rate * dt * (car.grounded ? 1 : .5);
  // velocity follows the nose with some slip, so fast corners drift
  const sx = car.vx - fx * (car.vx * fx + car.vz * fz), sz = car.vz - fz * (car.vx * fx + car.vz * fz);
  const slip = car.grounded ? Math.exp(-(car.boosting ? 3.2 : 6) * dt) : 1;
  car.vx = fx * forward + sx * slip; car.vz = fz * forward + sz * slip;
  car.speed = forward;
  if (car.grounded && Math.hypot(sx, sz) > 9) burst(car.x - fx * 4, .5, car.z - fz * 4, '#9aa3ad', 1, 4, .4);
  if (car.boosting) burst(car.x - fx * 4.6, car.y + 1.4, car.z - fz * 4.6, AMBER, 2, 5, .35);

  car.x += car.vx * dt; car.z += car.vz * dt;
  const wall = buildingAt(car.x, car.z, 2.8);
  if (wall && car.y < wall.h) {
    const push = [[car.x - wall.x0 + 2.8, -1, 0], [wall.x1 + 2.8 - car.x, 1, 0], [car.z - wall.z0 + 2.8, 0, -1], [wall.z1 + 2.8 - car.z, 0, 1]].sort((a, b) => a[0] - b[0])[0];
    car.x += push[1] * push[0]; car.z += push[2] * push[0];
    const hit = -(car.vx * push[1] + car.vz * push[2]);
    if (hit > 0) { car.vx += push[1] * hit * 1.35; car.vz += push[2] * hit * 1.35; }
    if (hit > 14) {
      state.shake = Math.min(1, hit / 50);
      burst(car.x - push[1] * 3, 2, car.z - push[2] * 3, '#ffd9a0', 16, 14, .5);
      sound.notes([70, 52], 'square', .05, .2);
    }
  }
  for (const c of cars) {
    const dx = car.x - c.x, dz = car.z - c.z, d = Math.hypot(dx, dz);
    if (d > 4.6 || car.y > c.y + 2.4) continue;
    const nx = dx / (d || 1), nz = dz / (d || 1), hit = -(car.vx * nx + car.vz * nz) + c.v * .3;
    car.x += nx * (4.6 - d) * .6; car.z += nz * (4.6 - d) * .6;
    c.px -= nx * (4.6 - d) * .5; c.pz -= nz * (4.6 - d) * .5;
    if (hit > 0) { car.vx += nx * hit * .75; car.vz += nz * hit * .75; c.px -= nx * Math.min(hit * .07, 2); c.pz -= nz * Math.min(hit * .07, 2); c.v *= .3; }
    if (hit > 9 && !(c.hit > 0)) {
      c.hit = 2.5; state.shake = Math.min(.8, hit / 60);
      burst((car.x + c.x) / 2, 1.2, (car.z + c.z) / 2, '#ffd9a0', 18, 12, .5);
      sound.notes([95, 70], 'square', .05, .16);
    }
  }
  // soft world border
  const ox = clamp(car.x, -190, 1190), oz = clamp(car.z, -160, 1200);
  if (ox !== car.x || oz !== car.z) { car.x = ox; car.z = oz; car.vx *= .9; car.vz *= .9; }

  const h = groundHeight(car.x, car.z);
  if (car.grounded) {
    const climb = (h - car.last) / dt;
    if (climb < car.vy - 14 && car.vy > 3) car.grounded = false; // left the crest of a ramp
    else { car.vy = clamp(climb, -40, 26); car.y = h; }
  }
  if (!car.grounded) {
    car.vy -= 30 * dt; car.y += car.vy * dt; car.air += dt;
    if (car.y <= h) {
      car.y = h; car.grounded = true;
      state.shake = Math.max(state.shake, clamp(-car.vy / 60, 0, .5));
      if (car.air > 1.15) { const bonus = Math.round(car.air * 40); addScore(bonus); toast(`${car.air.toFixed(1)} s in the air, +${bonus}`); }
      burst(car.x, .5, car.z, '#9aa3ad', 10, 7, .5);
      car.air = 0; car.vy = 0;
    }
  }
  car.last = h;
}

// ---------------------------------------------------------------- game rules

function addScore(n) { progress.score += n; $('#points').textContent = progress.score.toLocaleString('en'); }
function toast(text) {
  const d = document.createElement('div');
  d.textContent = text;
  $('#toasts').append(d);
  while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
  setTimeout(() => d.remove(), 3200);
}

function newOrder() {
  // prefer stops ahead of the truck, so orders rarely ask for a U-turn
  const effort = (s, d) => d * (1.5 - .7 * ((s.x - car.x) * Math.sin(car.heading) + (s.z - car.z) * Math.cos(car.heading)) / (d || 1));
  const open = stations.filter((s) => !s.lit && !s.hidden).map((s) => { const d = Math.hypot(s.x - car.x, s.z - car.z); return [d, s, effort(s, d)]; }).sort((a, b) => a[2] - b[2]);
  if (!open.length) {
    state.order = null;
    const left = stations.filter((s) => !s.lit).length;
    $('#order-text').textContent = left ? `${left} hidden ${left === 1 ? 'stop' : 'stops'} left, off the road` : 'All stops lit';
    $('#order-time').textContent = '';
    $('#order').classList.remove('late');
    return;
  }
  const [distance, station] = progress.found.length ? open[Math.floor(Math.random() * Math.min(3, open.length))] : open[0];
  state.order = { station, left: Math.ceil(distance / 26 + 9) };
  $('#order-text').textContent = `Deliver to ${station.name}`;
}

const badges = new Map();
function badgeUrl(s) {
  if (!badges.has(s.name)) {
    const c = document.createElement('canvas'); c.width = c.height = 160;
    drawBadge(c.getContext('2d'), s, 80, 80, 68, true);
    badges.set(s.name, c.toDataURL());
  }
  return badges.get(s.name);
}
function showCard(s) {
  const card = $('#card');
  if (state.card === s) return;
  state.card = s;
  card.hidden = !s;
  if (!s) return;
  card.style.setProperty('--line', world.lines[s.line].color);
  card.querySelector('img').src = badgeUrl(s);
  card.querySelector('b').textContent = s.name;
  card.querySelector('span').textContent = s.hidden ? 'Hidden stop' : world.lines[s.line].name;
  card.querySelector('a').href = s.url;
  card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
}

function light(s) {
  s.lit = true; s.pop = 1;
  progress.found.push(s.name);
  const color = world.lines[s.line].color;
  s.sign.material.map.dispose(); s.sign.material.map = signTexture(s);
  s.ring.material.color.set(color).multiplyScalar(1.4); s.beam.visible = false;
  burst(s.x, 5, s.z, color, 90, 34, 1.6); burst(s.x, 5, s.z, IVORY, 30, 24, 1.2);
  addScore(s.hidden ? 500 : 100);
  sound.notes([392, 494, 587, 784]);
  if (s.hidden) toast(`Hidden stop ${s.name}, +500`);
  if (state.order?.station === s) {
    const bonus = Math.max(0, Math.ceil(state.order.left)) * 10;
    if (bonus) { addScore(bonus); toast(`Delivered on time, +${bonus}`); }
    newOrder();
  } else if (!s.hidden || !state.order) newOrder();
  const mates = stations.filter((q) => q.line === s.line);
  if (mates.every((q) => q.lit)) { addScore(400); toast(`${world.lines[s.line].name} complete, +400`); sound.notes([523, 659, 784, 1047, 1319]); }
  $('#count').textContent = progress.found.length;
  save();
  if (progress.found.length === stations.length && !progress.finished) finish();
}

function finish() {
  progress.finished = true; save();
  const min = Math.floor(progress.time / 60), sec = Math.floor(progress.time % 60);
  $('#result').textContent = `${stations.length} stops in ${min} min ${sec} s with ${progress.score.toLocaleString('en')} points. Thanks for driving through my stack.`;
  state.party = 9;
  setTimeout(() => { pause(); $('#done').showModal(); }, 2600);
}

function rules(dt) {
  progress.time += dt;
  let here = null;
  for (const s of stations) {
    const d = Math.hypot(s.x - car.x, s.z - car.z);
    if (d < s.reach && car.y < 20) { if (!s.lit) light(s); here = s; }
  }
  if (here) { state.cardTime = 3.5; showCard(here); } else if (state.card && (state.cardTime -= dt) < 0) showCard(null);
  for (const p of parcels) {
    if (p.wait > 0) { if ((p.wait -= dt) <= 0) p.m.visible = true; continue; }
    if (Math.hypot(p.x - car.x, p.z - car.z) < 5 && car.y < 5) {
      p.wait = 25; p.m.visible = false;
      car.boost = Math.min(100, car.boost + 35); addScore(10);
      burst(p.x, 2.4, p.z, AMBER, 18, 15, .7);
      sound.notes([660, 990], 'triangle', .06, .14);
    }
  }
  if (state.order) {
    state.order.left -= dt;
    const left = Math.ceil(state.order.left), late = left <= 0;
    $('#order-time').textContent = late ? 'late' : left;
    $('#order').classList.toggle('late', left <= 5);
  }
}

// -------------------------------------------------------------------- camera

const look = new T.Vector3(), goal = new T.Vector3(), aim = new T.Vector3();
function cameraGoal() {
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading), back = innerWidth < innerHeight ? 21 : 15.5;
  goal.set(car.x - fx * back, car.y * .7 + 6.4, car.z - fz * back);
  const b = buildingAt(goal.x, goal.z, 1.5);
  if (b && goal.y < b.h + 2) { goal.x = car.x - fx * 8; goal.z = car.z - fz * 8; goal.y = car.y + 9; }
  aim.set(car.x + fx * 11, car.y * .8 + 3.4, car.z + fz * 11);
}
function snapCamera() { cameraGoal(); camera.position.copy(goal); look.copy(aim); }
function updateCamera(dt) {
  if (!state.playing && !state.paused) { // slow flight behind the title
    const a = state.clock * .05 + 2.4;
    camera.position.set(400 + Math.cos(a) * 330, 92, 470 + Math.sin(a) * 330);
    camera.lookAt(400 + Math.cos(a + 1.2) * 130, 10, 470 + Math.sin(a + 1.2) * 130);
    return;
  }
  cameraGoal();
  camera.position.lerp(goal, ease(5.5, dt)); look.lerp(aim, ease(9, dt));
  camera.lookAt(look);
  if (!REDUCED) {
    state.shake = Math.max(0, state.shake - dt * 2.2);
    camera.position.y += Math.sin(state.clock * 71) * state.shake * 1.2;
    camera.rotateZ(-car.steer * .02 * clamp(car.speed / 60, 0, 1) + Math.sin(state.clock * 57) * state.shake * .02);
  }
  const fov = 58 + (REDUCED ? 0 : clamp((car.speed - 45) / 50, 0, 1) * 16);
  if (Math.abs(fov - camera.fov) > .05) { camera.fov = lerp(camera.fov, fov, ease(4, dt)); camera.updateProjectionMatrix(); }
}

// ----------------------------------------------------------------------- hud

const miniBase = document.createElement('canvas');
{
  miniBase.width = 1500; miniBase.height = 1600;
  const g = miniBase.getContext('2d');
  g.translate(250, 250); g.lineCap = g.lineJoin = 'round'; g.lineWidth = 13;
  for (const r of world.routes) { g.strokeStyle = world.lines[r.line].color; g.stroke(new Path2D(r.path)); }
}
const mini = $('#mini canvas').getContext('2d');
function drawMini() {
  const g = mini, zoom = .8;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#1b1f24'; g.fillRect(0, 0, 360, 360);
  g.translate(180, 215); g.rotate(car.heading + Math.PI); g.scale(zoom, zoom); g.translate(-car.x, -car.z);
  g.drawImage(miniBase, -250, -250);
  for (const s of stations) {
    if (s.hidden && !s.lit) continue;
    g.beginPath(); g.arc(s.x, s.z, 14, 0, 7);
    g.fillStyle = s.lit ? IVORY : BOARD; g.fill(); g.lineWidth = 5; g.strokeStyle = s.lit ? world.lines[s.line].color : '#9aa1aa'; g.stroke();
  }
  const o = state.order?.station;
  if (o) {
    const d = Math.hypot(o.x - car.x, o.z - car.z), k = Math.min(1, 175 / d);
    g.beginPath(); g.arc(lerp(car.x, o.x, k), lerp(car.z, o.z, k), 17 + Math.sin(state.clock * 6) * 4, 0, 7); g.fillStyle = AMBER; g.fill();
  }
  g.setTransform(1, 0, 0, 1, 180, 215);
  g.beginPath(); g.moveTo(0, -20); g.lineTo(14, 15); g.lineTo(0, 7); g.lineTo(-14, 15); g.closePath();
  g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4; g.strokeStyle = BOARD; g.stroke();
}

function labelSpot(s) {
  const r = s.big ? 25 : 19;
  return { right: [r + 9, 5, 'start'], left: [-r - 9, 5, 'end'], corner: [15, r + 19, 'start'], up: [0, -r - 9, 'middle'] }[s.label] ?? [0, r + 19, 'middle'];
}
function drawBigMap() {
  const color = (s) => world.lines[s.line].color;
  $('#map-svg').innerHTML = world.routes.map((r) => `<path d="${r.path}" fill="none" stroke="${world.lines[r.line].color}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`).join('')
    + stations.map((s, i) => { const [lx, ly, anchor] = labelSpot(s); return s.hidden && !s.lit ? '' : `<g ${s.lit ? `class="lit" data-i="${i}" role="button" tabindex="0" aria-label="Travel to ${s.name}"` : ''}>
      <circle cx="${s.x}" cy="${s.z}" r="${s.big ? 25 : 19}" fill="${s.lit ? IVORY : '#2b3037'}" stroke="${s.lit ? color(s) : '#7d848d'}" stroke-width="4"/>
      ${s.lit ? `<image href="${badgeUrl(s)}" x="${s.x - 23}" y="${s.z - 23}" width="46" height="46"/>` : ''}
      <text x="${s.x + lx}" y="${s.z + ly}" style="text-anchor:${anchor}">${s.name}</text></g>`; }).join('')
    + `<path d="M0-22L15 16L0 8L-15 16Z" fill="${AMBER}" stroke="${BOARD}" stroke-width="4" transform="translate(${car.x} ${car.z}) rotate(${180 - car.heading * 180 / Math.PI})"/>`;
  $('#lines').innerHTML = Object.entries(world.lines).map(([k, l]) => {
    const all = stations.filter((s) => s.line === k), lit = all.filter((s) => s.lit).length;
    return `<li style="--line:${l.color}"><span>${l.name}<b>${lit}/${all.length}</b></span><i><i style="transform:scaleX(${lit / all.length})"></i></i></li>`;
  }).join('');
  const any = stations.some((s) => s.lit), secrets = stations.filter((s) => s.hidden && !s.lit).length;
  $('#map-hint').textContent = (any ? 'Choose a lit stop to travel there.' : 'Light a stop first, then you can travel to it.') + (secrets ? ` ${secrets} hidden ${secrets === 1 ? 'stop is' : 'stops are'} not shown.` : '');
}
function travel(target) {
  const g = target.closest?.('[data-i]');
  if (!g) return;
  const s = stations[g.dataset.i], p = nearestRoad(s.x, s.z).point;
  $('#map').close();
  place(s.x, s.z, Math.atan2(p.dx, p.dz));
  if (!s.hidden) burst(s.x, 3, s.z, world.lines[s.line].color, 40, 20);
}
$('#map-svg').onclick = (e) => travel(e.target);
$('#map-svg').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); travel(e.target); } };

function pause() { state.playing = false; state.paused = true; held.clear(); }
function resume() { state.playing = true; state.paused = false; }
function openMap() { if (!state.playing) return; pause(); drawBigMap(); $('#map').showModal(); }
$('#map').addEventListener('close', resume);
$('#map').addEventListener('keydown', (e) => { if (e.code === 'KeyM') $('#map').close(); });
$('#done').addEventListener('close', resume);
$('#close-map').onclick = () => $('#map').close();
$('#go-on').onclick = () => $('#done').close();
$('#open-map').onclick = $('#mini').onclick = (e) => { e.currentTarget.blur(); openMap(); };
$('#sound').onclick = (e) => { e.currentTarget.blur(); sound.toggle(); };

// ---------------------------------------------------------------------- loop

let frame = 0;
function step(dt) {
  state.clock += dt;
  if (state.playing) { drive(dt); rules(dt); }
  if (!state.paused) { updateTrains(dt); updateCars(dt, state.playing ? car : { x: 0, z: 0, y: 99 }); }
  updateSparks(dt);
  if (state.party > 0) {
    state.party -= dt;
    if (frame % 9 === 0) burst(car.x + Math.random() * 90 - 45, 26 + Math.random() * 20, car.z + Math.random() * 90 - 45, Object.values(world.lines)[frame % 7].color, 60, 26, 1.5);
  }

  truck.position.set(car.x, car.y, car.z);
  truck.rotation.set(0, car.heading, 0);
  const slope = car.grounded ? groundHeight(car.x + Math.sin(car.heading) * 2, car.z + Math.cos(car.heading) * 2) - groundHeight(car.x - Math.sin(car.heading) * 2, car.z - Math.cos(car.heading) * 2) : clamp(car.vy / 12, -1.2, 1.2);
  car.pitch = lerp(car.pitch ?? 0, -Math.atan2(slope, 4), ease(10, dt));
  truck.rotateX(car.pitch);
  body.rotation.z = car.steer * clamp(car.speed / 60, 0, 1) * .13;
  body.position.y = Math.sin(state.clock * 26) * .012;
  const braking = pressed('KeyS', 'ArrowDown') || stick.y > .2;
  brake.color.set('#ff2414').multiplyScalar(braking ? 7 : 2.2);
  for (const w of wheels) { w.tyre.rotation.x += car.speed * dt / .78; if (w.front) w.rotation.y = car.steer * .45; }
  moveSun(car.x, car.z); updateLamps(car.x, car.z);

  const o = state.order?.station;
  arrow.visible = !!o && !!(state.playing || state.paused);
  if (arrow.visible) { arrow.position.set(car.x, car.y + 7.2 + Math.sin(state.clock * 4) * .3, car.z); arrow.lookAt(o.x, arrow.position.y, o.z); }
  for (const s of stations) {
    if (s.pop > 0) s.pop = Math.max(0, s.pop - dt * 1.4);
    s.sign.scale.setScalar(s.size * (1 + Math.sin((s.pop ?? 0) * Math.PI) * .5));
    s.sign.rotation.y = Math.atan2(camera.position.x - s.x - s.sign.position.x, camera.position.z - s.z - s.sign.position.z);
    s.beam.rotation.y = Math.atan2(camera.position.x - s.x, camera.position.z - s.z);
    if (!s.lit) s.ring.scale.setScalar(1 + Math.sin(state.clock * 3 + s.x) * .04);
    if (s === o) s.beam.material.opacity = .85 + Math.sin(state.clock * 4) * .15; else s.beam.material.opacity = .26;
  }
  parcels.forEach((p, i) => { p.m.rotation.y = state.clock * 1.6 + i; p.m.position.y = 2 + Math.sin(state.clock * 2.4 + i) * .25; });

  updateCamera(dt);
  updateSky(camera.position, state.clock);
  if (state.playing && frame % 2 === 0) {
    drawMini();
    $('#speed b').textContent = Math.round(Math.abs(car.speed) * 1.6);
    $('#boost i').style.transform = `scaleX(${car.boost / 100})`;
  }
  sound.engine(car.speed, car.boosting);
  frame++;
  draw(state.clock, state.playing ? clamp((car.speed - 55) / 45, 0, 1) : 0);
}

let last = 0, slow = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const raw = (now - last) / 1000;
  last = now;
  if (raw > .5) return; // tab was in the background
  slow = lerp(slow, raw, .03);
  if (slow > .022 && frame > 120 && quality.level > 0) { lowerQuality(); slow = 0; frame = 0; }
  step(Math.min(raw, .05));
}

// --------------------------------------------------------------------- start

document.querySelectorAll('h1 span').forEach((s) => {
  const word = s.textContent;
  s.textContent = '';
  s.setAttribute('aria-label', word);
  s.setAttribute('role', 'text');
  for (const c of word) { const b = document.createElement('b'); b.textContent = c; b.setAttribute('aria-hidden', 'true'); s.append(b); }
});
function play() {
  $('#intro').hidden = true; $('#hud').hidden = false;
  if (TOUCH) { document.body.classList.add('touch'); $('#touch').hidden = false; }
  $('#total').textContent = stations.length; $('#count').textContent = progress.found.length;
  addScore(0);
  sound.start();
  const lastStop = stations.find((s) => s.name === progress.found.at(-1));
  if (lastStop) { const p = nearestRoad(lastStop.x, lastStop.z).point; place(lastStop.x, lastStop.z, Math.atan2(p.dx, p.dz)); }
  else place(START.x, START.z, START.heading);
  resume(); newOrder();
  $('#view').focus();
}
$('#play').onclick = play;
$('#play').disabled = false;
$('#play').textContent = progress.found.length ? `Continue, ${progress.found.length} of ${stations.length} lit` : 'Start driving';
$('#reset').hidden = !progress.found.length;
$('#reset').onclick = () => { try { localStorage.removeItem(SAVE); } catch { /* storage is optional */ } location.reload(); };
addEventListener('visibilitychange', () => { last = performance.now(); });
addEventListener('pagehide', () => { if (progress.found.length && !$('#hud').hidden) save(); });

if (CAPTURE) window.game = { step, state, car, stations, held, place, cars, quality, camera, progress, buildingAt, groundHeight, nearestRoad };
else requestAnimationFrame(loop);
