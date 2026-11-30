// UPFALL boss: the Void Lord. It wakes on the Ember Highlands when the fifth crystal is
// taken (or when the player walks up to the altar), and it fights in three phases:
// aimed orb volleys, then summoned wisps, then a faster volley that flips gravity on you
// and, on its own timer, a radial burst of orbs in every direction.
// Every attack is telegraphed with a visible ring before it lands, so it can be dodged.
import { MIRROR } from './world.js';
import { sfxBossHit, sfxBossRoar, sfxBossOrb, sfxBossCharge, sfxOrbHit, sfxBossPhase } from './audio.js';

const THREE = window.THREE;

let sceneRef = null;
let playerRef = null;
let callbacks = {};

let boss = null;
let state = null;

const MAX_HP = 60;
// Phase thresholds as fractions of health. Tightened so the last phase arrives a little
// sooner: the fight spends less time in the slow opening volleys.
const PHASE_II = 0.72;
const PHASE_III = 0.38;

// Round four moved the world: the Ember Highlands hangs with its flat underside at y=140
// (biomes.EMBER / ARENA), so the arena is the disc under it and the Void Lord hovers a
// little below the rim. These are the S1 world coordinates the arena art is pinned to.
const ARENA = { x: 76, z: 73, floor: 140, y: 136.2, r: 7.4 };
const ALTAR = { x: 76, z: 66, y: 140 };

let arenaGroup = null;
const totems = [];
let banner = null;
let bannerT = 0;

function makeArt() {
  const g = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.5, 1),
    new THREE.MeshBasicMaterial({ color: 0x241a3e }),
  );
  body.scale.set(1, 1.18, 0.95);

  const cloak = new THREE.Mesh(
    new THREE.ConeGeometry(1.85, 2.7, 9, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x1a1230, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
  );
  cloak.position.y = -1.55;
  cloak.rotation.x = Math.PI;

  const eyeL = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xff5e7a }),
  );
  eyeL.position.set(-0.42, 0.34, -1.28);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.42;

  const crown = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(
      new THREE.ConeGeometry(0.17, 0.95, 5),
      new THREE.MeshBasicMaterial({ color: 0x7c5cff }),
    );
    spike.position.set(Math.cos(a) * 1.15, 1.45, Math.sin(a) * 1.15);
    spike.rotation.z = -Math.cos(a) * 0.4;
    spike.rotation.x = Math.sin(a) * 0.4;
    crown.add(spike);
  }

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.3, 0.055, 6, 40),
    new THREE.MeshBasicMaterial({ color: 0x9a7bff, transparent: true, opacity: 0.75 }),
  );
  ring.rotation.x = Math.PI / 2;

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(2.9, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x6a4dff, transparent: true, opacity: 0.1,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide }),
  );

  g.add(body, cloak, eyeL, eyeR, crown, ring, halo);
  g.userData = { body, eyeL, eyeR, crown, ring, halo };
  return g;
}

