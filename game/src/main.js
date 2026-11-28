// UPFALL: a two-sided voxel sandbox. Three.js scene, first-person block building,
// and one twist: gravity can be turned over so the void becomes a floor.
import {
  B, KIND, MIRROR, SIZE, generate, buildAll, regenerate, flushDirty, getBlock, setBlock, isSolid,
  raycast, surfaceY, groundTop,
} from './world.js';
import {
  initAudio, sfxBreak, sfxPlace, sfxPickup, sfxFlip, sfxHurt, sfxOver, sfxWin,
  sfxNightSting,
} from './audio.js';
import {
  initNPCs, updateNPCs, tryHitWisp, flipGravity as flipMobGravity,
  resetNPCs, poseVillage, poseNight, poseFlip, aliveWispCount, debugState, floorAt,
} from './npcs.js';

const THREE = window.THREE;

// ---------------------------------------------------------------- renderer / scene
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0a1120, 0.0085);

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 500);
camera.rotation.order = 'YXZ';

// ------------------------------- sky dome (canvas gradient, no image files)
function skyTexture() {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#060a16');
  grad.addColorStop(0.35, '#0d1a33');
  grad.addColorStop(0.52, '#173a5a');
  grad.addColorStop(0.60, '#1d5a72');
  grad.addColorStop(0.75, '#0c1a2c');
  grad.addColorStop(1.0, '#05070f');
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const skyMat = new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false });
{
  const sky = new THREE.Mesh(new THREE.SphereGeometry(320, 24, 16), skyMat);
  sky.name = 'sky';
  scene.add(sky);
}

generate();
buildAll(scene);

// ---------------------------------------------------------------- crystals
const crystalGroup = new THREE.Group();
scene.add(crystalGroup);

function glowSprite(color = 0x8ff4ff, warm = false) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  if (warm) {
    grad.addColorStop(0.35, 'rgba(255,214,140,0.6)');
    grad.addColorStop(1, 'rgba(255,170,60,0)');
  } else {
    grad.addColorStop(0.35, 'rgba(150,246,255,0.55)');
    grad.addColorStop(1, 'rgba(120,220,255,0)');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.Sprite(new THREE.SpriteMaterial({
    map: t, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  return m;
}

const crystalSpots = [
  // [x, z, onSky]
  [33, 63, false], [62, 60, false], [47, 30, false],
  [33, 63, true], [62, 60, true], [47, 30, true],
];

const crystals = [];
for (const [cx, cz, sky] of crystalSpots) {
  const top = groundTop(cx, cz);
  if (top < 0) continue;
  const y = sky ? 2 * MIRROR - top + 0.5 : top + 1.5;
  const g = new THREE.Group();
  g.position.set(cx + 0.5, y, cz + 0.5);
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 0),
    new THREE.MeshBasicMaterial({ color: 0xbdfbff }),
  );
  const halo = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.72, 0),
    new THREE.MeshBasicMaterial({ color: 0x66e2ff, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  const glow = glowSprite();
  glow.scale.set(4.4, 4.4, 1);
  glow.material.transparent = true;
  glow.material.opacity = 0.7;
  g.add(core, halo, glow);
  crystalGroup.add(g);
  crystals.push({ group: g, core, halo, glow, taken: false, base: y });
}

// ---------------------------------------------------------------- flip gates
const gateGroup = new THREE.Group();
scene.add(gateGroup);
const gates = [];
{
  const gx = 47, gz = 47;
  const top = groundTop(gx, gz);
  const spots = [top + 1.6, 2 * MIRROR - top - 0.9];
  for (const gy of spots) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.45, 0.11, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.85 }),
    );
    ring.position.set(gx + 0.5, gy, gz + 0.5);
    ring.rotation.x = Math.PI / 2;
    const inner = new THREE.Mesh(
      new THREE.TorusGeometry(1.45, 0.34, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xffb03a, transparent: true, opacity: 0.12,
        blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    inner.position.copy(ring.position);
    inner.rotation.copy(ring.rotation);
    gateGroup.add(ring, inner);
    gates.push({ pos: ring.position.clone(), ring, inner });
  }
}

// ---------------------------------------------------------------- lantern glows
// A placed lantern owns a warm additive sprite, so it reads as a light source even
// though the world shader is unlit.
const lanternGlows = new Map();
const lanternList = [];
function lanternKey(x, y, z) { return x + ',' + y + ',' + z; }

function addLanternGlow(x, y, z) {
  const key = lanternKey(x, y, z);
  if (lanternGlows.has(key)) return;
  const s = glowSprite(0xffc46a, true);
  s.material.transparent = true;
  s.material.opacity = 0.6;
  s.scale.set(3.8, 3.8, 1);
  s.position.set(x + 0.5, y + 0.5, z + 0.5);
  s.userData.phase = Math.random() * 6;
  scene.add(s);
  lanternGlows.set(key, s);
  lanternList.push(s);
}

