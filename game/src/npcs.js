// UPFALL mobs: three villagers on the ground island, two drifting sky-sheep, the
// void wisps that only come out at night, and the shards they leave behind.
// Every creature is built from plain boxes and spheres in code — no models, no textures.
import { B, MIRROR, SIZE, isSolid } from './world.js';
import { sfxMobHit, sfxWispPop, sfxVillagerBlip, sfxShard } from './audio.js';

const THREE = window.THREE;
const GRAV = 26;

let sceneRef = null;
let cameraRef = null;
let playerRef = null;
let bubblesEl = null;
let callbacks = {};

const villagers = [];
const sheep = [];
const wisps = [];
const shards = [];

let gravity = 1;
let wasNight = false;
let spawnTimer = 0;
let built = false;

// ---------------------------------------------------------------- ground queries

// Feet height of the island the given gravity uses: standing on the ground island
// when dir is +1, hanging under the mirrored sky island when dir is -1.
export function floorAt(x, z, dir) {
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

// Is there room for a body standing on that floor?
function clearAt(x, z, feetY, dir) {
  const bx = Math.floor(x), bz = Math.floor(z);
  if (dir > 0) {
    return !isSolid(bx, Math.floor(feetY), bz) && !isSolid(bx, Math.floor(feetY + 1.5), bz);
  }
  return !isSolid(bx, Math.floor(feetY - 0.1), bz) && !isSolid(bx, Math.floor(feetY - 1.6), bz);
}

// ---------------------------------------------------------------- shared art

let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.4)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

function halo(color, scale, opacity = 0.5) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  s.scale.set(scale, scale, 1);
  return s;
}

function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));
  m.position.set(x, y, z);
  return m;
}

// ---------------------------------------------------------------- villagers

const VILLAGER_DEFS = [
  {
    name: 'Pip',
    tunic: 0x5aa892, trim: 0x3d7a6a, pants: 0x2f4750, skin: 0xe0b48a, hair: 0x35281f,
    home: { x: 44.6, z: 60.2 },
    lines: [
      'The rock hums when you flip it.',
      'I pay in shards for coal. Bright rock, dull work.',
      'Mind the edge. It minds you back.',
    ],
    trade: { give: { type: B.WOOD, n: 3 }, get: { type: B.COAL, n: 1 } },
    quest: {
      title: 'Coal for the forge',
      text: 'Mine 3 coal ore and bring them back. The forge eats a seam a night.',
      kind: 'mine', type: B.COAL, n: 3,
      reward: { shards: 2 },
    },
  },
  {
    name: 'Maro',
    tunic: 0xc08a4a, trim: 0x8e6433, pants: 0x41372e, skin: 0xb8875d, hair: 0x241c16,
    home: { x: 52.0, z: 61.6 },
    lines: [
      'Ten seasons and this ledge stays level.',
      'Up is just down with better manners.',
      'Stone for a cloud slab. Cloud holds weight, strange as it sounds.',
    ],
    trade: { give: { type: B.STONE, n: 4 }, get: { type: B.CLOUD, n: 2 } },
    quest: {
      title: 'The ledge complains',
      text: 'Bring me 6 stone and I will patch the ledge. Take two emberstones for the trouble.',
      kind: 'mine', type: B.STONE, n: 6,
      reward: { type: B.EMBER, n: 2 },
    },
  },
  {
    name: 'Sella',
    tunic: 0x8f6aaa, trim: 0x6a4a85, pants: 0x332c42, skin: 0xd7a889, hair: 0x2a2030,
    home: { x: 46.4, z: 56.0 },
    lines: [
      'The sheep drift when the sky feels heavy.',
      'Two shards buys a crystal shard. Do not ask how.',
      'Craft a lantern. The wisps keep their distance.',
    ],
    trade: { give: { shards: 2 }, get: { type: B.CRYSTAL_ORE, n: 1 } },
    quest: {
      title: 'Clear the dark',
      text: 'Put down 3 of the things that hunt at night, and this crystal ore is yours.',
      kind: 'kill', n: 3,
      reward: { type: B.CRYSTAL_ORE, n: 1 },
    },
  },
  {
    name: 'Nilo',
    tunic: 0x4f7fbf, trim: 0x365d8e, pants: 0x2c2f45, skin: 0xc9926a, hair: 0x1f1a16,
    home: { x: 49.2, z: 63.8 },
    lines: [
      'Coal burns twice as long up here. Ask me why.',
      'That new seam in the Highlands sparkles when you hit it.',
      'Two coal for an emberstone. Fair is fair.',
    ],
    trade: { give: { type: B.COAL, n: 2 }, get: { type: B.EMBER, n: 1 } },
    quest: {
      title: 'A seam worth the walk',
      text: 'Dig 2 crystal ore out of the Ember Highlands. The nest on the north-west wall is rich.',
      kind: 'mine', type: B.CRYSTAL_ORE, n: 2,
      reward: { shards: 3 },
    },
  },
];

