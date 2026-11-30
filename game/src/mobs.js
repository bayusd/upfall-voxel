// UPFALL mobs, round three: slimes that hop across the ground island by day, sky-bats
// that wheel under the sky island at night, and a stone golem that grinds around the Ember
// Highlands. Same rules as the round-two creatures: plain boxes and spheres in code, no
// models, no textures, no external assets.
import { B, MIRROR, SIZE, isSolid } from './world.js';

const THREE = window.THREE;
const GRAV = 26;

let sceneRef = null;
let playerRef = null;
let callbacks = {};

const mobs = [];
const drops = [];
let kills = 0;
let built = false;
const GRAV_MOB = 26;

// ---------------------------------------------------------------- helpers

function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));
  m.position.set(x, y, z);
  return m;
}

function ball(r, color, x = 0, y = 0, z = 0, seg = 1) {
  const m = new THREE.Mesh(
    new THREE.IcosahedronGeometry(r, seg),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }),
  );
  m.position.set(x, y, z);
  return m;
}

// Feet/underside height for the island the current gravity uses.
export function mobFloorAt(x, z, dir) {
  const bx = Math.floor(x), bz = Math.floor(z);
  if (dir > 0) {
    for (let y = MIRROR - 2; y >= 2; y--) {
      if (isSolid(bx, y, bz) && !isSolid(bx, y + 1, bz)) return y + 1;
    }
  } else {
    for (let y = SIZE.SY - 3; y > MIRROR; y--) {
      if (isSolid(bx, y, bz) && !isSolid(bx, y - 1, bz)) return y;
    }
  }
  return null;
}

function onEmber(dx, dz) {
  return Math.hypot(dx - 79, dz - 73) <= 11;
}

// ---------------------------------------------------------------- art

function buildSlime() {
  const g = new THREE.Group();
  const body = ball(0.48, 0x8fd35a);
  body.scale.set(1.15, 0.9, 1.15);
  const core = ball(0.2, 0xd9ff9a, 0, 0, 0);
  const eyeL = box(0.1, 0.12, 0.05, 0x1d2a14, -0.16, 0.14, -0.44);
  const eyeR = box(0.1, 0.12, 0.05, 0x1d2a14, 0.16, 0.14, -0.44);
  const mouth = box(0.2, 0.05, 0.04, 0x1d2a14, 0, -0.02, -0.46);
  g.add(body, core, eyeL, eyeR, mouth);
  return { g, body, core };
}

function buildBat() {
  const g = new THREE.Group();
  const body = ball(0.22, 0x4a4266, 0, 0, 0);
  body.scale.set(1, 0.9, 1.4);
  const wingL = box(0.62, 0.05, 0.26, 0x6a5f8f, -0.44, 0.04, 0);
  const wingR = box(0.62, 0.05, 0.26, 0x6a5f8f, 0.44, 0.04, 0);
  const earL = box(0.07, 0.15, 0.05, 0x6a5f8f, -0.1, 0.24, -0.02);
  const earR = box(0.07, 0.15, 0.05, 0x6a5f8f, 0.1, 0.24, -0.02);
  const eyeL = box(0.05, 0.05, 0.04, 0xffe06a, -0.08, 0.02, -0.28);
  const eyeR = box(0.05, 0.05, 0.04, 0xffe06a, 0.08, 0.02, -0.28);
  g.add(body, wingL, wingR, earL, earR, eyeL, eyeR);
  return { g, wingL, wingR };
}