function removeLanternGlow(x, y, z) {
  const key = lanternKey(x, y, z);
  const s = lanternGlows.get(key);
  if (!s) return;
  scene.remove(s);
  lanternGlows.delete(key);
  const i = lanternList.indexOf(s);
  if (i >= 0) lanternList.splice(i, 1);
}

function clearLanternGlows() {
  for (const s of [...lanternList]) scene.remove(s);
  lanternGlows.clear();
  lanternList.length = 0;
}

// ---------------------------------------------------------------- ambient debris
const debris = [];
{
  const mat = new THREE.MeshBasicMaterial({ color: 0x2b3a50 });
  const mat2 = new THREE.MeshBasicMaterial({ color: 0x36506b });
  for (let i = 0; i < 22; i++) {
    const r = 0.4 + Math.random() * 1.1;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), i % 3 ? mat : mat2);
    const ang = Math.random() * Math.PI * 2;
    const dist = 34 + Math.random() * 46;
    m.position.set(
      48 + Math.cos(ang) * dist,
      78 + Math.random() * 34,
      48 + Math.sin(ang) * dist,
    );
    m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    m.userData.spin = (Math.random() - 0.5) * 0.5;
    scene.add(m);
    debris.push(m);
  }
}

// ---------------------------------------------------------------- state
const HALF_W = 0.31;
const HEIGHT = 1.78;
const EYE = 1.62;

const player = {
  pos: new THREE.Vector3(48, 60, 64),
  vel: new THREE.Vector3(),
  yaw: Math.PI, pitch: -0.06,
  onGround: false,
  gravity: 1,          // 1 = down, -1 = up
  lastSafe: new THREE.Vector3(48, 60, 64),
  invuln: 0,
  roll: 0,
};

const STARTER = {
  [B.GRASS]: 12, [B.DIRT]: 8, [B.STONE]: 6, [B.WOOD]: 4, [B.LEAVES]: 4, [B.ORE]: 2, [B.LANTERN]: 0,
};

const state = {
  mode: 'title',      // title | playing | over | win
  hearts: 3,
  got: 0,
  startedAt: 0,
  elapsed: 0,
  selected: 0,
  locked: false,
  gateCool: 0,
  inv: { ...STARTER },
  shards: 0,
  wispKills: 0,
  craftOpen: false,
  timeOfDay: 0,       // seconds into the 240s cycle
  dayNum: 1,
  night: false,
};

// ---------------------------------------------------------------- day / night
const DAY_LEN = 150;
const NIGHT_LEN = 90;
const CYCLE = DAY_LEN + NIGHT_LEN;
const skyDay = new THREE.Color(0xffffff).multiplyScalar(1.34);
const skyNight = new THREE.Color(0x333a72);
const fogDay = new THREE.Color(0x14263d);
const fogNight = new THREE.Color(0x05070f);
const tintEl = document.getElementById('nightTint');
const tmpColor = new THREE.Color();

// 1 = full day, 0 = deep night, smooth dusk and dawn
function lightLevel(t) {
  if (t < DAY_LEN - 15) return 1;
  if (t < DAY_LEN) return 1 - (t - (DAY_LEN - 15)) / 15;
  if (t < CYCLE - 15) return 0;
  return (t - (CYCLE - 15)) / 15;
}

const HUD = {
  root: document.getElementById('hud'),
  crystals: document.getElementById('crystalCount'),
  hearts: document.getElementById('hearts'),
  gravText: document.getElementById('gravText'),
  gravTag: document.getElementById('gravTag'),
  arrow: document.getElementById('arrow'),
  alt: document.getElementById('alt'),
  hotbar: document.getElementById('hotbar'),
  toast: document.getElementById('toast'),
  flash: document.getElementById('flash'),
  title: document.getElementById('titleScreen'),
  over: document.getElementById('overScreen'),
  overCrystals: document.getElementById('overCrystals'),
  win: document.getElementById('winScreen'),
  winTime: document.getElementById('winTime'),
  loading: document.getElementById('loading'),
  shards: document.getElementById('shardCount'),
  wisps: document.getElementById('wispCount'),
  dayNum: document.getElementById('dayNum'),
  skyIcon: document.getElementById('skyIcon'),
  timeFill: document.getElementById('timeFill'),
  craft: document.getElementById('craftPanel'),
  recipeCost: document.getElementById('recipeCost'),
  craftBtn: document.getElementById('craftBtn'),
};