function buildVillager(def) {
  const g = new THREE.Group();
  const skin = def.skin, tunic = def.tunic, trim = def.trim;

  const legGeo = new THREE.BoxGeometry(0.17, 0.62, 0.19);
  legGeo.translate(0, -0.31, 0);
  const legL = new THREE.Mesh(legGeo, new THREE.MeshBasicMaterial({ color: def.pants }));
  legL.position.set(-0.13, 0.62, 0);
  const legR = legL.clone();
  legR.position.x = 0.13;

  const body = box(0.5, 0.62, 0.3, tunic, 0, 0.95, 0);
  const belt = box(0.52, 0.1, 0.32, trim, 0, 0.7, 0);

  const armGeo = new THREE.BoxGeometry(0.13, 0.52, 0.15);
  armGeo.translate(0, -0.26, 0);
  const armL = new THREE.Mesh(armGeo, new THREE.MeshBasicMaterial({ color: trim }));
  armL.position.set(-0.32, 1.22, 0);
  const armR = armL.clone();
  armR.position.x = 0.32;

  const head = box(0.42, 0.42, 0.4, skin, 0, 1.5, 0);
  const hair = box(0.44, 0.12, 0.42, def.hair, 0, 1.73, 0);
  const fringe = box(0.44, 0.1, 0.08, def.hair, 0, 1.66, -0.19);
  const eyeL = box(0.07, 0.09, 0.03, 0x14161f, -0.1, 1.51, -0.205);
  const eyeR = box(0.07, 0.09, 0.03, 0x14161f, 0.1, 1.51, -0.205);
  const nose = box(0.08, 0.1, 0.06, 0xc79363, 0, 1.43, -0.22);

  g.add(legL, legR, body, belt, armL, armR, head, hair, fringe, eyeL, eyeR, nose, halo(0xffe9c0, 0.9, 0.12));
  g.children[g.children.length - 1].position.y = 1.55;

  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.style.display = 'none';
  const nm = document.createElement('b');
  nm.textContent = def.name;
  const ln = document.createElement('span');
  bubble.append(nm, ln);
  if (bubblesEl) bubblesEl.appendChild(bubble);

  return {
    kind: 'villager', name: def.name, lines: def.lines, group: g,
    trade: def.trade, quest: def.quest, questState: 'idle', questShown: false,
    legL, legR, armL, armR, bubble, bubbleLine: ln, bubbleOn: false, lineIdx: 0, lineT: 0,
    x: def.home.x, z: def.home.z, y: 55, vy: 0, yaw: 0,
    home: { x: def.home.x, z: def.home.z },
    target: null, mode: 'idle', modeT: 1 + Math.random() * 3,
    walking: 0, falling: false, fallT: 0,
  };
}