// ---------------------------------------------------------------- arena art
// Ring markers on the Ember Highlands' underside, an ember arch around the altar portal,
// and a phase banner that unrolls over the lord when the fight turns. Nothing here is an
// obstacle: the markers sit flush on the floor so the arena stays walkable.
function buildArenaArt() {
  const g = new THREE.Group();
  g.name = 'void-arena';

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(ARENA.r, 0.12, 6, 64),
    new THREE.MeshBasicMaterial({ color: 0x8a5cff, transparent: true, opacity: 0.55 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.set(ARENA.x, ARENA.floor - 0.06, ARENA.z);
  g.add(ring);
  const inner = new THREE.Mesh(
    new THREE.TorusGeometry(ARENA.r * 0.55, 0.07, 6, 48),
    new THREE.MeshBasicMaterial({ color: 0xff6a8a, transparent: true, opacity: 0.4 }),
  );
  inner.rotation.x = Math.PI / 2;
  inner.position.set(ARENA.x, ARENA.floor - 0.06, ARENA.z);
  g.add(inner);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const tx = ARENA.x + Math.cos(a) * ARENA.r;
    const tz = ARENA.z + Math.sin(a) * ARENA.r;
    const pylon = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 1.15, 0.36),
      new THREE.MeshBasicMaterial({ color: 0x2a1c46 }),
    );
    shaft.position.y = -0.58;
    const tip = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      new THREE.MeshBasicMaterial({ color: 0xb18cff }),
    );
    tip.position.y = -1.3;
    pylon.add(shaft, tip);
    pylon.position.set(tx, ARENA.floor, tz);
    g.add(pylon);
    totems.push({ tip, phase: Math.random() * 6 });
  }

  // altar arch: two ember pillars and a lintel hanging under the rim around the portal
  const archMat = new THREE.MeshBasicMaterial({ color: 0x6b2a24 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff8a4a, transparent: true, opacity: 0.85 });
  for (const px of [ALTAR.x - 3, ALTAR.x + 3]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 3.6, 0.7), archMat);
    pillar.position.set(px, ALTAR.y - 1.8, ALTAR.z);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.24, 0.9), glowMat);
    cap.position.set(px, ALTAR.y - 3.62, ALTAR.z);
    g.add(pillar, cap);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.5, 0.8), glowMat);
  lintel.position.set(ALTAR.x, ALTAR.y - 3.6, ALTAR.z);
  g.add(lintel);
  const keystone = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34, 0),
    new THREE.MeshBasicMaterial({ color: 0xd8a6ff }),
  );
  keystone.position.set(ALTAR.x, ALTAR.y - 3.1, ALTAR.z);
  g.add(keystone);

  // phase banner: drawn once per phase into a canvas so it needs no fonts or images
  banner = new THREE.Sprite(new THREE.SpriteMaterial({
    map: bannerTexture('PHASE I'), transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  banner.scale.set(11, 2.75, 1);
  banner.position.set(ARENA.x, ARENA.y + 3.4, ARENA.z);
  g.add(banner);

  sceneRef.add(g);
  return g;
}

function bannerTexture(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 128);
  g.font = 'bold 64px "Trebuchet MS", Verdana, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(150,90,255,0.95)';
  g.shadowBlur = 26;
  g.fillStyle = '#ffe9ff';
  g.fillText(text, 256, 70);
  g.shadowBlur = 0;
  g.fillStyle = 'rgba(255,110,150,0.9)';
  g.fillRect(96, 106, 320, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function showBanner(text) {
  if (!banner) return;
  banner.material.map.dispose();
  banner.material.map = bannerTexture(text);
  banner.material.needsUpdate = true;
  banner.material.opacity = 0.95;
  bannerT = 2.6;
}

export function initBoss(opts) {
  sceneRef = opts.scene;
  playerRef = opts.player;
  callbacks = opts;
  if (!boss) {
    boss = { group: makeArt() };
    sceneRef.add(boss.group);
  }
  if (!arenaGroup) arenaGroup = buildArenaArt();
  resetBoss();
}

export function resetBoss() {
  for (const o of orbs) sceneRef.remove(o.mesh);
  orbs.length = 0;
  for (const t of telegraphs) {
    sceneRef.remove(t.mesh);
    if (t.target) sceneRef.remove(t.target);
  }
  telegraphs.length = 0;
  state = {
    alive: false, hp: MAX_HP, maxHp: MAX_HP, phase: 1,
    x: ARENA.x, y: ARENA.y + 0.3, z: ARENA.z, t: 0,
    attackT: 2.2, summonT: 5, flipT: 8, burstT: 6, burstWindup: 0, touchT: 0,
    telegraph: null, dying: 0, hurt: 0, wake: 0,
  };
  if (boss) boss.group.visible = false;
}

export function wakeBoss() {
  if (!state || state.alive) return;
  state.alive = true;
  state.hp = MAX_HP;
  state.phase = 1;
  state.attackT = 2.4;
  state.hurt = 0;
  if (boss) {
    boss.group.visible = true;
    boss.group.position.set(state.x, state.y, state.z);
  }
  sfxBossRoar();
  showBanner('THE VOID LORD');
  callbacks.onWake?.();
}

export function bossAlive() { return !!state && state.alive; }
export function bossPhase() { return state ? state.phase : 0; }
export function bossHp() { return state ? { hp: state.hp, maxHp: state.maxHp, phase: state.phase, alive: state.alive } : null; }

// ---------------------------------------------------------------- orbs

const orbs = [];
const telegraphs = [];

function orbTexture() {
  if (orbTexture.tex) return orbTexture.tex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(190,120,255,0.8)');
  grad.addColorStop(1, 'rgba(120,60,220,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  orbTexture.tex = new THREE.CanvasTexture(c);
  return orbTexture.tex;
}

export function spawnOrb(from, to, speed = 8.5) {
  const dir = new THREE.Vector3(to.x - from.x, to.y - from.y, to.z - from.z);
  const len = dir.length() || 1;
  dir.multiplyScalar(1 / len);
  const mesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.34, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 }),
  );
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: orbTexture(), color: 0xb070ff, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  glow.scale.set(2.6, 2.6, 1);
  mesh.add(glow);
  mesh.position.set(from.x, from.y, from.z);
  sceneRef.add(mesh);
  orbs.push({ mesh, vel: dir.multiplyScalar(speed), life: 4.2 });
  sfxBossOrb();
}

// A telegraph is two rings: one around the boss body and a ground ring exactly on the
// aim point, both blinking in warning red for ~0.8 s before the volley leaves.
function telegraphRing(color, opacity) {
  return new THREE.Mesh(
    new THREE.TorusGeometry(0.9, 0.07, 6, 28),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity }),
  );
}