// hotbar: six mined blocks plus the crafted lantern
const order = [B.GRASS, B.DIRT, B.STONE, B.WOOD, B.LEAVES, B.ORE, B.LANTERN];
const slotEls = [];
order.forEach((type, i) => {
  const el = document.createElement('div');
  el.className = 'slot' + (i === 0 ? ' sel' : '');
  const sw = document.createElement('div');
  sw.className = 'sw';
  const c = KIND[type];
  sw.style.background = '#' + (c.top !== undefined ? c.top : c.color).toString(16).padStart(6, '0');
  const n = document.createElement('div');
  n.className = 'n';
  n.textContent = String(i + 1);
  const count = document.createElement('div');
  count.className = 'c';
  count.textContent = '0';
  el.append(sw, n, count);
  HUD.hotbar.appendChild(el);
  slotEls.push(el);
});

function renderHotbar() {
  order.forEach((type, i) => {
    const n = state.inv[type] || 0;
    const el = slotEls[i];
    el.querySelector('.c').textContent = String(n);
    el.classList.toggle('empty', n <= 0);
  });
  updateCraftPanel();
}

function renderStats() {
  HUD.crystals.textContent = String(state.got);
  HUD.shards.textContent = String(state.shards);
  HUD.wisps.textContent = String(state.wispKills);
  HUD.dayNum.textContent = String(state.dayNum);
}

function renderHearts() {
  HUD.hearts.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const h = document.createElement('div');
    h.className = 'heart' + (i < state.hearts ? '' : ' lost');
    HUD.hearts.appendChild(h);
  }
}

function renderGravity() {
  const up = player.gravity < 0;
  HUD.gravText.textContent = up ? 'UP' : 'DOWN';
  HUD.arrow.textContent = up ? '▲' : '▼';
  HUD.gravTag.classList.toggle('up', up);
}

// ---------------------------------------------------------------- crafting
function updateCraftPanel() {
  if (!HUD.recipeCost) return;
  const stone = state.inv[B.STONE] || 0;
  const ok = stone >= 3 && state.shards >= 1;
  HUD.recipeCost.textContent = `3 stone + 1 shard  (have ${stone} stone, ${state.shards} shards)`;
  HUD.craftBtn.disabled = !ok;
}

function toggleCraft(force) {
  if (state.mode !== 'playing' && force !== true) return;
  const open = force === undefined ? !state.craftOpen : force;
  state.craftOpen = open;
  HUD.craft.classList.toggle('on', open);
  if (open) {
    mouse.left = false;
    mouse.right = false;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    updateCraftPanel();
  }
}

function craftLantern() {
  if ((state.inv[B.STONE] || 0) < 3 || state.shards < 1) {
    toast('Need 3 stone and 1 shard');
    return;
  }
  state.inv[B.STONE] -= 3;
  state.shards -= 1;
  state.inv[B.LANTERN] = (state.inv[B.LANTERN] || 0) + 1;
  renderHotbar();
  renderStats();
  sfxPlace();
  toast('Lantern crafted — press 7 to place it', 2600);
}

HUD.craftBtn.addEventListener('click', craftLantern);

let toastTimer = 0;
function toast(msg, ms = 1800) {
  if (window.__demoShot) return;
  HUD.toast.textContent = msg;
  HUD.toast.style.opacity = '1';
  HUD.toast.style.transform = 'translateX(-50%) translateY(0)';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    HUD.toast.style.opacity = '0';
    HUD.toast.style.transform = 'translateX(-50%) translateY(10px)';
  }, ms);
}

function flash(a = 0.35) {
  HUD.flash.style.opacity = String(a);
  setTimeout(() => { HUD.flash.style.opacity = '0'; }, 110);
}

// ---------------------------------------------------------------- physics
function collides(px, py, pz) {
  const x0 = Math.floor(px - HALF_W), x1 = Math.floor(px + HALF_W);
  const y0 = Math.floor(py), y1 = Math.floor(py + HEIGHT - 0.001);
  const z0 = Math.floor(pz - HALF_W), z1 = Math.floor(pz + HALF_W);
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++)
        if (isSolid(x, y, z)) return true;
  return false;
}

function intersectsPlayer(bx, by, bz) {
  return (
    bx + 1 > player.pos.x - HALF_W && bx < player.pos.x + HALF_W &&
    bz + 1 > player.pos.z - HALF_W && bz < player.pos.z + HALF_W &&
    by + 1 > player.pos.y && by < player.pos.y + HEIGHT
  );
}

function grounded() {
  const py = player.pos.y - 0.06 * player.gravity;
  return collides(player.pos.x, py, player.pos.z);
}

function moveAxis(axis, amount) {
  if (!amount) return;
  const steps = Math.max(1, Math.ceil(Math.abs(amount) / 0.06));
  const step = amount / steps;
  const p = player.pos;
  for (let i = 0; i < steps; i++) {
    if (axis === 'x') {
      if (collides(p.x + step, p.y, p.z)) { player.vel.x = 0; return; }
      p.x += step;
    } else if (axis === 'y') {
      if (collides(p.x, p.y + step, p.z)) {
        if (player.vel.y * Math.sign(step) > 0) player.vel.y = 0;
        return;
      }
      p.y += step;
    } else {
      if (collides(p.x, p.y, p.z + step)) { player.vel.z = 0; return; }
      p.z += step;
    }
  }
}