function updateVillager(v, dt, ctx) {
  const dir = gravity;
  const player = ctx.player;

  // water-tight fall physics after a gravity flip
  if (v.falling) {
    v.vy -= dir * GRAV * dt;
    v.y += v.vy * dt;
    const floor = floorAt(v.x, v.z, dir);
    if (floor !== null && (dir > 0 ? v.y <= floor : v.y >= floor)) {
      v.y = floor; v.vy = 0; v.falling = false;
      v.mode = 'idle'; v.modeT = 1.2 + Math.random() * 2;
    } else if (v.y < -20 || v.y > SIZE.SY + 20) {
      v.y = floorAt(v.home.x, v.home.z, dir) ?? 55;
      v.vy = 0; v.falling = false;
    }
  } else {
    if (v.mode === 'idle' || v.mode === 'flee') {
      v.modeT -= dt;
      if (v.modeT <= 0) {
        if (v.mode === 'flee') { v.mode = 'idle'; v.modeT = 1.4 + Math.random() * 2; }
        else pickVillagerTarget(v, dir);
      }
    }
    if (v.mode === 'walk' || v.mode === 'flee') {
      const tx = v.target.x - v.x, tz = v.target.z - v.z;
      const d = Math.hypot(tx, tz);
      if (d < 0.22) {
        v.mode = 'idle'; v.modeT = 1.6 + Math.random() * 3; v.target = null;
      } else {
        const speed = v.mode === 'flee' ? 2.3 : 1.45;
        const nx = v.x + (tx / d) * speed * dt;
        const nz = v.z + (tz / d) * speed * dt;
        const f = floorAt(nx, nz, dir);
        if (f === null || Math.abs(f - v.y) > 1.7 || !clearAt(nx, nz, f, dir)) {
          pickVillagerTarget(v, dir);
        } else {
          v.x = nx; v.z = nz;
          v.y += (f - v.y) * Math.min(1, dt * 12);
          v.walking += dt * speed * 4.4;
          v.yaw = Math.atan2(-(tx / d), -(tz / d));
        }
      }
    }
    const floor = floorAt(v.x, v.z, dir);
    if (floor !== null && !v.falling) v.y += (floor - v.y) * Math.min(1, dt * 8);
  }

  // flee slowly from nearby wisps
  if (ctx.playing) {
    for (const w of wisps) {
      if (w.dying) continue;
      const dx = w.x - v.x, dy = w.y - (v.y + 0.9), dz = w.z - v.z;
      if (dx * dx + dy * dy + dz * dz < 36) {
        if (v.mode !== 'flee') {
          const d = Math.hypot(dx, dz) || 1;
          v.target = { x: v.x - (dx / d) * 5.5, z: v.z - (dz / d) * 5.5 };
          v.mode = 'flee'; v.modeT = 1.6;
        }
        break;
      }
    }
  }

  // A villager close enough to talk turns to face you and settles their arms,
  // so a conversation reads as a conversation instead of a walk-past.
  const talkX = player.pos.x - v.x, talkZ = player.pos.z - v.z;
  const facingYou = ctx.playing && !v.falling && talkX * talkX + talkZ * talkZ < 10;
  if (facingYou) v.yaw = Math.atan2(-talkX, -talkZ);

  // pose + limb swing
  v.group.position.set(v.x, v.y, v.z);
  v.group.rotation.x = dir < 0 ? Math.PI : 0;
  v.group.rotation.y = v.yaw;
  const swing = (v.mode === 'walk' || v.mode === 'flee') ? Math.sin(v.walking) * 0.55 : 0;
  const armScale = facingYou ? 0.25 : 1;
  v.legL.rotation.x = swing;
  v.legR.rotation.x = -swing;
  v.armL.rotation.x = -swing * 0.8 * armScale;
  v.armR.rotation.x = swing * 0.8 * armScale;

  updateBubble(v, dt, ctx, player, dir);
}

function pickVillagerTarget(v, dir) {
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 2.2 + Math.random() * 7;
    const tx = v.home.x + Math.cos(a) * r;
    const tz = v.home.z + Math.sin(a) * r;
    const f = floorAt(tx, tz, dir);
    if (f === null || Math.abs(f - v.y) > 2.2 || !clearAt(tx, tz, f, dir)) continue;
    v.target = { x: tx, z: tz };
    v.mode = 'walk';
    return;
  }
  v.mode = 'idle';
  v.modeT = 1 + Math.random() * 2;
}