function addTelegraph(x, y, z, scale, color, life, aim) {
  const mesh = telegraphRing(color, 0.85);
  mesh.position.set(x, y, z);
  mesh.lookAt(playerRef.pos.x, playerRef.pos.y + 1, playerRef.pos.z);
  sceneRef.add(mesh);
  const target = telegraphRing(color, 0.9);
  target.rotation.x = Math.PI / 2;
  target.position.set(aim.x, aim.y - 0.4, aim.z);
  sceneRef.add(target);
  telegraphs.push({ mesh, target, life, max: life, scale, aim });
  sfxBossCharge();
  return telegraphs[telegraphs.length - 1];
}

// Test/debug hook: fire a single orb from anywhere at anywhere.
export function spawnOrbAt(from, to, speed) { return spawnOrb(from, to, speed); }
export function telegraphActive() { return !!(state && state.telegraph); }
// Test hook: bring the next volley forward so a harness need not wait out the cadence.
export function forceBossAttack() {
  if (!state || !state.alive) return false;
  state.attackT = 0;
  return true;
}
export function orbCount() { return orbs.length; }
export function bossDebug() {
  return {
    alive: !!state && state.alive,
    telegraph: state && state.telegraph
      ? { x: state.telegraph.aim.x, y: state.telegraph.aim.y, z: state.telegraph.aim.z,
          life: state.telegraph.life }
      : null,
    telegraphCount: telegraphs.length,
    orbs: orbs.map((o) => ({
      x: o.mesh.position.x, y: o.mesh.position.y, z: o.mesh.position.z,
    })),
  };
}

// ---------------------------------------------------------------- combat

export function tryHitBoss(origin, dir, maxDist = 22, damage = 1) {
  if (!state || !state.alive) return false;
  const oy = state.y;
  const ox = state.x - origin.x, oy2 = oy - origin.y, oz = state.z - origin.z;
  const tca = ox * dir.x + oy2 * dir.y + oz * dir.z;
  if (tca < 0) return false;
  const d2 = ox * ox + oy2 * oy2 + oz * oz - tca * tca;
  const r = 1.9;
  if (d2 > r * r) return false;
  const t = tca - Math.sqrt(r * r - d2);
  if (t <= 0 || t > maxDist) return false;

  state.hp = Math.max(0, state.hp - damage);
  state.hurt = 0.18;
  sfxBossHit();
  callbacks.onHit?.(state.x, state.y, state.z);
  if (state.hp === 0) kill();
  return true;
}

function kill() {
  state.dying = 1.6;
  state.alive = false;
  callbacks.onBossDead?.(state.x, state.y, state.z);
}

// ---------------------------------------------------------------- per-frame