// ---------------------------------------------------------------- input
const keys = new Set();
const mouse = { left: false, right: false };
let breakTimer = 0;
let placeCooldown = 0;

const canvas = renderer.domElement;

function lock() {
  if (document.pointerLockElement === canvas) return;
  try {
    const p = canvas.requestPointerLock();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (e) { /* a gesture is required; the hint toast covers it */ }
}

canvas.addEventListener('mousedown', (e) => {
  if (state.mode !== 'playing') return;
  if (state.craftOpen) return;
  if (!state.locked) { lock(); return; }
  if (e.button === 0) { mouse.left = true; breakTimer = 0; }
  if (e.button === 2) { mouse.right = true; tryPlace(); }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouse.left = false;
  if (e.button === 2) mouse.right = false;
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('pointerlockchange', () => {
  state.locked = document.pointerLockElement === canvas;
  if (!state.locked && state.mode === 'playing') {
    toast('Click the world to look around', 2400);
  }
});

document.addEventListener('mousemove', (e) => {
  if (!state.locked || state.mode !== 'playing') return;
  const s = 0.0022;
  player.yaw -= e.movementX * s;
  player.pitch -= e.movementY * s;
  const lim = Math.PI / 2 - 0.02;
  player.pitch = Math.max(-lim, Math.min(lim, player.pitch));
});

window.addEventListener('keydown', (e) => {
  const k = e.code;
  if (state.mode === 'title') {
    if (k === 'Enter' || k === 'Space') startGame();
    return;
  }
  if (state.mode === 'over' || state.mode === 'win') {
    if (k === 'Enter' || k === 'KeyR') restart();
    return;
  }
  if (k === 'KeyG') { flipGravity(); return; }
  if (k === 'KeyC') { toggleCraft(); return; }
  if (k.startsWith('Digit')) {
    const n = Number(k.slice(5));
    if (n >= 1 && n <= order.length) selectSlot(n - 1);
    return;
  }
  if (k === 'Space') e.preventDefault();
  keys.add(k);
});

window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); mouse.left = mouse.right = false; });

function selectSlot(i) {
  if (i < 0 || i >= order.length) return;
  state.selected = i;
  slotEls.forEach((el, j) => el.classList.toggle('sel', i === j));
}

// ---------------------------------------------------------------- actions
function aim() {
  const origin = new THREE.Vector3(player.pos.x, player.pos.y + EYE, player.pos.z);
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  return { origin, dir };
}

function targetBlock() {
  const { origin, dir } = aim();
  return raycast(origin, dir, 6.5);
}

// Left-click swings at wisps first, then mines the block behind them. Returns the
// delay before the next swing.
function doBreak() {
  const { origin, dir } = aim();
  const hit = raycast(origin, dir, 6.5);
  let blockDist = Infinity;
  if (hit) {
    blockDist = Math.hypot(
      hit.x + 0.5 - origin.x, hit.y + 0.5 - origin.y, hit.z + 0.5 - origin.z,
    );
  }
  if (tryHitWisp(origin, dir, blockDist)) return 0.34;
  if (!hit) return 0.19;
  if (hit.y <= 1 || hit.y >= SIZE.SY - 2) return 0.19;
  setBlock(hit.x, hit.y, hit.z, B.AIR);
  flushDirty();
  sfxBreak();
  if (hit.type === B.LANTERN) removeLanternGlow(hit.x, hit.y, hit.z);
  state.inv[hit.type] = (state.inv[hit.type] || 0) + 1;
  renderHotbar();
  spawnPuff(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, hit.type);
  return 0.19;
}

function tryPlace() {
  if (placeCooldown > 0) return;
  const type = order[state.selected];
  if (!type) return;
  const hit = targetBlock();
  if (!hit) return;
  const bx = hit.x + hit.nx, by = hit.y + hit.ny, bz = hit.z + hit.nz;
  if (!inBoundsSafe(bx, by, bz)) return;
  if (getBlock(bx, by, bz) !== B.AIR) return;
  if (intersectsPlayer(bx, by, bz)) return;
  if ((state.inv[type] || 0) <= 0) {
    toast('No ' + KIND[type].name.toLowerCase() + ' left — mine some first');
    placeCooldown = 0.3;
    return;
  }
  setBlock(bx, by, bz, type);
  flushDirty();
  state.inv[type] -= 1;
  if (type === B.LANTERN) addLanternGlow(bx, by, bz);
  renderHotbar();
  sfxPlace();
  placeCooldown = 0.16;
}