const projectVec = new THREE.Vector3();
function updateBubble(v, dt, ctx, player, dir) {
  const dx = player.pos.x - v.x, dz = player.pos.z - v.z;
  const dy = (player.pos.y + 0.9) - (v.y + 0.9);
  const near = ctx.playing && dx * dx + dz * dz + dy * dy < 18;
  if (v.questState === 'done' && !v.questShown) {
    v.questShown = true;
    v.cheer = 'Thank you — your reward is in the hotbar!';
    if (v.bubbleOn) { v.bubbleOn = false; v.bubble.style.display = 'none'; }
  }
  if (!near) {
    if (v.bubbleOn) {
      v.bubbleOn = false;
      v.bubble.style.display = 'none';
    }
    v.lineT = 0;
    return;
  }
  if (!v.bubbleOn) {
    v.bubbleOn = true;
    v.bubble.style.display = 'flex';
    // a finished quest earns one thank-you line before the idle chatter resumes
    const line = v.cheer || v.lines[v.lineIdx % v.lines.length];
    v.cheer = null;
    v.bubbleLine.textContent = line;
    v.lineT = 5.5;
    sfxVillagerBlip();
  } else {
    v.lineT -= dt;
    if (v.lineT <= 0) {
      v.lineIdx += 1;
      v.bubbleLine.textContent = v.lines[v.lineIdx % v.lines.length];
      v.lineT = 5.5 + Math.random() * 2;
      sfxVillagerBlip();
    }
  }
  const anchorY = v.y + (dir > 0 ? 2.0 : 0.0);
  projectVec.set(v.x, anchorY, v.z).project(cameraRef);
  if (projectVec.z > 1 || projectVec.z < -1) {
    v.bubble.style.display = 'none';
    return;
  }
  v.bubble.style.display = 'flex';
  v.bubble.classList.toggle('below', dir < 0);
  v.bubble.style.left = ((projectVec.x * 0.5 + 0.5) * 100).toFixed(2) + '%';
  v.bubble.style.top = ((-projectVec.y * 0.5 + 0.5) * 100).toFixed(2) + '%';
}

// ---------------------------------------------------------------- sky-sheep

function buildSheep(tint) {
  const g = new THREE.Group();
  const wool = new THREE.MeshBasicMaterial({ color: tint });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.52, 1), wool);
  body.scale.set(1.5, 0.92, 1.1);
  const fluffA = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), wool);
  fluffA.position.set(0.42, 0.14, 0.12);
  const fluffB = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), wool);
  fluffB.position.set(-0.34, 0.2, -0.16);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.27, 1), new THREE.MeshBasicMaterial({ color: 0xe8e4f2 }));
  head.position.set(0, 0.1, -0.62);
  const earL = box(0.1, 0.12, 0.06, 0xd9d3e6, -0.2, 0.22, -0.62);
  const earR = box(0.1, 0.12, 0.06, 0xd9d3e6, 0.2, 0.22, -0.62);
  const eyeL = box(0.05, 0.06, 0.03, 0x22202c, -0.09, 0.08, -0.87);
  const eyeR = box(0.05, 0.06, 0.03, 0x22202c, 0.09, 0.08, -0.87);
  const haloM = halo(0xf6f1ff, 2.4, 0.22);
  g.add(body, fluffA, fluffB, head, earL, earR, eyeL, eyeR, haloM);
  return g;
}

function updateSheep(s, dt, ctx, t) {
  const dir = gravity;
  s.angle += dt * s.drift;
  const dx = s.home.x + Math.cos(s.angle) * s.radius;
  const dz = s.home.z + Math.sin(s.angle) * s.radius * 0.7;
  s.x += (dx - s.x) * Math.min(1, dt * 0.8);
  s.z += (dz - s.z) * Math.min(1, dt * 0.8);

  const floor = floorAt(s.x, s.z, dir);
  const targetY = (floor ?? (dir > 0 ? 56 : 136)) + 5.4 * dir + Math.sin(t * 0.8 + s.phase) * 0.55;

  // a soft spring, so a gravity flip sends them swooping to the other island
  s.vy += (targetY - s.y) * 3.2 * dt;
  s.vy *= 1 - Math.min(1, dt * 2.4);
  s.vy = Math.max(-46, Math.min(46, s.vy));
  s.y += s.vy * dt;

  s.group.position.set(s.x, s.y, s.z);
  s.group.rotation.x = dir < 0 ? Math.PI : 0;
  s.group.rotation.y += dt * 0.14;
  s.group.rotation.z = Math.sin(t * 0.5 + s.phase) * 0.12;
}