function buildGolem() {
  const g = new THREE.Group();
  const rock = 0x6b5a55, hot = 0xff7a3a;
  const torso = box(0.92, 0.9, 0.62, rock, 0, 1.15, 0);
  const chest = box(0.5, 0.34, 0.66, hot, 0, 1.18, 0);
  const head = box(0.52, 0.44, 0.5, 0x7b6a62, 0, 1.83, 0);
  const eyeL = box(0.11, 0.09, 0.04, 0xffb060, -0.13, 1.86, -0.26);
  const eyeR = box(0.11, 0.09, 0.04, 0xffb060, 0.13, 1.86, -0.26);
  const legL = box(0.28, 0.72, 0.3, 0x5a4b48, -0.24, 0.34, 0);
  const legR = box(0.28, 0.72, 0.3, 0x5a4b48, 0.24, 0.34, 0);
  const armL = box(0.26, 0.8, 0.28, rock, -0.62, 1.1, 0);
  const armR = box(0.26, 0.8, 0.28, rock, 0.62, 1.1, 0);
  g.add(torso, chest, head, eyeL, eyeR, legL, legR, armL, armR);
  return { g, armL, armR, legL, legR };
}

// ---------------------------------------------------------------- spawning

function spawn(kind, x, z, dir) {
  const floor = mobFloorAt(x, z, dir);
  if (floor === null) return null;
  let art, hp, speed;
  if (kind === 'slime') { art = buildSlime(); hp = 2; speed = 1.8; }
  else if (kind === 'bat') { art = buildBat(); hp = 1; speed = 3.4; }
  else { art = buildGolem(); hp = 5; speed = 1.05; }

  const m = {
    kind, art, group: art.g, hp, maxHp: hp, speed,
    x, z, y: floor + (dir > 0 ? 0 : -1.2), vy: 0, dir,
    hop: Math.random() * 6, flash: 0, dying: 0, t: 0,
    home: { x, z }, target: { x, z }, think: 0, touchT: 0,
  };
  sceneRef.add(m.group);
  m.group.position.set(m.x, m.y, m.z);
  mobs.push(m);
  return m;
}

function spawnAmbient(dir, ctx) {
  const p = ctx.player.pos;
  if (ctx.night) {
    // bats hate the open sky island; a slightly fuller sky at night keeps the flip tense
    if (mobs.filter((m) => m.kind === 'bat' && !m.dying).length >= 5) return;
    const a = Math.random() * Math.PI * 2, r = 8 + Math.random() * 7;
    spawn('bat', p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, -1);
  } else if (mobs.filter((m) => m.kind === 'slime' && !m.dying).length < 4) {
    const a = Math.random() * Math.PI * 2, r = 7 + Math.random() * 9;
    const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    if (onEmber(x, z)) return;
    spawn('slime', x, z, 1);
  }
}

// ---------------------------------------------------------------- combat

// Loot leaves the mob as a physical block that falls to whichever island the mob
// belongs to, rests there bobbing, and is collected when the player walks over it.
function dropRestY(x, z, dir) {
  const f = mobFloorAt(x, z, dir);
  if (f === null) return null;
  return dir > 0 ? f + 0.32 : f - 0.32;
}

function spawnDrop(type, x, y, z, dir) {
  const color = [0, 0x6e4c33, 0x646f7d, 0x8a5f39, 0x2b2b31, 0xc25a2c][type] ?? 0xffffff;
  const mesh = box(0.34, 0.34, 0.34, color);
  mesh.position.set(x, y, z);
  sceneRef.add(mesh);
  drops.push({
    type, mesh, x, y, z, dir,
    vy: dir > 0 ? 2.2 : -2.2,
    vx: (Math.random() - 0.5) * 1.6,
    vz: (Math.random() - 0.5) * 1.6,
    rest: dropRestY(x, z, dir), t: Math.random() * 6, landed: false, life: 45,
  });
}