function inBoundsSafe(x, y, z) {
  return x >= 0 && x < SIZE.SX && y >= 1 && y < SIZE.SY - 1 && z >= 0 && z < SIZE.SZ;
}

// break particles: a few tiny additive sprites that drift and fade
const puffs = [];
function spawnPuff(x, y, z, type) {
  const k = KIND[type] || KIND[B.STONE];
  const color = k.color;
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.13, 0.13),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }),
    );
    m.position.set(x + (Math.random() - 0.5) * 0.6, y + (Math.random() - 0.5) * 0.6, z + (Math.random() - 0.5) * 0.6);
    scene.add(m);
    puffs.push({
      mesh: m, life: 0.65,
      vel: new THREE.Vector3((Math.random() - 0.5) * 2.2, Math.random() * 2.4, (Math.random() - 0.5) * 2.2),
    });
  }
}

function flipGravity() {
  if (state.mode !== 'playing') return;
  player.gravity *= -1;
  player.vel.y = player.gravity * 1.2;
  player.onGround = false;
  renderGravity();
  flipMobGravity(player.gravity);
  sfxFlip(player.gravity < 0);
  toast(player.gravity < 0 ? 'Gravity flipped — you fall up' : 'Gravity restored — you fall down');
  flash(0.22);
}

// ---------------------------------------------------------------- game flow
function resetWorld() {
  // rebuild the terrain to its generated state (undo mined/built blocks)
  for (let i = 0; i < crystals.length; i++) {
    const c = crystals[i];
    c.taken = false;
    c.group.visible = true;
  }
  clearLanternGlows();
  regenerate();
}

function spawn(dir) {
  const x = 48, z = 64;
  const top = groundTop(x, z);
  const y = dir > 0 ? top + 1.02 : 2 * MIRROR - top - HEIGHT - 0.02;
  player.pos.set(x + 0.5, y, z + 0.5);
  player.vel.set(0, 0, 0);
  player.gravity = dir;
  player.yaw = 0;
  player.pitch = dir > 0 ? -0.05 : 0.05;
  player.lastSafe.copy(player.pos);
  player.onGround = false;
}

function startGame() {
  initAudio();
  resetWorld();
  resetNPCs();
  state.mode = 'playing';
  state.hearts = 3;
  state.got = 0;
  state.selected = 0;
  state.startedAt = performance.now();
  state.inv = { ...STARTER };
  state.shards = 0;
  state.wispKills = 0;
  state.timeOfDay = 0;
  state.dayNum = 1;
  state.night = false;
  state.craftOpen = false;
  HUD.craft.classList.remove('on');
  renderHotbar();
  renderStats();
  renderHearts();
  selectSlot(0);
  spawn(1);
  renderGravity();
  HUD.crystals.textContent = '0';
  HUD.title.classList.remove('on');
  HUD.over.classList.remove('on');
  HUD.win.classList.remove('on');
  HUD.root.classList.add('on');
  HUD.loading.classList.add('gone');
  lock();
  toast('Six sky crystals. Mine, build, and press G', 3200);
}

function restart() {
  startGame();
}

function gameOver() {
  state.mode = 'over';
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  HUD.root.classList.remove('on');
  HUD.overCrystals.textContent = String(state.got);
  HUD.over.classList.add('on');
  sfxOver();
}

function win() {
  state.mode = 'win';
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  HUD.root.classList.remove('on');
  const s = Math.floor(state.elapsed);
  HUD.winTime.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  HUD.win.classList.add('on');
  sfxWin();
}

document.getElementById('startBtn').addEventListener('click', startGame);
document.getElementById('restartBtn').addEventListener('click', restart);
document.getElementById('againBtn').addEventListener('click', restart);

// ---------------------------------------------------------------- per-frame
const clock = new THREE.Clock();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const wish = new THREE.Vector3();