// ---------------------------------------------------------------- void wisps

function buildWisp() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.4, 1),
    new THREE.MeshBasicMaterial({ color: 0x2b1550 }),
  );
  const shell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.52, 1),
    new THREE.MeshBasicMaterial({ color: 0x8a4dff, transparent: true, opacity: 0.28,
      blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  const eyeL = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffdcff }),
  );
  eyeL.position.set(-0.14, 0.07, 0.37);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.14;
  const pupilL = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0x240636 }),
  );
  pupilL.position.set(-0.14, 0.06, 0.44);
  const pupilR = pupilL.clone();
  pupilR.position.x = 0.14;
  const haloM = halo(0x9b5cff, 3.3, 0.6);
  g.add(core, shell, eyeL, eyeR, pupilL, pupilR, haloM);
  return { group: g, core, shell, halo: haloM };
}

function spawnWisp(x, z, dir, yOverride) {
  if (wisps.length >= 6) return null;
  const floor = floorAt(x, z, dir);
  if (floor === null && yOverride === undefined) return null;
  const y = yOverride ?? (floor + 2.1 * dir);
  const art = buildWisp();
  art.group.position.set(x, y, z);
  art.group.scale.setScalar(0.01);
  sceneRef.add(art.group);
  const w = {
    ...art, x, z, y, vy: 0, hp: 3, born: 0, bob: Math.random() * 6,
    home: { x, z }, falling: false, dying: false, deadT: 0,
    flash: 0, chase: false, speed: 2.7 + Math.random() * 0.9,
  };
  // face the player on the very first frame
  art.group.lookAt(playerRef.pos.x, playerRef.pos.y + 0.8, playerRef.pos.z);
  wisps.push(w);
  return w;
}

function updateWisp(w, dt, ctx) {
  w.born += dt;
  const dir = gravity;

  if (w.dying) {
    w.deadT -= dt;
    w.group.scale.setScalar(Math.max(0.001, w.deadT / 0.5));
    w.group.rotation.y += dt * 8;
    if (w.deadT <= 0) removeWisp(w);
    return;
  }

  const player = ctx.player;
  const dx = player.pos.x - w.x;
  const dy = (player.pos.y + 0.9) - w.y;
  const dz = player.pos.z - w.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  w.chase = ctx.playing && dist < 14;

  if (w.falling) {
    w.vy -= dir * GRAV * dt;
    w.y += w.vy * dt;
    const floor = floorAt(w.x, w.z, dir);
    if (floor !== null && (dir > 0 ? w.y <= floor + 1.6 : w.y >= floor - 1.6)) {
      w.y = floor + 1.6 * dir; w.vy = 0; w.falling = false;
    }
  } else if (w.chase) {
    const inv = 1 / (dist || 1);
    const speed = w.speed;
    w.x += dx * inv * speed * dt;
    w.z += dz * inv * speed * dt;
    w.y += dy * inv * speed * 0.75 * dt;
    w.y += Math.sin(ctx.t * 2.1 + w.bob) * 0.35 * dt;
  } else {
    // idle drift around the spot it spawned, hovering near the gravity floor
    const floor = floorAt(w.home.x, w.home.z, dir);
    const hoverY = (floor ?? (dir > 0 ? 56 : 136)) + 2.4 * dir;
    w.x += (w.home.x + Math.sin(ctx.t * 0.3 + w.bob) * 2.4 - w.x) * Math.min(1, dt * 0.6);
    w.z += (w.home.z + Math.cos(ctx.t * 0.27 + w.bob) * 2.4 - w.z) * Math.min(1, dt * 0.6);
    w.y += (hoverY - w.y) * Math.min(1, dt * 1.6);
  }

  if (w.flash > 0) w.flash -= dt;
  const appear = Math.min(1, w.born / 0.45);
  const punch = w.flash > 0 ? 1 + w.flash * 1.4 : 1;
  w.group.scale.setScalar(appear * punch);
  w.group.position.set(w.x, w.y + Math.sin(ctx.t * 1.7 + w.bob) * 0.22, w.z);
  w.group.lookAt(player.pos.x, player.pos.y + 0.8, player.pos.z);
  w.core.material.color.setHex(w.flash > 0 ? 0xffd8ff : 0x2b1550);
  w.core.rotation.y += dt * 0.9;

  if (ctx.playing && dist < 1.35) callbacks.onPlayerHit?.();
}