function hurtMob(m, dir) {
  m.hp -= 1;
  m.flash = 0.2;
  callbacks.onMobHit?.();
  const len = Math.hypot(dir.x, dir.z) || 1;
  m.x += (dir.x / len) * 0.35;
  m.z += (dir.z / len) * 0.35;
  if (m.hp <= 0) {
    m.dying = 0.5;
    kills += 1;
    callbacks.onMobKilled?.(m.kind);
    if (m.kind === 'slime') { spawnDrop(B.DIRT, m.x, m.y + 0.4, m.z, 1); spawnDrop(B.DIRT, m.x, m.y + 0.4, m.z, 1); }
    else if (m.kind === 'bat') spawnDrop(B.COAL, m.x, m.y, m.z, m.dir);
    else {
      // golem loot: one ember guaranteed, a second on a coin flip, coal often on top
      spawnDrop(B.EMBER, m.x, m.y + 1.2, m.z, -1);
      if (Math.random() < 0.5) spawnDrop(B.EMBER, m.x, m.y + 1.2, m.z, -1);
      if (Math.random() < 0.6) spawnDrop(B.COAL, m.x, m.y + 1.2, m.z, -1);
    }
    callbacks.onBurst?.(m.x, m.y + 0.6, m.z, m.kind === 'golem' ? 0xff8a4a : 0x8fd35a, 16);
  }
}

export function tryHitMob(origin, dir, maxDist = 20) {
  let best = null, bestT = Infinity;
  for (const m of mobs) {
    if (m.dying) continue;
    const oy = m.y + (m.kind === 'golem' ? 1.1 : 0.45);
    const ox = m.x - origin.x, dy = oy - origin.y, oz = m.z - origin.z;
    const tca = ox * dir.x + dy * dir.y + oz * dir.z;
    if (tca < 0) continue;
    const d2 = ox * ox + dy * dy + oz * oz - tca * tca;
    const r = m.kind === 'golem' ? 1.05 : 0.7;
    if (d2 > r * r) continue;
    const t = tca - Math.sqrt(r * r - d2);
    if (t > 0 && t < bestT && t < maxDist) { best = m; bestT = t; }
  }
  if (!best) return false;
  hurtMob(best, dir);
  return true;
}

export function nearMob(x, z, r) {
  for (const m of mobs) if (!m.dying && Math.hypot(m.x - x, m.z - z) < r) return m;
  return null;
}

// ---------------------------------------------------------------- per-frame

// One contact: a heart and a shove away from the mob, then a moment of mercy.
function touchPlayer(m, ctx, amount) {
  m.touchT = 1.1;
  const p = ctx.player.pos;
  const dx = p.x - m.x, dz = p.z - m.z;
  const d = Math.hypot(dx, dz) || 1;
  ctx.player.vel.x += (dx / d) * 4.2;
  ctx.player.vel.z += (dz / d) * 4.2;
  ctx.player.vel.y += (ctx.player.gravity > 0 ? 1 : -1) * 2.2;
  m.hop = Math.random() * 6;
  callbacks.onTouch?.();
  callbacks.onPlayerHit?.(amount);
}

function updateDrops(dt, ctx) {
  const p = ctx.player.pos;
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.t += dt;
    d.life -= dt;
    if (!d.landed) {
      d.vy -= d.dir * GRAV_MOB * dt;
      d.x += d.vx * dt; d.z += d.vz * dt; d.y += d.vy * dt;
      const rest = dropRestY(d.x, d.z, d.dir) ?? d.rest;
      if (rest !== null && (d.dir > 0 ? d.y <= rest : d.y >= rest)) {
        d.y = rest; d.landed = true; d.vx = d.vz = 0;
      }
      const floor = mobFloorAt(d.x, d.z, d.dir);
      if (floor === null) { d.landed = false; }
    } else {
      d.y += Math.sin(d.t * 2.6) * 0.004;
    }
    d.mesh.position.set(d.x, d.y, d.z);
    d.mesh.rotation.y += dt * 2.2;
    const pick = Math.hypot(p.x - d.x, p.y + 0.9 - d.y, p.z - d.z) < 1.5;
    if (pick) {
      callbacks.onDrop?.(d.type, 1);
      callbacks.onBurst?.(d.x, d.y, d.z, d.type === B.COAL ? 0x888888 : 0xffd27a, 6);
      sceneRef.remove(d.mesh);
      drops.splice(i, 1);
    } else if (d.life <= 0) {
      sceneRef.remove(d.mesh);
      drops.splice(i, 1);
    }
  }
}