export function updateBoss(dt, t, ctx) {
  if (!state || !boss) return;

  // orbs: travel, time out, hit the player
  for (let i = orbs.length - 1; i >= 0; i--) {
    const o = orbs[i];
    o.life -= dt;
    o.mesh.position.addScaledVector(o.vel, dt);
    o.mesh.rotation.x += dt * 4;
    o.mesh.rotation.y += dt * 3;
    const p = ctx.player.pos;
    const d = o.mesh.position.distanceTo(new THREE.Vector3(p.x, p.y + 0.9, p.z));
    if (d < 0.95) {
      sfxOrbHit();
      callbacks.onOrbHit?.(o.mesh.position.x, o.mesh.position.y, o.mesh.position.z);
      sceneRef.remove(o.mesh);
      orbs.splice(i, 1);
      continue;
    }
    if (o.life <= 0) {
      sceneRef.remove(o.mesh);
      orbs.splice(i, 1);
    }
  }

  for (let i = telegraphs.length - 1; i >= 0; i--) {
    const g = telegraphs[i];
    g.life -= dt;
    const k = 1 - g.life / g.max;
    const blink = 0.55 + Math.sin(g.life * 42) * 0.45;
    g.mesh.scale.setScalar(0.4 + k * g.scale);
    g.mesh.material.opacity = 0.2 + k * 0.55 * Math.max(0.25, blink);
    g.mesh.material.color.setHex(blink > 0.5 ? 0xff2a4a : 0xffb030);
    g.mesh.rotation.z += dt * 2;
    if (g.target) {
      g.target.scale.setScalar(0.5 + k * 1.5);
      g.target.material.opacity = 0.25 + 0.65 * Math.max(0.2, blink);
      g.target.material.color.setHex(blink > 0.5 ? 0xff2a4a : 0xffb030);
      g.target.rotation.z += dt * 3;
    }
    if (g.life <= 0) {
      sceneRef.remove(g.mesh);
      if (g.target) sceneRef.remove(g.target);
      telegraphs.splice(i, 1);
    }
  }

  if (!boss.group.visible) return;

  if (state.dying > 0) {
    state.dying -= dt;
    boss.group.scale.setScalar(Math.max(0.001, state.dying / 1.6));
    boss.group.rotation.y += dt * 4;
    boss.group.position.y += dt * 1.4;
    if (state.dying <= 0) boss.group.visible = false;
    return;
  }

  if (!state.alive) return;

  state.t += dt;
  if (state.hurt > 0) state.hurt -= dt;

  const p = ctx.player.pos;
  const phase = state.hp > MAX_HP * PHASE_II ? 1 : state.hp > MAX_HP * PHASE_III ? 2 : 3;
  if (phase !== state.phase) {
    state.phase = phase;
    sfxBossPhase();
    showBanner(phase === 3 ? 'PHASE III · SURGE' : 'PHASE ' + ['I', 'II', 'III'][phase - 1]);
    callbacks.onPhase?.(phase);
  }

  // hover: circle the arena and bob
  const a = state.t * 0.5;
  const tx = ARENA.x + Math.cos(a) * 3.4;
  const tz = ARENA.z + Math.sin(a) * 3.4;
  state.x += (tx - state.x) * Math.min(1, dt * 1.4);
  state.z += (tz - state.z) * Math.min(1, dt * 1.4);
  const ty = ARENA.y + Math.sin(state.t * 1.6) * 0.5;
  state.y += (ty - state.y) * Math.min(1, dt * 2);

  boss.group.position.set(state.x, state.y, state.z);
  boss.group.rotation.y += dt * 0.5;
  boss.group.userData.ring.rotation.z += dt * 1.1;
  boss.group.userData.crown.rotation.y += dt * 0.45;
  const charge = state.telegraph ? 1.25 + Math.sin(state.t * 18) * 0.09 : 1;
  boss.group.userData.body.scale.set(charge, 1.18 * charge, 0.95 * charge);
  const hurt = state.hurt > 0;
  boss.group.userData.eyeL.material.color.setHex(hurt ? 0xffffff : 0xff5e7a);
  boss.group.userData.eyeR.material.color.setHex(hurt ? 0xffffff : 0xff5e7a);

  // arena totems breathe brighter with each phase; the banner fades on its own timer
  if (arenaGroup) {
    const heat = 0.45 + state.phase * 0.18;
    for (const tm of totems) {
      const pulse = 0.6 + Math.sin(state.t * 2.2 + tm.phase) * 0.4;
      tm.tip.material.color.setHex(state.phase === 3 ? 0xff8ab0 : 0xb18cff);
      tm.tip.scale.setScalar(0.9 + pulse * heat * 0.5);
      tm.tip.rotation.y += dt * 1.6;
    }
    if (bannerT > 0) {
      bannerT -= dt;
      banner.material.opacity = Math.min(0.95, bannerT * 0.9);
      banner.position.y = ARENA.y + 3.4 + Math.sin(state.t * 1.4) * 0.18;
    } else if (banner && banner.material.opacity !== 0) {
      banner.material.opacity = 0;
    }
  }

  // ---- attacks
  const cadence = state.phase === 1 ? 2.7 : state.phase === 2 ? 2.2 : 1.55;

  state.attackT -= dt;
  if (state.attackT <= 0 && !state.telegraph) {
    state.attackT = cadence + 1.2;
    // lock the aim where the player stands as the warning starts: the player can walk
    // out of the marked zone during the 0.8 s blink and the volley will miss.
    const aim = { x: p.x, y: p.y + 0.9, z: p.z };
    state.telegraph = addTelegraph(state.x, state.y, state.z,
      state.phase === 3 ? 4.2 : 3.2, 0xff6a8a, 0.8, aim);
    const shots = state.phase === 1 ? 1 : state.phase === 2 ? 2 : 3;
    const from = { x: state.x, y: state.y, z: state.z };
    state.pending = { shots, aim, from, delay: 0.8 };
  }

  if (state.pending) {
    state.pending.delay -= dt;
    if (state.pending.delay <= 0) {
      const { shots, from, aim } = state.pending;
      for (let i = 0; i < shots; i++) {
        const spread = (i - (shots - 1) / 2) * 2.4;
        spawnOrb(from, { x: aim.x + spread, y: aim.y, z: aim.z }, state.phase === 3 ? 11 : 8.5);
      }
      state.pending = null;
      state.telegraph = null;
    }
  }

  if (state.phase >= 2) {
    state.summonT -= dt;
    if (state.summonT <= 0) {
      state.summonT = 7;
      callbacks.summonWisps?.(2, state.x, state.y, state.z);
    }
  }

  if (state.phase >= 3) {
    state.flipT -= dt;
    if (state.flipT <= 0) {
      state.flipT = 9;
      callbacks.gravityTrap?.(state.x, state.y, state.z);
    }

    // radial burst: a windup charge, then orbs leave in every direction at once, so
    // standing still anywhere in the arena stops being safe for a moment.
    state.burstT -= dt;
    if (state.burstT <= 0 && !state.burstWindup) {
      state.burstT = 8;
      state.burstWindup = 0.6;
      sfxBossCharge();
      callbacks.onBurstWarn?.();
    }
    if (state.burstWindup > 0) {
      state.burstWindup -= dt;
      if (state.burstWindup <= 0) {
        state.burstWindup = 0;
        radialBurst(ctx.player.pos);
      }
    }
  }

  // a soft aura keeps the player moving instead of standing in the boss
  const dx = p.x - state.x, dy = (p.y + 0.9) - state.y, dz = p.z - state.z;
  if (dx * dx + dy * dy + dz * dz < 9 && ctx.playing) {
    state.touchT -= dt;
    if (state.touchT <= 0) {
      state.touchT = 1.3;
      callbacks.onAura?.();
    }
  }
}

// Eight orbs fan out from the boss body toward a ring around it at the player's height.
// Close in, the ring is only 4 blocks out, so the boss is briefly a hazard in all
// directions instead of one aimed line.
function radialBurst(p) {
  const n = 8;
  const from = { x: state.x, y: state.y - 0.4, z: state.z };
  const y = p.y + 0.9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + state.t * 0.7;
    spawnOrb(from, { x: state.x + Math.cos(a) * 4, y, z: state.z + Math.sin(a) * 4 }, 9.5);
  }
  callbacks.onBurst?.();
}

export function bossPos() {
  return state ? { x: state.x, y: state.y, z: state.z } : null;
}

export function poseBoss(hpFrac = 1) {
  state.alive = true;
  state.hp = Math.round(MAX_HP * hpFrac);
  state.phase = hpFrac > PHASE_II ? 1 : hpFrac > PHASE_III ? 2 : 3;
  state.attackT = 99;
  state.telegraph = null;
  state.pending = null;
  boss.group.visible = true;
  boss.group.position.set(state.x, state.y, state.z);
  bannerT = 0;
  if (banner) banner.material.opacity = 0;
}