function removeWisp(w) {
  const i = wisps.indexOf(w);
  if (i >= 0) wisps.splice(i, 1);
  sceneRef.remove(w.group);
}

function hitWisp(w, dir) {
  w.hp -= 1;
  w.flash = 0.22;
  const len = Math.hypot(dir.x, dir.z) || 1;
  w.x += (dir.x / len) * 0.55;
  w.z += (dir.z / len) * 0.55;
  sfxMobHit();
  if (w.hp <= 0) {
    w.dying = true;
    w.deadT = 0.5;
    sfxWispPop();
    dropShard(w.x, w.y, w.z);
    callbacks.onWispKilled?.();
  }
}

// ---------------------------------------------------------------- shards

function dropShard(x, y, z) {
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.15, 0),
    new THREE.MeshBasicMaterial({ color: 0xbdf8ff }),
  );
  const h = halo(0x7de8ff, 1.1, 0.6);
  group.add(core, h);
  group.position.set(x, y, z);
  sceneRef.add(group);
  shards.push({ group, core, x, y, z, vy: 0, landed: false, age: 0 });
}

function updateShard(s, dt, ctx) {
  s.age += dt;
  const dir = gravity;
  if (!s.landed) {
    s.vy -= dir * 22 * dt;
    s.y += s.vy * dt;
    const floor = floorAt(s.x, s.z, dir);
    if (floor !== null && (dir > 0 ? s.y <= floor + 0.5 : s.y >= floor - 0.5)) {
      s.y = floor + 0.5 * dir;
      s.vy = 0;
      s.landed = true;
    }
    if (s.y < -30 || s.y > SIZE.SY + 30) { removeShard(s); return; }
  }
  s.group.position.set(s.x, s.y + Math.sin(ctx.t * 2.4 + s.age) * 0.12, s.z);
  s.core.rotation.y += dt * 2.2;
  s.core.rotation.x += dt * 0.9;
  if (ctx.playing) {
    const dx = s.x - ctx.player.pos.x;
    const dy = s.y - (ctx.player.pos.y + 0.9);
    const dz = s.z - ctx.player.pos.z;
    if (dx * dx + dy * dy + dz * dz < 2.3) {
      removeShard(s);
      sfxShard();
      callbacks.onShard?.();
    }
  }
}

function removeShard(s) {
  const i = shards.indexOf(s);
  if (i >= 0) shards.splice(i, 1);
  sceneRef.remove(s.group);
}

// ---------------------------------------------------------------- public API