function updateMob(m, dt, ctx) {
  m.t += dt;
  const dir = m.dir;

  if (m.dying > 0) {
    m.dying -= dt;
    m.group.scale.setScalar(Math.max(0.001, m.dying / 0.5));
    m.group.rotation.y += dt * 9;
    if (m.dying <= 0) {
      sceneRef.remove(m.group);
      const i = mobs.indexOf(m);
      if (i >= 0) mobs.splice(i, 1);
    }
    return;
  }

  const p = ctx.player, playing = ctx.playing;
  const dx = p.pos.x - m.x, dz = p.pos.z - m.z;
  const dist = Math.hypot(dx, dz);

  if (m.flash > 0) m.flash -= dt;
  if (m.touchT > 0) m.touchT -= dt;

  if (m.kind === 'slime') {
    m.hop += dt * 2.0;
    const airborne = Math.sin(m.hop) > 0.1;
    const floor = mobFloorAt(m.x, m.z, 1);
    if (playing && dist < 9) { m.target.x = p.pos.x; m.target.z = p.pos.z; }
    else if (m.think <= 0) {
      m.think = 2 + Math.random() * 3;
      m.target.x = m.home.x + (Math.random() - 0.5) * 8;
      m.target.z = m.home.z + (Math.random() - 0.5) * 8;
    }
    if (m.think > 0) m.think -= dt;
    if (airborne) {
      const tdx = m.target.x - m.x, tdz = m.target.z - m.z;
      const d = Math.hypot(tdx, tdz) || 1;
      const nx = m.x + (tdx / d) * m.speed * dt;
      const nz = m.z + (tdz / d) * m.speed * dt;
      if (mobFloorAt(nx, nz, 1) !== null) { m.x = nx; m.z = nz; }
    }
    if (floor !== null) m.y += (floor - m.y) * Math.min(1, dt * 9);
    const squash = 0.85 + Math.sin(m.hop * 2) * 0.18;
    m.group.scale.set(1 / squash, squash, 1 / squash);
    m.group.rotation.y = Math.atan2(-dx, -dz);
    if (playing && dist < 0.95 && m.touchT <= 0 && p.invuln <= 0) touchPlayer(m, ctx, 1);
  } else if (m.kind === 'bat') {
    const hover = (mobFloorAt(m.x, m.z, -1) ?? 140) - 5.2;
    m.target.x = m.home.x + Math.sin(m.t * 1.3) * 7;
    m.target.z = m.home.z + Math.cos(m.t * 1.1) * 7;
    if (playing && dist < 15) { m.target.x = p.pos.x; m.target.z = p.pos.z; }
    const tdx = m.target.x - m.x, tdz = m.target.z - m.z;
    const d = Math.hypot(tdx, tdz) || 1;
    m.x += (tdx / d) * m.speed * dt * (playing && dist < 15 ? 1 : 0.4);
    m.z += (tdz / d) * m.speed * dt * (playing && dist < 15 ? 1 : 0.4);
    m.y += (hover - m.y) * Math.min(1, dt * 2.2);
    const flap = Math.sin(m.t * 14) * 0.8;
    m.art.wingL.rotation.z = flap;
    m.art.wingR.rotation.z = -flap;
    m.group.rotation.y = Math.atan2(-tdx, -tdz);
    if (playing && dist < 1.2 && m.touchT <= 0 && p.invuln <= 0) touchPlayer(m, ctx, 1);
  } else {
    // golem: slow, only wakes for a player standing on the Ember Highlands
    const awake = playing && dist < 12 && p.pos.y > MIRROR;
    if (awake) { m.target.x = p.pos.x; m.target.z = p.pos.z; }
    else if (m.think <= 0) {
      m.think = 3 + Math.random() * 4;
      const a = Math.random() * Math.PI * 2;
      m.target.x = 79 + Math.cos(a) * 5;
      m.target.z = 73 + Math.sin(a) * 5;
    }
    if (m.think > 0) m.think -= dt;
    if (awake) {
      const tdx = m.target.x - m.x, tdz = m.target.z - m.z;
      const d = Math.hypot(tdx, tdz) || 1;
      const nx = m.x + (tdx / d) * m.speed * dt;
      const nz = m.z + (tdz / d) * m.speed * dt;
      if (mobFloorAt(nx, nz, -1) !== null) { m.x = nx; m.z = nz; }
    }
    const floor = mobFloorAt(m.x, m.z, -1);
    if (floor !== null) m.y += ((floor - 2.2) - m.y) * Math.min(1, dt * 6);
    const swing = Math.sin(m.t * 3.4) * 0.4;
    m.art.armL.rotation.x = swing;
    m.art.armR.rotation.x = -swing;
    m.art.legL.rotation.x = -swing;
    m.art.legR.rotation.x = swing;
    m.group.rotation.y = Math.atan2(-dx, -dz);
    m.group.rotation.x = Math.PI;   // it hangs under the highlands
    if (playing && dist < 1.9 && m.touchT <= 0 && p.invuln <= 0) touchPlayer(m, ctx, 1);
  }

  const punch = m.flash > 0 ? 1 + m.flash * 1.2 : 1;
  if (m.kind !== 'slime') m.group.scale.setScalar(punch);
  else m.group.scale.multiplyScalar(punch);
  m.group.position.set(m.x, m.y, m.z);
}