function updatePlayer(dt) {
  const sinY = Math.sin(player.yaw), cosY = Math.cos(player.yaw);
  forward.set(-sinY, 0, -cosY);
  right.set(cosY, 0, -sinY);

  let f = 0, r = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) r += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) r -= 1;

  wish.set(0, 0, 0).addScaledVector(forward, f).addScaledVector(right, r);
  if (wish.lengthSq() > 0) wish.normalize();

  const speed = player.onGround ? 5.6 : 5.0;
  const accel = player.onGround ? 14 : 5;
  const tx = wish.x * speed, tz = wish.z * speed;
  player.vel.x += (tx - player.vel.x) * Math.min(1, accel * dt);
  player.vel.z += (tz - player.vel.z) * Math.min(1, accel * dt);

  // gravity
  const g = player.gravity;
  player.vel.y -= g * 27 * dt;

  // jump
  if (keys.has('Space') && player.onGround) {
    player.vel.y = -g * 8.9;
    player.onGround = false;
  }

  const wasOnGround = player.onGround;
  moveAxis('x', player.vel.x * dt);
  moveAxis('z', player.vel.z * dt);
  moveAxis('y', player.vel.y * dt);

  player.onGround = grounded();
  if (player.onGround && player.vel.y * g > 0) player.vel.y = 0;

  // step-up onto one-block ledges
  if (player.onGround && (f || r)) {
    // nothing: warm feel is handled by the flat terrain
  }

  if (player.onGround && !wasOnGround) player.invuln = Math.max(player.invuln, 0.1);

  // remember a safe footing
  if (player.onGround) {
    player.lastSafe.copy(player.pos);
    player.lastSafe.y += 0.02 * -g;
  }

  if (player.invuln > 0) player.invuln -= dt;

  // void
  const inVoid = player.pos.y < 8 || player.pos.y > SIZE.SY - 4;
  if (inVoid && player.invuln <= 0) {
    hurt();
  } else if (player.pos.y < -60 || player.pos.y > 400) {
    respawn();
  }
}

function hurt() {
  state.hearts -= 1;
  player.invuln = 1.2;
  renderHearts();
  flash(0.5);
  sfxHurt();
  if (state.hearts <= 0) {
    gameOver();
  } else {
    respawn();
    toast(state.hearts + (state.hearts === 1 ? ' heart left' : ' hearts left'), 2000);
  }
}

function respawn() {
  player.pos.copy(player.lastSafe);
  player.vel.set(0, 0, 0);
  player.invuln = 1.0;
}

function updateCrystals(dt, t) {
  for (const c of crystals) {
    if (c.taken) continue;
    c.group.rotation.y += dt * 1.6;
    c.core.rotation.x += dt * 0.9;
    c.group.position.y = c.base + Math.sin(t * 1.7 + c.base) * 0.16;
    const dx = c.group.position.x - player.pos.x;
    const dy = c.group.position.y - (player.pos.y + HEIGHT * 0.5);
    const dz = c.group.position.z - player.pos.z;
    if (dx * dx + dy * dy + dz * dz < 1.7) {
      c.taken = true;
      c.group.visible = false;
      state.got += 1;
      HUD.crystals.textContent = String(state.got);
      sfxPickup(state.got);
      flash(0.18);
      toast('Sky crystal ' + state.got + '/6', 1600);
      if (state.got >= 6) win();
    }
  }
}

function updateGates(dt, t) {
  for (const g of gates) {
    g.ring.rotation.z += dt * 0.6;
    g.inner.rotation.z -= dt * 0.4;
    const s = 1 + Math.sin(t * 2.2) * 0.04;
    g.inner.scale.setScalar(s);
    if (state.mode === 'playing') {
      const dx = g.pos.x - player.pos.x;
      const dy = g.pos.y - (player.pos.y + 0.9);
      const dz = g.pos.z - player.pos.z;
      if (state.gateCool <= 0 && dx * dx + dy * dy + dz * dz < 2.6) {
        state.gateCool = 1.6;
        flipGravity();
        // push the player through so they do not flip repeatedly in place
        const dirX = Math.sign(player.pos.x - g.pos.x) || 0.4;
        const dirZ = Math.sign(player.pos.z - g.pos.z) || 0.4;
        player.vel.x += dirX * 3.2;
        player.vel.z += dirZ * 3.2;
      }
    }
  }
}

function updatePuffs(dt) {
  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i];
    p.life -= dt;
    p.vel.y -= player.gravity * 16 * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.rotation.x += dt * 5;
    p.mesh.rotation.y += dt * 4;
    p.mesh.material.opacity = Math.max(0, p.life / 0.65);
    p.mesh.scale.setScalar(0.5 + p.life);
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
      puffs.splice(i, 1);
    }
  }
}

function updateCamera(dt) {
  camera.position.set(player.pos.x, player.pos.y + EYE, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, player.roll);
}