export function initNPCs(opts) {
  sceneRef = opts.scene;
  cameraRef = opts.camera;
  playerRef = opts.player;
  bubblesEl = opts.bubbles;
  callbacks = opts;
  if (built) { resetNPCs(); return; }
  built = true;

  for (const def of VILLAGER_DEFS) {
    const v = buildVillager(def);
    v.y = floorAt(v.x, v.z, 1) ?? 55;
    sceneRef.add(v.group);
    v.group.position.set(v.x, v.y, v.z);
    villagers.push(v);
  }

  const sheepDefs = [
    { home: { x: 40.5, z: 57.5 }, radius: 8, drift: 0.11, phase: 0.6, angle: 0.4 },
    { home: { x: 55.5, z: 55.0 }, radius: 6.5, drift: -0.09, phase: 2.2, angle: 3.1 },
  ];
  for (const d of sheepDefs) {
    const group = buildSheep(0xf4f1ff);
    const s = { ...d, group, x: d.home.x, z: d.home.z, y: 60, vy: 0 };
    sceneRef.add(group);
    group.position.set(s.x, s.y, s.z);
    sheep.push(s);
  }

  resetNPCs();
}

export function resetNPCs() {
  for (const w of [...wisps]) removeWisp(w);
  for (const s of [...shards]) removeShard(s);
  gravity = 1;
  wasNight = false;
  spawnTimer = 0;
  for (const v of villagers) {
    v.x = v.home.x; v.z = v.home.z;
    v.y = floorAt(v.x, v.z, 1) ?? 55;
    v.vy = 0; v.falling = false; v.mode = 'idle'; v.modeT = 1 + Math.random() * 3;
    v.target = null; v.walking = 0; v.lineIdx = 0; v.lineT = 0;
    v.questState = 'idle'; v.questShown = false; v.cheer = null;
    v.bubble.style.display = 'none'; v.bubbleOn = false;
    v.group.position.set(v.x, v.y, v.z);
    v.group.rotation.set(0, 0, 0);
  }
  for (const s of sheep) {
    s.x = s.home.x; s.z = s.home.z;
    s.y = (floorAt(s.x, s.z, 1) ?? 55) + 5.4;
    s.vy = 0;
    s.angle = Math.random() * Math.PI * 2;
    s.group.position.set(s.x, s.y, s.z);
  }
}

export function flipGravity(dir) {
  gravity = dir;
  for (const v of villagers) {
    v.falling = true; v.vy = 0; v.mode = 'idle'; v.modeT = 1.4; v.target = null;
  }
  for (const w of wisps) {
    if (w.dying) continue;
    w.falling = true; w.vy = 0;
  }
  for (const s of shards) s.landed = false;
}

export function tryHitWisp(origin, dir, maxDist = 24) {
  let best = null, bestT = Infinity;
  for (const w of wisps) {
    if (w.dying) continue;
    const ox = w.x - origin.x, oy = w.y - origin.y, oz = w.z - origin.z;
    const tca = ox * dir.x + oy * dir.y + oz * dir.z;
    if (tca < 0) continue;
    const d2 = ox * ox + oy * oy + oz * oz - tca * tca;
    const r = 0.85;
    if (d2 > r * r) continue;
    const t = tca - Math.sqrt(r * r - d2);
    if (t > 0 && t < bestT && t < maxDist) { best = w; bestT = t; }
  }
  if (!best) return false;
  hitWisp(best, dir);
  return true;
}

function spawnWave(n, ctx) {
  for (let i = 0; i < n; i++) {
    if (wisps.filter((w) => !w.dying).length >= 6) return;
    let placed = null;
    for (let tries = 0; tries < 10 && !placed; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = 5 + Math.random() * 8;
      const x = ctx.player.pos.x + Math.cos(a) * r;
      const z = ctx.player.pos.z + Math.sin(a) * r;
      placed = spawnWisp(x, z, gravity);
    }
    if (!placed) {
      const f = floorAt(ctx.player.pos.x, ctx.player.pos.z, gravity);
      spawnWisp(ctx.player.pos.x + 2.5, ctx.player.pos.z - 3, gravity,
        f === null ? undefined : f + 2.1 * gravity);
    }
  }
}

function burnAll() {
  let any = false;
  for (const w of wisps) {
    if (!w.dying) { w.dying = true; w.deadT = 0.55; any = true; }
  }
  if (any) sfxWispPop();
}

export function aliveWispCount() {
  return wisps.filter((w) => !w.dying).length;
}

// ---------------------------------------------------------------- villagers: trade / quest

export function allVillagers() {
  return villagers;
}