// ---------------------------------------------------------------- API

export function initMobs(opts) {
  sceneRef = opts.scene;
  playerRef = opts.player;
  callbacks = opts;
  built = true;
  resetMobs();
}

export function resetMobs() {
  for (const m of [...mobs]) sceneRef.remove(m.group);
  mobs.length = 0;
  for (const d of drops) sceneRef.remove(d.mesh);
  drops.length = 0;
  kills = 0;
  // a resident golem, a village slime and an ice-field slime: r4 places the day mobs
  // where their biome is, while ambient spawns still follow the player around
  spawn('golem', 81, 70, -1);
  spawn('slime', 41, 62, 1);
  spawn('slime', 61, 41, 1);
}

export function flipMobGravity() {
  // slimes drop to whichever island the player now shares; bats and the golem stay put
}

export function updateMobs(dt, t, ctx) {
  ctx.spawnTimer = (ctx.spawnTimer ?? 0) - dt;
  if (ctx.spawnTimer <= 0 && ctx.playing) {
    ctx.spawnTimer = ctx.night ? 4.6 : 6;
    spawnAmbient(1, ctx);
  }
  for (let i = mobs.length - 1; i >= 0; i--) updateMob(mobs[i], dt, ctx);
  updateDrops(dt, ctx);
}

export function dropsList() {
  return drops.map((d) => ({ type: d.type, x: d.x, y: d.y, z: d.z, landed: d.landed }));
}
export function spawnTestMob(kind, x, z, dir) { return spawn(kind, x, z, dir); }
export function killMob(kind) {
  const m = mobs.find((mob) => mob.kind === kind && !mob.dying);
  if (!m) return false;
  while (m.hp > 0) hurtMob(m, { x: 0.3, z: 0.3 });
  return true;
}

export function mobKills() { return kills; }
export function mobCount() { return mobs.filter((m) => !m.dying).length; }
export function listMobs() {
  return mobs.map((m) => ({ kind: m.kind, x: m.x, y: m.y, z: m.z, hp: m.hp }));
}
export function mobDebugList() {
  return mobs.map((m) => ({
    kind: m.kind, x: m.x, y: m.y, z: m.z, touchT: +m.touchT.toFixed(3),
  }));
}
export function posedGolem(x, z, dir) {
  const g = mobs.find((m) => m.kind === 'golem');
  if (!g) return;
  const f = mobFloorAt(x, z, dir);
  g.x = x; g.z = z; g.y = f === null ? g.y : f - 2.2;
  g.group.position.set(g.x, g.y, g.z);
}