// ---------------------------------------------------------------- day / night
function updateDayNight(dt) {
  if (state.mode === 'playing' || state.mode === 'title') {
    state.timeOfDay += dt;
    if (state.timeOfDay >= CYCLE) {
      state.timeOfDay -= CYCLE;
      state.dayNum += 1;
      renderStats();
    }
  }
  const wasNight = state.night;
  state.night = state.timeOfDay >= DAY_LEN;
  const L = lightLevel(state.timeOfDay);

  skyMat.color.copy(skyNight).lerp(skyDay, L);
  scene.fog.color.copy(fogNight).lerp(fogDay, L);
  scene.fog.density = 0.0106 - L * 0.0032;
  tintEl.style.opacity = String(((1 - L) * 0.66).toFixed(3));

  HUD.timeFill.style.width = ((state.timeOfDay / CYCLE) * 100).toFixed(2) + '%';
  HUD.timeFill.classList.toggle('night', state.night);
  HUD.skyIcon.textContent = state.night ? '☾' : '☀';
  HUD.skyIcon.style.color = state.night ? '#a9a0ff' : '#ffd76a';
  HUD.dayNum.textContent = String(state.dayNum);

  const boost = 1 + (1 - L) * 1.05;
  for (const c of crystals) {
    if (c.taken) continue;
    c.glow.scale.set(4.4 * boost, 4.4 * boost, 1);
    c.glow.material.opacity = 0.45 + (1 - L) * 0.5;
    c.halo.material.opacity = 0.22 + (1 - L) * 0.32;
  }
  for (const s of lanternList) {
    s.material.opacity = 0.5 + Math.sin(clock.elapsedTime * 3.1 + s.userData.phase) * 0.07;
  }

  if (state.night && !wasNight) {
    sfxNightSting();
    toast('Night falls — the void wisps are out', 2800);
  }
}

// Wisp contact: one heart, one second of mercy, no respawn.
function damagePlayer(amount = 1) {
  if (state.mode !== 'playing' || player.invuln > 0) return;
  state.hearts -= amount;
  player.invuln = 1.0;
  renderHearts();
  flash(0.45);
  sfxHurt();
  if (state.hearts <= 0) {
    gameOver();
  } else {
    toast(state.hearts + (state.hearts === 1 ? ' heart left' : ' hearts left'), 1600);
  }
}

let altText = 0;
function updateHUD(dt) {
  altText += dt;
  if (altText > 0.12) {
    altText = 0;
    HUD.alt.textContent = String(Math.round(player.pos.y));
  }
}

function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  updateDayNight(dt);

  if (state.mode === 'playing') {
    state.elapsed = (performance.now() - state.startedAt) / 1000;
    updatePlayer(dt);
    updateCrystals(dt, t);
    updateGates(dt, t);

    if (placeCooldown > 0) placeCooldown -= dt;
    if (state.gateCool > 0) state.gateCool -= dt;
    if (mouse.left && state.locked && !state.craftOpen) {
      breakTimer -= dt;
      if (breakTimer <= 0) breakTimer = doBreak();
    }
    // keep the block outline on the targeted face in view
    const hit = targetBlock();
    if (hit) showHighlight(hit); else hideHighlight();
  } else {
    for (const c of crystals) {
      if (!c.taken) {
        c.group.rotation.y += dt * 0.7;
        c.group.position.y = c.base + Math.sin(t * 1.2 + c.base) * 0.12;
      }
    }
    updateGates(dt, t);
    hideHighlight();
  }

  updateNPCs(dt, t, {
    night: state.night,
    playing: state.mode === 'playing',
    player,
    camera,
    t,
  });

  updatePuffs(dt);
  for (const d of debris) {
    d.rotation.y += d.userData.spin * dt;
    d.rotation.x += d.userData.spin * dt * 0.6;
  }
  updateCamera(dt);
  updateHUD(dt);
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- highlight box
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
  new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9 }),
);
highlight.visible = false;
scene.add(highlight);
function showHighlight(hit) {
  highlight.visible = true;
  highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
}
function hideHighlight() { highlight.visible = false; }

// ---------------------------------------------------------------- resize + boot
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderHearts();
renderGravity();
spawn(1);
renderHotbar();
renderStats();
initNPCs({
  scene,
  camera,
  player,
  bubbles: document.getElementById('bubbles'),
  onPlayerHit: () => damagePlayer(1),
  onShard: () => { state.shards += 1; renderStats(); },
  onWispKilled: () => { state.wispKills += 1; renderStats(); },
});
updateCamera(0);
loop();
HUD.loading.classList.add('gone');