// The villager close enough to talk to, if any.
export function villagerNear(x, y, z, r = 3.6) {
  let best = null, bestD = r * r;
  for (const v of villagers) {
    const dx = v.x - x, dy = (v.y + 0.9) - y, dz = v.z - z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < bestD) { best = v; bestD = d; }
  }
  return best;
}

// Boss phase two calls this: the Void Lord spits wisps into its own arena.
export function summonWispsAt(x, y, z, n = 2) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const w = spawnWisp(x + Math.cos(a) * 3.2, z + Math.sin(a) * 3.2, -1, y - 1.5);
    if (w) w.falling = false;
  }
}

export function updateNPCs(dt, t, ctx) {
  const isNight = !!ctx.night;
  if (isNight !== wasNight) {
    wasNight = isNight;
    if (isNight) {
      if (ctx.playing) spawnWave(4, ctx);
    } else {
      burnAll();
    }
  }
  if (isNight && ctx.playing) {
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTimer = 5;
      if (aliveWispCount() < 6) spawnWave(1, ctx);
    }
  }

  for (const v of villagers) updateVillager(v, dt, ctx);
  for (const s of sheep) updateSheep(s, dt, ctx, t);
  for (let i = wisps.length - 1; i >= 0; i--) updateWisp(wisps[i], dt, ctx);
  for (let i = shards.length - 1; i >= 0; i--) updateShard(shards[i], dt, ctx);
}

export function debugState() {
  return {
    gravity,
    villagers: villagers.map((v) => ({ name: v.name, x: v.x, y: v.y, z: v.z, falling: v.falling })),
    sheep: sheep.map((s) => ({ x: s.x, y: s.y, z: s.z })),
    wisps: wisps.map((w) => ({ x: w.x, y: w.y, z: w.z, hp: w.hp, falling: w.falling, dying: w.dying })),
    shards: shards.map((s) => ({ x: s.x, y: s.y, z: s.z, landed: s.landed })),
  };
}

// ---------------------------------------------------------------- screenshot poses

export function poseVillage() {
  const spots = [[46.9, 60.4], [50.9, 58.0], [44.4, 58.2], [52.4, 63.0]];
  villagers.forEach((v, i) => {
    const [x, z] = spots[i % spots.length];
    v.x = x; v.z = z;
    v.y = floorAt(x, z, 1) ?? v.y;
    v.vy = 0; v.falling = false;
    v.mode = 'idle'; v.modeT = 12 + i;
    v.target = null; v.walking = 0;
    v.yaw = Math.atan2(-(playerRef.pos.x - v.x), -(playerRef.pos.z - v.z));
    v.group.position.set(v.x, v.y, v.z);
    v.group.rotation.set(0, v.yaw, 0);
  });
  // keep the sky-sheep at the edges of the shot: floating over the middle reads as a blob
  sheep.forEach((s, i) => {
    s.x = i === 0 ? 41.4 : 55.6;
    s.z = i === 0 ? 55.2 : 52.4;
    s.y = (floorAt(s.x, s.z, 1) ?? 55) + 3.2;
    s.vy = 0;
    s.group.position.set(s.x, s.y, s.z);
  });
}

export function poseNight() {
  resetNightPose();
  // kept away from updateNPCs' own wave so the shot is not overcrowded
  wasNight = true;
  spawnTimer = 60;
  const offsets = [[-5.5, -6.5], [4.5, -7.5], [-1.0, -9.5], [6.5, -4.0], [-6.5, -3.5]];
  for (const [ox, oz] of offsets) {
    spawnWisp(playerRef.pos.x + ox, playerRef.pos.z + oz, 1);
  }
}

function resetNightPose() {
  for (const w of [...wisps]) removeWisp(w);
}

export function poseFlip() {
  // everything is already falling from the flip; put one wisp mid-fall in view
  const w = spawnWisp(playerRef.pos.x + 1.7, playerRef.pos.z - 3.8, -1,
    playerRef.pos.y + 4.4);
  if (w) {
    w.falling = true;
    w.vy = 2;
  }
}