// ---------------------------------------------------------------- screenshot poses
// ?shot=start|play|village|night|craft|flip|sky positions the game for capture tools.
function pose(name) {
  window.__demoShot = true;
  HUD.toast.style.opacity = '0';
  if (name === 'start' || !name) {
    state.mode = 'title';
    HUD.title.classList.add('on');
    HUD.root.classList.remove('on');
    HUD.over.classList.remove('on');
    HUD.win.classList.remove('on');
    player.pos.set(48.5, 95, 141);
    player.yaw = 0;
    player.pitch = 0.02;
    return;
  }
  startGame();
  window.__demoShot = true;
  if (document.exitPointerLock) document.exitPointerLock();
  HUD.root.classList.add('on');
  HUD.toast.style.opacity = '0';
  if (name === 'play') {
    const x = 41, z = 61;
    const top = groundTop(x, z);
    player.pos.set(x + 0.5, top + 1.02, z + 0.5);
    player.yaw = -0.12;
    player.pitch = -0.17;
    player.gravity = 1;
    // a hole already mined and a short tower already built, in front of the camera
    for (let i = 0; i < 3; i++) {
      setBlock(x - 1 + i, top, 58, B.AIR);
      setBlock(x - 1 + i, top - 1, 58, B.AIR);
      setBlock(x - 1 + i, top - 2, 58, B.AIR);
    }
    setBlock(x - 2, top + 1, 57, B.WOOD);
    setBlock(x - 2, top + 2, 57, B.WOOD);
    setBlock(x - 2, top + 3, 57, B.LEAVES);
    setBlock(x - 3, top + 1, 58, B.STONE);
    setBlock(x - 3, top + 2, 58, B.STONE);
    setBlock(x + 2, top + 1, 59, B.DIRT);
    flushDirty();
    setBlock(x + 3, top + 1, 57, B.ORE);
    flushDirty();
    state.got = 2;
    HUD.crystals.textContent = '2';
    state.hearts = 2;
    renderHearts();
    renderGravity();
  } else if (name === 'village') {
    state.timeOfDay = 34;
    state.night = false;
    const x = 48, z = 63;
    const top = groundTop(x, z);
    player.gravity = 1;
    player.pos.set(x + 0.5, top + 1.02, z + 0.5);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    player.pitch = 0.05;
    player.onGround = true;
    poseVillage();
    state.got = 1;
    state.hearts = 3;
    state.shards = 2;
    state.wispKills = 1;
    state.inv[B.ORE] = 5;
    state.inv[B.STONE] = 9;
    renderStats();
    renderHotbar();
    renderHearts();
    renderGravity();
  } else if (name === 'night') {
    state.timeOfDay = 178;
    state.night = true;
    const x = 33, z = 67;
    const top = groundTop(x, z);
    player.gravity = 1;
    player.pos.set(x + 0.5, top + 1.02, z + 0.5);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    player.pitch = -0.03;
    player.onGround = true;
    state.got = 1;
    state.hearts = 2;
    state.shards = 2;
    state.wispKills = 2;
    renderStats();
    renderHearts();
    renderGravity();
    poseNight();
  } else if (name === 'craft') {
    state.timeOfDay = 58;
    state.night = false;
    const x = 48, z = 64;
    const top = groundTop(x, z);
    player.gravity = 1;
    player.pos.set(x + 0.5, top + 1.02, z + 0.5);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    player.pitch = -0.16;
    player.onGround = true;
    state.got = 2;
    state.hearts = 3;
    state.shards = 3;
    state.wispKills = 3;
    state.inv[B.STONE] = 6;
    state.inv[B.LANTERN] = 1;
    // a lantern already placed and glowing to the right of the crafting panel
    const lx = 51, lz = 61;
    setBlock(lx, groundTop(lx, lz) + 1, lz, B.LANTERN);
    flushDirty();
    addLanternGlow(lx, groundTop(lx, lz) + 1, lz);
    renderStats();
    renderHotbar();
    renderHearts();
    renderGravity();
    toggleCraft(true);
  } else if (name === 'flip') {
    state.timeOfDay = 196;
    state.night = true;
    player.gravity = -1;
    player.pos.set(48.5, 116, 57.5);
    player.vel.set(0, 8.5, 0);
    player.yaw = -0.22;
    player.pitch = 0.52;
    player.onGround = false;
    renderGravity();
    flipMobGravity(-1);
    poseFlip();
    state.got = 3;
    HUD.crystals.textContent = '3';
    state.hearts = 3;
    state.shards = 1;
    state.wispKills = 1;
    renderStats();
    renderHearts();
  } else if (name === 'sky') {
    const x = 42, z = 56;
    const top = groundTop(x, z);
    player.gravity = -1;
    const ceiling = floorAt(x + 0.5, z + 0.5, -1);
    const feet = ceiling === null ? 2 * MIRROR - top - HEIGHT : ceiling - HEIGHT;
    player.pos.set(x + 0.5, feet, z + 0.5);
    player.vel.set(0, 0, 0);
    player.yaw = 2.17;
    player.pitch = -0.55;
    player.onGround = true;
    renderGravity();
    flipMobGravity(-1);
    state.got = 5;
    HUD.crystals.textContent = '5';
    state.hearts = 1;
    renderHearts();
  }
}

const params = new URLSearchParams(location.search);
if (params.has('shot')) {
  const shot = params.get('shot');
  setTimeout(() => pose(shot), 120);
}
window.__upfall = {
  player, state, pose, startGame, aliveWispCount, debugState,
  craft: craftLantern, addLanternGlow, tryHitWisp, flipGravity,
  doBreak, tryPlace, toggleCraft, damagePlayer,
  crystalList: () => crystals.map((c) => ({
    x: c.group.position.x, y: c.group.position.y, z: c.group.position.z, taken: c.taken,
  })),
  lanternCount: () => lanternList.length,
};
