// UPFALL: a two-sided voxel sandbox. Three.js scene, first-person block building,
// and one twist: gravity can be turned over so the void becomes a floor.
import {
  B, KIND, MIRROR, SIZE, generate, buildAll, regenerate, flushDirty, getBlock, setBlock, isSolid,
  raycast, surfaceY, groundTop, isPadBlock,
} from './world.js';
import {
  initAudio, sfxBreak, sfxPlace, sfxPickup, sfxFlip, sfxHurt, sfxOver, sfxWin,
  sfxNightSting, sfxMobHit, sfxPickTier, sfxDeny, sfxTrade, sfxQuest, sfxPortalOpen,
  sfxCaveShimmer, sfxVolcanicRumble, sfxPortalChime,
  startAmbient, toggleAmbient, ambientEnabled,
} from './audio.js';
import {
  initNPCs, updateNPCs, tryHitWisp, flipGravity as flipMobGravity,
  resetNPCs, poseVillage, poseNight, poseFlip, poseTrade, aliveWispCount, debugState, floorAt,
  villagerNear, allVillagers, summonWispsAt,
} from './npcs.js';
import {
  initMobs, updateMobs, resetMobs, tryHitMob, mobKills, mobCount, posedGolem,
  dropsList, spawnTestMob, listMobs, killMob, mobDebugList,
} from './mobs.js';
import {
  initBoss, updateBoss, resetBoss, wakeBoss, tryHitBoss, bossAlive, bossHp, bossPhase,
  poseBoss, bossPos, spawnOrbAt, bossDebug, telegraphActive, orbCount, forceBossAttack,
} from './boss.js';
import {
  EMBER, EMBER_CRYSTAL, PAD, PAD_TARGET, ALTAR, ARENA, CAVE, ZONES,
  BIOME_SPOTS, biomeAt, buildProps,
} from './biomes.js';
import { initSky } from './sky.js';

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
const cosmicSky = initSky(scene);
const props = buildProps(scene, groundTop);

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

// Four float over the two mirrored islands, one is sealed inside the Ember Highlands, and
// the sixth falls out of the Void Lord. Six in all.
const crystalSpots = [
  // [x, z, onSky]
  [33, 63, false], [62, 60, false],
  [33, 63, true], [62, 60, true],
];

const crystals = [];
function addCrystal(cx, cy, cz) {
  const y = cy;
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
  const c = { group: g, core, halo, glow, taken: false, base: y };
  crystals.push(c);
  return c;
}

for (const [cx, cz, sky] of crystalSpots) {
  const top = groundTop(cx, cz);
  if (top < 0) continue;
  addCrystal(cx, sky ? 2 * MIRROR - top + 0.5 : top + 1.5, cz);
}
// the hidden one, inside the Ember Highlands pocket
addCrystal(EMBER_CRYSTAL.x, EMBER_CRYSTAL.y, EMBER_CRYSTAL.z);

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

// ---------------------------------------------------------------- the altar portal
// A gate on the Ember Highlands that only answers once the sixth crystal is home.
const portal = { group: new THREE.Group(), active: false, pos: new THREE.Vector3() };
{
  const py = ALTAR.y - 1.6;
  portal.pos.set(ALTAR.x + 0.5, py, ALTAR.z + 0.5);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.35, 0.16, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0x3b3352, transparent: true, opacity: 0.9 }),
  );
  const inner = new THREE.Mesh(
    new THREE.CircleGeometry(1.3, 28),
    new THREE.MeshBasicMaterial({ color: 0x1a1630, transparent: true, opacity: 0.35,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  const halo = glowSprite(0xa07bff);
  halo.scale.set(6, 6, 1);
  halo.material.opacity = 0.1;
  portal.group.add(ring, inner, halo);
  portal.ring = ring; portal.inner = inner; portal.halo = halo;
  portal.group.position.copy(portal.pos);
  portal.group.lookAt(ALTAR.x + 0.5, py, ALTAR.z - 4);
  scene.add(portal.group);
}

function setPortalActive(on) {
  portal.active = on;
  portal.ring.material.color.setHex(on ? 0xc6a6ff : 0x3b3352);
  portal.inner.material.color.setHex(on ? 0x8a5cff : 0x1a1630);
  portal.inner.material.opacity = on ? 0.5 : 0.35;
  portal.halo.material.opacity = on ? 0.55 : 0.1;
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
  [B.EMBER]: 0, [B.COAL]: 0, [B.CRYSTAL_ORE]: 0, [B.CLOUD]: 0, [B.PAD]: 0,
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
  pickTier: 0,        // 0 wood, 1 stone, 2 crystal
  mobKills: 0,
  mined: {},          // block type -> mined this run, for villager quests
  paused: false,
  bossAwake: false,
  questVillager: null,
  talkOpen: false,
  musicOn: true,
};

const TIER_NAME = ['Wood', 'Stone', 'Crystal'];
const PICK_NEEDS = { [B.EMBER]: 1, [B.CRYSTAL_ORE]: 2 };
const HARDNESS = {
  [B.GRASS]: 0.22, [B.DIRT]: 0.22, [B.LEAVES]: 0.2, [B.STONE]: 0.3, [B.ORE]: 0.34,
  [B.EMBER]: 0.5, [B.COAL]: 0.38, [B.CRYSTAL_ORE]: 0.55, [B.CLOUD]: 0.18, [B.PAD]: 0.2,
  [B.LANTERN]: 0.25, [B.WOOD]: 0.26,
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
  pickTier: document.getElementById('pickTier'),
  pick1Cost: document.getElementById('pick1Cost'),
  pick2Cost: document.getElementById('pick2Cost'),
  bossBar: document.getElementById('bossBar'),
  bossFill: document.getElementById('bossFill'),
  bossPhase: document.getElementById('bossPhase'),
  telegraph: document.getElementById('telegraph'),
  burstHint: document.getElementById('burstHint'),
  questTag: document.getElementById('questTag'),
  questText: document.getElementById('questText'),
  questProg: document.getElementById('questProg'),
  minimap: document.getElementById('minimap'),
  pause: document.getElementById('pauseScreen'),
  pauseMusic: document.getElementById('pauseMusic'),
  pausePick: document.getElementById('pausePick'),
  pauseCrystals: document.getElementById('pauseCrystals'),
  talk: document.getElementById('talkPanel'),
  talkName: document.getElementById('talkName'),
  talkBody: document.getElementById('talkBody'),
  tradeBtn: document.getElementById('tradeBtn'),
  questBtn: document.getElementById('questBtn'),
  winCrystals: document.getElementById('winCrystals'),
  winMobs: document.getElementById('winMobs'),
  winHearts: document.getElementById('winHearts'),
  winScore: document.getElementById('winScore'),
  overMobs: document.getElementById('overMobs'),
  biomeTag: document.getElementById('biomeTag'),
  biomeName: document.getElementById('biomeName'),
};

// r4 s2: a small zone label under the gravity tag. The one island is split into four
// surface zones, plus the mine cutaway, the floating isles, the mirrored crown and the
// Ember Highlands; the name changes when the player crosses a border, not every frame.
const BIOME_LABEL = {
  volcanic: 'Ember Reach',
  ice: 'Glacier Crown',
  mesa: 'Red Mesa',
  village: 'Hearth Village',
  cave: 'Neon Mineworks',
  floating: 'Sky Isles',
  sky: 'Mirror Crown',
  ember: 'Ember Highlands',
};
let biomeNow = 'village';

function biomeUnderPlayer() {
  const p = player.pos;
  // the Ember Highlands hangs at y~140 inside the mirror crown's band, so its own
  // horizontal disc has to be tested before any height-only guess.
  if (p.y > 125 && Math.hypot(p.x - EMBER.cx, p.z - EMBER.cz) < EMBER.r + 1.5) return 'ember';
  if (p.x > CAVE.x0 - 1 && p.x < CAVE.x1 + 2 && p.z > CAVE.z0 && p.z < CAVE.z1 + 2
    && p.y < 49) return 'cave';
  if (p.y > 125) return 'sky';
  if (p.y > 80) return 'floating';
  return biomeAt(Math.floor(p.x), Math.floor(p.z));
}

// Screenshot cameras sit out in the void, so the live zone test would read the wrong name
// (or the nearest island). Each staged preset names its own zone.
function forceBiomeLabel(key) {
  if (!HUD.biomeTag) return;
  biomeNow = key;
  HUD.biomeName.textContent = BIOME_LABEL[key] || 'The Void';
  HUD.biomeTag.classList.add('on');
  HUD.biomeTag.style.borderColor = key === 'cave' ? 'rgba(255,90,190,.4)'
    : key === 'ember' ? 'rgba(255,140,70,.4)' : 'var(--edge)';
}

function updateBiomeTag() {
  if (!HUD.biomeTag || window.__demoShot) return;
  const next = biomeUnderPlayer();
  if (next === biomeNow) return;
  biomeNow = next;
  HUD.biomeName.textContent = BIOME_LABEL[next] || ZONES[next]?.name || 'The Void';
  HUD.biomeTag.classList.add('on');
  HUD.biomeTag.style.borderColor = next === 'cave' ? 'rgba(255,90,190,.4)'
    : next === 'ember' ? 'rgba(255,140,70,.4)' : 'var(--edge)';
  // each zone gets its own short voice on arrival, so moving between biomes is audible
  if (state.mode !== 'playing') return;
  if (next === 'volcanic') sfxVolcanicRumble();
  else if (next === 'cave') sfxCaveShimmer();
}

// hotbar: the blocks this round is played with, nine slots on keys 1-9
const order = [
  B.GRASS, B.STONE, B.WOOD, B.EMBER, B.COAL, B.CRYSTAL_ORE, B.CLOUD, B.LANTERN, B.PAD,
];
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
  HUD.wisps.textContent = String(state.wispKills + state.mobKills);
  HUD.dayNum.textContent = String(state.dayNum);
  if (HUD.pickTier) HUD.pickTier.textContent = TIER_NAME[state.pickTier];
}

function renderPick() {
  if (HUD.pickTier) HUD.pickTier.textContent = TIER_NAME[state.pickTier];
  if (HUD.pausePick) HUD.pausePick.textContent = TIER_NAME[state.pickTier];
}

function renderQuest() {
  const v = state.questVillager;
  if (!v || v.questState === 'done') {
    HUD.questTag.classList.remove('on');
    return;
  }
  HUD.questTag.classList.add('on');
  HUD.questText.textContent = v.quest.title;
  const q = v.quest;
  const have = questProgress(v);
  HUD.questProg.textContent = have >= q.n ? 'Ready to claim — talk to ' + v.name : have + ' / ' + q.n;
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
  const wood = state.inv[B.WOOD] || 0;
  const ember = state.inv[B.EMBER] || 0;
  const core = state.inv[B.CRYSTAL_ORE] || 0;

  const lanternOk = stone >= 3 && state.shards >= 1;
  HUD.recipeCost.textContent = `3 stone + 1 shard  (have ${stone} stone, ${state.shards} shards)`;
  HUD.craftBtn.disabled = !lanternOk;

  const p1 = HUD.pick1Cost, b1 = document.getElementById('pick1Btn');
  const p1Ok = state.pickTier < 1 && stone >= 3 && wood >= 2;
  if (p1) p1.textContent = state.pickTier >= 1
    ? 'crafted'
    : `3 stone + 2 wood  (have ${stone} stone, ${wood} wood)`;
  if (b1) b1.disabled = !p1Ok;

  const p2 = HUD.pick2Cost, b2 = document.getElementById('pick2Btn');
  const p2Ok = state.pickTier < 2 && core >= 3 && ember >= 3;
  if (p2) p2.textContent = state.pickTier >= 2
    ? 'crafted'
    : `3 crystal ore + 3 emberstone  (have ${core} ore, ${ember} ember)`;
  if (b2) b2.disabled = !p2Ok;
}

function craftPick(tier) {
  if (tier === 1) {
    if (state.pickTier >= 1) return;
    if ((state.inv[B.STONE] || 0) < 3 || (state.inv[B.WOOD] || 0) < 2) {
      toast('Need 3 stone and 2 wood'); sfxDeny(); return;
    }
    state.inv[B.STONE] -= 3;
    state.inv[B.WOOD] -= 2;
  } else {
    if (state.pickTier >= 2) return;
    if ((state.inv[B.CRYSTAL_ORE] || 0) < 3 || (state.inv[B.EMBER] || 0) < 3) {
      toast('Need 3 crystal ore and 3 emberstone'); sfxDeny(); return;
    }
    state.inv[B.CRYSTAL_ORE] -= 3;
    state.inv[B.EMBER] -= 3;
  }
  state.pickTier = tier;
  renderHotbar();
  renderPick();
  sfxPickTier();
  toast(tier === 1 ? 'Stone pickaxe — emberstone is mineable now' : 'Crystal pickaxe — crystal ore is mineable now', 2800);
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
document.getElementById('pick1Btn').addEventListener('click', () => craftPick(1));
document.getElementById('pick2Btn').addEventListener('click', () => craftPick(2));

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

let lastFlash = 0;
function flash(a = 0.35) {
  lastFlash = performance.now();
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

// Walking into a one-block ledge should carry the player up it instead of stopping
// dead: this is the whole difference between a walkable island and a stutter.
function tryStepUp(dx, dz) {
  if (!player.onGround) return false;
  const p = player.pos;
  const lift = 1.02 * player.gravity;
  if (collides(p.x, p.y + lift, p.z)) return false;
  if (collides(p.x + dx, p.y + lift, p.z + dz)) return false;
  p.y += lift;
  p.x += dx;
  p.z += dz;
  return true;
}

function moveAxis(axis, amount) {
  if (!amount) return;
  const steps = Math.max(1, Math.ceil(Math.abs(amount) / 0.06));
  const step = amount / steps;
  const p = player.pos;
  for (let i = 0; i < steps; i++) {
    if (axis === 'x') {
      if (collides(p.x + step, p.y, p.z)) {
        if (tryStepUp(step, 0)) continue;
        player.vel.x = 0; return;
      }
      p.x += step;
    } else if (axis === 'y') {
      if (collides(p.x, p.y + step, p.z)) {
        if (player.vel.y * Math.sign(step) > 0) player.vel.y = 0;
        return;
      }
      p.y += step;
    } else {
      if (collides(p.x, p.y, p.z + step)) {
        if (tryStepUp(0, step)) continue;
        player.vel.z = 0; return;
      }
      p.z += step;
    }
  }
}

// ---------------------------------------------------------------- input
const keys = new Set();
const mouse = { left: false, right: false };
let breakTimer = 0;
let placeCooldown = 0;
// a tap shorter than one frame would be lost by the polled key/mouse state, so the
// input events also leave a short-lived request for the next frame to consume
let jumpBuffer = 0;
let swingRequested = false;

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
  if (e.button === 0) { mouse.left = true; breakTimer = 0; swingRequested = true; }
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
  if (k === 'KeyG') { if (!state.talkOpen && !state.paused) flipGravity(); return; }
  if (k === 'KeyC') { toggleCraft(); return; }
  if (k === 'KeyP' || k === 'Escape') {
    if (state.talkOpen) { closeTalk(); return; }
    setPaused(!state.paused);
    return;
  }
  if (k === 'KeyM') {
    const on = toggleAmbient();
    state.musicOn = on;
    toast('Ambient music ' + (on ? 'on' : 'off'), 1400);
    return;
  }
  if (k === 'KeyQ') {
    const v = state.questVillager;
    if (v) toast(v.quest.title + ' — ' + Math.min(questProgress(v), v.quest.n) + '/' + v.quest.n, 2400);
    else toast('No active quest — press E near a villager', 2000);
    return;
  }
  if (k === 'KeyE') {
    if (state.talkOpen) { closeTalk(); return; }
    const v = villagerNear(player.pos.x, player.pos.y + 1, player.pos.z, 3.8);
    if (v) openTalk(v);
    else toast('No one close enough to talk to', 1500);
    return;
  }
  if (k.startsWith('Digit')) {
    const n = Number(k.slice(5));
    if (n >= 1 && n <= order.length) selectSlot(n - 1);
    return;
  }
  if (k === 'Space') { e.preventDefault(); jumpBuffer = 0.14; }
  keys.add(k);
});

window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => {
  keys.clear(); mouse.left = mouse.right = false; swingRequested = false; jumpBuffer = 0;
});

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
  // creatures first: the boss, then the round-three mobs, then the wisps
  if (tryHitBoss(origin, dir, 22, state.pickTier >= 2 ? 2 : 1)) return 0.3;
  if (tryHitMob(origin, dir, blockDist === Infinity ? 22 : blockDist + 0.4)) return 0.3;
  if (tryHitWisp(origin, dir, blockDist)) return 0.34;
  if (!hit) return swingDelay(null);
  if (hit.y <= 1 || hit.y >= SIZE.SY - 2) return swingDelay(null);

  const need = PICK_NEEDS[hit.type] || 0;
  if (state.pickTier < need) {
    sfxDeny();
    toast(`A ${TIER_NAME[need]} pickaxe is needed for ${KIND[hit.type].name.toLowerCase()}`, 2200);
    return 0.5;
  }

  setBlock(hit.x, hit.y, hit.z, B.AIR);
  flushDirty();
  sfxBreak();
  if (hit.type === B.LANTERN) removeLanternGlow(hit.x, hit.y, hit.z);
  state.inv[hit.type] = (state.inv[hit.type] || 0) + 1;
  state.mined[hit.type] = (state.mined[hit.type] || 0) + 1;
  renderHotbar();
  spawnPuff(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, hit.type);
  renderQuest();
  return swingDelay(hit.type);
}

// Higher tiers mine faster; cloud and dirt stay quick whatever you hold.
function swingDelay(type) {
  const base = type === null ? 0.19 : (HARDNESS[type] ?? 0.3);
  return base / (1 + state.pickTier * 0.8);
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

// A generic colour burst: mob deaths, boss hits, quest rewards.
function spawnBurst(x, y, z, color = 0xffffff, n = 10) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 0.1),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }),
    );
    m.position.set(x + (Math.random() - 0.5) * 0.7, y + (Math.random() - 0.5) * 0.7, z + (Math.random() - 0.5) * 0.7);
    scene.add(m);
    puffs.push({
      mesh: m, life: 0.8,
      vel: new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3.4, (Math.random() - 0.5) * 4),
    });
  }
}

// ---------------------------------------------------------------- villagers: trade / quest
function questProgress(v) {
  const q = v.quest;
  const now = q.kind === 'kill' ? state.mobKills + state.wispKills : (state.mined[q.type] || 0);
  return Math.max(0, now - (q.baseline || 0));
}

function haveGive(give) {
  if (give.shards) return state.shards >= give.shards;
  return (state.inv[give.type] || 0) >= give.n;
}

function takeGive(give) {
  if (give.shards) state.shards -= give.shards;
  else state.inv[give.type] -= give.n;
}

function giveGet(get) {
  if (get.shards) state.shards += get.shards;
  else state.inv[get.type] = (state.inv[get.type] || 0) + get.n;
}

function tradeLabel(give, get) {
  const a = give.shards ? give.shards + ' shards' : give.n + ' ' + KIND[give.type].name.toLowerCase();
  const b = get.shards ? get.shards + ' shards' : get.n + ' ' + KIND[get.type].name.toLowerCase();
  return a + ' → ' + b;
}

function openTalk(v) {
  state.talkVillager = v;
  state.talkOpen = true;
  HUD.talk.classList.add('on');
  state.craftOpen = false;
  HUD.craft.classList.remove('on');
  mouse.left = mouse.right = false;
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  HUD.talkName.textContent = v.name;
  renderTalk();
}

function renderTalk() {
  const v = state.talkVillager;
  if (!v) return;
  const q = v.quest;
  const prog = questProgress(v);
  let body = `“${v.lines[0]}”<br><br><b>Trade:</b> ${tradeLabel(v.trade.give, v.trade.get)}`;
  if (v.questState === 'idle') body += `<br><b>Quest:</b> ${q.text}`;
  else if (v.questState === 'active') body += `<br><b>Quest:</b> ${q.title} — ${Math.min(prog, q.n)} / ${q.n}`;
  else body += `<br><b>Quest:</b> ${q.title} — complete.`;
  HUD.talkBody.innerHTML = body;

  HUD.tradeBtn.disabled = !haveGive(v.trade.give);
  HUD.tradeBtn.textContent = 'Trade: ' + tradeLabel(v.trade.give, v.trade.get);
  if (v.questState === 'idle') { HUD.questBtn.textContent = 'Take quest'; HUD.questBtn.disabled = false; }
  else if (v.questState === 'active') {
    HUD.questBtn.textContent = prog >= q.n ? 'Claim reward' : 'Not ready';
    HUD.questBtn.disabled = prog < q.n;
  } else { HUD.questBtn.textContent = 'Quest done'; HUD.questBtn.disabled = true; }
}

function doTrade() {
  const v = state.talkVillager;
  if (!v || !haveGive(v.trade.give)) { sfxDeny(); return; }
  takeGive(v.trade.give);
  giveGet(v.trade.get);
  sfxTrade();
  renderHotbar(); renderStats(); renderTalk();
  toast('Traded with ' + v.name, 1600);
}

function doQuest() {
  const v = state.talkVillager;
  if (!v) return;
  const q = v.quest;
  if (v.questState === 'idle') {
    v.questState = 'active';
    q.baseline = q.kind === 'kill' ? state.mobKills + state.wispKills : (state.mined[q.type] || 0);
    state.questVillager = v;
    sfxQuest();
    renderQuest();
    toast('Quest taken: ' + q.title, 2400);
  } else if (v.questState === 'active' && questProgress(v) >= q.n) {
    v.questState = 'done';
    giveGet(q.reward);
    sfxQuest();
    spawnBurst(player.pos.x, player.pos.y + 1.2, player.pos.z, 0xffe08a, 18);
    if (state.questVillager === v) state.questVillager = null;
    renderHotbar(); renderStats(); renderQuest();
    toast('Quest complete: ' + q.title, 2600);
  } else {
    sfxDeny();
  }
  renderTalk();
}

function closeTalk() {
  state.talkOpen = false;
  HUD.talk.classList.remove('on');
  state.talkVillager = null;
}

HUD.tradeBtn.addEventListener('click', doTrade);
HUD.questBtn.addEventListener('click', doQuest);
HUD.closeTalkBtn = document.getElementById('closeTalk');
HUD.closeTalkBtn.addEventListener('click', closeTalk);

// ---------------------------------------------------------------- pause
function setPaused(on) {
  if (state.mode !== 'playing') return;
  state.paused = on;
  HUD.pause.classList.toggle('on', on);
  if (on) {
    mouse.left = mouse.right = false;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    HUD.pauseMusic.textContent = ambientEnabled() ? 'on' : 'off';
    HUD.pausePick.textContent = TIER_NAME[state.pickTier];
    HUD.pauseCrystals.textContent = String(state.got);
  } else {
    lock();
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
const BASE_CRYSTALS = crystals.length;

function resetWorld() {
  // rebuild the terrain to its generated state (undo mined/built blocks)
  for (let i = 0; i < crystals.length; i++) {
    const c = crystals[i];
    c.taken = false;
    c.group.visible = true;
  }
  // the sixth crystal is spawned at run time, so a restart drops it again
  for (let i = crystals.length - 1; i >= BASE_CRYSTALS; i--) {
    crystalGroup.remove(crystals[i].group);
    crystals.splice(i, 1);
  }
  clearLanternGlows();
  regenerate();
}

function spawn(dir) {
  const x = 47, z = 54;
  // round four put the mirrored crown island directly overhead, so an unbounded top-down
  // scan would land the player on the sky island at y~156. Bound the scan to the ground
  // island's half of the world and fall back to the village square's own column.
  const surf = surfaceY(x, z, dir, 1, dir > 0 ? MIRROR - 1 : SIZE.SY - 1);
  const top = groundTop(x, z);
  const y = surf > 0
    ? (dir > 0 ? surf + 0.02 : surf - HEIGHT - 0.02)
    : (dir > 0 ? top + 1.02 : 2 * MIRROR - top - HEIGHT - 0.02);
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
  state.pickTier = 0;
  state.mobKills = 0;
  state.mined = {};
  state.paused = false;
  state.bossAwake = false;
  state.questVillager = null;
  state.talkOpen = false;
  state.musicOn = true;
  setPortalActive(false);
  resetBoss();
  resetMobs();
  closeTalk();
  HUD.pause.classList.remove('on');
  HUD.craft.classList.remove('on');
  renderPick();
  renderQuest();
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
  startAmbient();
  toast('Six crystals. Craft a pick, and press E to talk', 3400);
}

function restart() {
  startGame();
}

function gameOver() {
  state.mode = 'over';
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  HUD.root.classList.remove('on');
  HUD.overCrystals.textContent = String(state.got);
  if (HUD.overMobs) HUD.overMobs.textContent = String(state.mobKills + state.wispKills);
  HUD.over.classList.add('on');
  sfxOver();
}

function win() {
  if (state.mode !== 'playing') return;
  state.mode = 'win';
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  HUD.root.classList.remove('on');
  const s = Math.floor(state.elapsed);
  HUD.winTime.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const kills = state.mobKills + state.wispKills;
  HUD.winCrystals.textContent = state.got + '/6';
  HUD.winMobs.textContent = String(kills);
  HUD.winHearts.textContent = String(state.hearts);
  const score = state.got * 100 + kills * 25 + state.hearts * 75
    + Math.max(0, 900 - Math.floor(state.elapsed) * 2);
  HUD.winScore.textContent = String(score);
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
  // a gust-pad ride drives the player itself: skip walking, gravity and collisions
  if (padFlight) return;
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

  // jump: opposite gravity (+g pushes away from the floor on either side), with a
  // short buffer so a quick tap still fires on the next frame the player is grounded
  if (jumpBuffer > 0) jumpBuffer -= dt;
  if ((keys.has('Space') || jumpBuffer > 0) && player.onGround) {
    player.vel.y = g * 8.9;
    player.onGround = false;
    jumpBuffer = 0;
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

// ---------------------------------------------------------------- portal / pad / boss hud
function activatePortal() {
  setPortalActive(true);
  sfxPortalOpen();
  sfxPortalChime();
  toast('The altar is awake — step through the portal', 3600);
}

function updatePortal(dt, t) {
  portal.ring.rotation.z += dt * 0.5;
  portal.inner.rotation.z -= dt * 0.8;
  const pulse = 1 + Math.sin(t * 2.4) * 0.05;
  portal.inner.scale.setScalar(pulse);
  portal.halo.material.opacity = (portal.active ? 0.45 : 0.1) + Math.sin(t * 3) * 0.06;
  if (portal.active) {
    const dx = portal.pos.x - player.pos.x;
    const dy = portal.pos.y - (player.pos.y + 0.9);
    const dz = portal.pos.z - player.pos.z;
    if (dx * dx + dy * dy + dz * dz < 2.6) win();
  }
}

// Gust pad: step on it and it carries you to the Ember Highlands. The ride is a short
// scripted arc rather than a raw impulse: the pad sits under the cloud shelf, where the
// player's feet (138.2) are more than the old 2.2 radius below the pad's centre (140.5),
// so detection uses the head as well, and the arc lands on the third island whatever the
// gravity is when it fires.
let padCool = 0;
let padFlight = null;
function padLanding() {
  const dir = player.gravity;
  const surface = surfaceY(PAD_TARGET.x, PAD_TARGET.z, dir);
  const y = surface < 0
    ? PAD_TARGET.y
    : (dir > 0 ? surface + 0.02 : surface - HEIGHT - 0.02);
  return new THREE.Vector3(PAD_TARGET.x + 0.5, y, PAD_TARGET.z + 0.5);
}
function updatePad(dt = 0.016) {
  if (padFlight) {
    padFlight.t += dt;
    const k = Math.min(1, padFlight.t / padFlight.dur);
    const ease = k * k * (3 - 2 * k);
    player.pos.lerpVectors(padFlight.from, padFlight.to, ease);
    // a visible upward gust arc over the straight line
    player.pos.y += Math.sin(k * Math.PI) * padFlight.arc;
    player.vel.set(0, 0, 0);
    if (k >= 1) {
      player.pos.copy(padFlight.to);
      player.onGround = true;
      player.invuln = Math.max(player.invuln, 0.4);
      padFlight = null;
      toast('Ember Highlands — the gust sets you down', 2000);
    }
    return;
  }
  if (padCool > 0) { padCool -= dt; return; }
  const bx = Math.floor(PAD.x), by = Math.floor(PAD.y), bz = Math.floor(PAD.z);
  if (!isPadBlock(bx, by, bz) && !isPadBlock(bx, by - 1, bz)) return;
  // feet, eye and head all count: standing under the pad hangs the player below it
  const feet = player.pos.y, head = player.pos.y + HEIGHT;
  const dy = by + 0.5 < feet ? feet - (by + 0.5) : head > by + 0.5 ? head - (by + 0.5) : 0;
  const d = Math.hypot(player.pos.x - (bx + 0.5), player.pos.z - (bz + 0.5), dy);
  if (d > 2.2) return;
  padCool = 2.4;
  padFlight = {
    t: 0, dur: 0.8, arc: player.gravity > 0 ? 4.2 : 1.2,
    from: player.pos.clone(), to: padLanding(),
  };
  sfxFlip(true);
  flash(0.16);
  toast('Gust pad — hold on', 1600);
}

function updateBossHud() {
  const s = bossHp();
  const show = !!s && s.alive;
  HUD.bossBar.classList.toggle('on', show);
  if (HUD.telegraph) HUD.telegraph.classList.toggle('on', show && telegraphActive());
  if (!show) return;
  HUD.bossFill.style.width = ((s.hp / s.maxHp) * 100).toFixed(1) + '%';
  const phaseName = ['I', 'II', 'III'][s.phase - 1];
  HUD.bossPhase.textContent = s.phase === 3
    ? 'Phase III · radial surge'
    : 'Phase ' + phaseName;
  if (HUD.burstHint) HUD.burstHint.classList.toggle('on', s.phase === 3);
}

function maybeWakeBoss() {
  if (state.bossAwake) return;
  const nearAltar = Math.hypot(player.pos.x - ALTAR.x, player.pos.z - ALTAR.z) < 9
    && player.pos.y > MIRROR;
  if (state.got >= 5 || (nearAltar && state.got >= 1)) {
    state.bossAwake = true;
    wakeBoss();
  }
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
      if (state.got >= 6) activatePortal();
      else if (state.got >= 5) maybeWakeBoss();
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

// ---------------------------------------------------------------- minimap
// One small canvas: the ground island's surface, the Ember Highlands laid over it, and
// live dots for the player, crystals, villagers, mobs and the boss.
const mini = { base: null, acc: 0, ctx: null };
const MINI_N = 132;
function buildMiniBase() {
  const c = document.createElement('canvas');
  c.width = c.height = MINI_N;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(6,9,16,0.9)';
  g.fillRect(0, 0, MINI_N, MINI_N);
  const cell = 3;
  for (let px = 0; px < MINI_N; px += cell) {
    for (let pz = 0; pz < MINI_N; pz += cell) {
      const wx = Math.floor((px / MINI_N) * SIZE.SX);
      const wz = Math.floor((pz / MINI_N) * SIZE.SZ);
      let type = B.AIR;
      for (let y = MIRROR - 1; y > 1; y--) {
        const b = getBlock(wx, y, wz);
        if (b !== B.AIR) { type = b; break; }
      }
      if (type === B.AIR) {
        for (let y = SIZE.SY - 2; y > MIRROR; y--) {
          const b = getBlock(wx, y, wz);
          if (b !== B.AIR) { type = b; break; }
        }
      }
      if (type === B.AIR) continue;
      const k = KIND[type];
      const hex = '#' + (((k.top !== undefined ? k.top : k.color)) >>> 0).toString(16).padStart(6, '0');
      g.fillStyle = hex;
      g.globalAlpha = 0.55;
      g.fillRect(px, pz, cell, cell);
      g.globalAlpha = 1;
    }
  }
  mini.base = c;
}

function miniXY(x, z) {
  return [(x / SIZE.SX) * MINI_N, (z / SIZE.SZ) * MINI_N];
}

function updateMinimap() {
  if (!HUD.minimap) return;
  if (!mini.ctx) mini.ctx = HUD.minimap.getContext('2d');
  if (!mini.base) buildMiniBase();
  const g = mini.ctx;
  g.clearRect(0, 0, MINI_N, MINI_N);
  g.drawImage(mini.base, 0, 0);

  for (const c of crystals) {
    if (c.taken) continue;
    const [px, pz] = miniXY(c.group.position.x, c.group.position.z);
    g.fillStyle = '#8ff4ff';
    g.beginPath(); g.arc(px, pz, 2.2, 0, 7); g.fill();
  }
  for (const v of allVillagers()) {
    const [px, pz] = miniXY(v.x, v.z);
    g.fillStyle = '#7dffd1';
    g.fillRect(px - 1.5, pz - 1.5, 3, 3);
  }
  const bp = bossPos();
  if (bossAlive() && bp) {
    const [px, pz] = miniXY(bp.x, bp.z);
    g.fillStyle = '#ff5e7a';
    g.beginPath(); g.arc(px, pz, 3.4, 0, 7); g.fill();
  }
  const [px, pz] = miniXY(player.pos.x, player.pos.z);
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(px, pz, 2.6, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(px, pz);
  g.lineTo(px - Math.sin(player.yaw) * 8, pz - Math.cos(player.yaw) * 8);
  g.stroke();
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

  if (state.paused) {
    updateCamera(dt);
    renderer.render(scene, camera);
    return;
  }

  updateDayNight(dt);

  if (state.mode === 'playing') {
    state.elapsed = (performance.now() - state.startedAt) / 1000;
    // a screenshot pose parks the camera in the void: hold it there instead of dropping it
    if (!window.__demoShot) {
      updatePlayer(dt);
      updatePad(dt);
    }
    updateCrystals(dt, t);
    updateGates(dt, t);
    updatePortal(dt, t);
    maybeWakeBoss();

    if (placeCooldown > 0) placeCooldown -= dt;
    if (state.gateCool > 0) state.gateCool -= dt;
    if ((mouse.left || swingRequested) && state.locked && !state.craftOpen && !state.talkOpen) {
      breakTimer -= dt;
      if (breakTimer <= 0) { breakTimer = doBreak(); swingRequested = false; }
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
    updatePortal(dt, t);
    hideHighlight();
  }

  updateNPCs(dt, t, {
    night: state.night,
    playing: state.mode === 'playing' && !state.talkOpen,
    player,
    camera,
    t,
  });

  updateMobs(dt, t, {
    night: state.night,
    playing: state.mode === 'playing' && !state.talkOpen,
    player,
  });

  updateBoss(dt, t, {
    playing: state.mode === 'playing' && !state.talkOpen,
    player,
  });
  updateBossHud();
  updateMinimap();

  updatePuffs(dt);
  cosmicSky.update(dt, t);
  props.update(dt, t);
  for (const d of debris) {
    d.rotation.y += d.userData.spin * dt;
    d.rotation.x += d.userData.spin * dt * 0.6;
  }
  updateCamera(dt);
  updateHUD(dt);
  updateBiomeTag();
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
updateBiomeTag();
HUD.biomeTag.classList.add('on');
renderHotbar();
renderStats();
initNPCs({
  scene,
  camera,
  player,
  bubbles: document.getElementById('bubbles'),
  onPlayerHit: () => damagePlayer(1),
  onShard: () => { state.shards += 1; renderStats(); },
  onWispKilled: () => { state.wispKills += 1; renderStats(); renderQuest(); },
});

initMobs({
  scene,
  player,
  onPlayerHit: () => damagePlayer(1),
  onMobHit: () => sfxMobHit(),
  onTouch: () => sfxMobHit(),
  onMobKilled: () => { state.mobKills += 1; renderStats(); renderQuest(); },
  onDrop: (type, n) => {
    state.inv[type] = (state.inv[type] || 0) + n;
    renderHotbar();
    toast('Picked up ' + n + ' ' + KIND[type].name.toLowerCase(), 1500);
  },
  onBurst: (x, y, z, color, n) => spawnBurst(x, y, z, color, n),
});

initBoss({
  scene,
  player,
  onWake: () => { toast('THE VOID LORD WAKES', 3000); flash(0.4); },
  onPhase: (p) => {
    toast(p === 3 ? 'Phase III — the Void Lord bursts in all directions' : 'Void Lord — phase ' + p, 2200);
    flash(0.22);
  },
  onBurstWarn: () => toast('Radial surge — clear the ring', 1400),
  onBurst: () => flash(0.18),
  onPlayerHit: () => damagePlayer(1),
  onOrbHit: (x = player.pos.x, y = player.pos.y + 0.9, z = player.pos.z) => {
    spawnBurst(x, y, z, 0xff5e7a, 14);
    spawnBurst(x, y, z, 0xffd27a, 6);
    damagePlayer(1);
  },
  onAura: () => damagePlayer(1),
  onHit: (x, y, z) => spawnBurst(x, y, z, 0xc6a6ff, 6),
  onBossDead: (x, y, z) => {
    state.mobKills += 1;
    spawnBurst(x, y, z, 0xa07bff, 40);
    spawnBurst(x, y + 1, z, 0xffe08a, 20);
    addCrystal(Math.floor(x), y - 1.6, Math.floor(z));
    renderStats();
    toast('The Void Lord falls — its crystal drifts free', 4000);
  },
  summonWisps: (n, x, y, z) => summonWispsAt(x, y, z, n),
  gravityTrap: () => { flipGravity(); toast('The Void Lord turns the sky over', 2200); },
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
    // a wide read of the whole diorama from above its south-east rim
    player.pos.set(82.5, 66, 84);
    player.yaw = 0.5;
    player.pitch = -0.32;
    state.timeOfDay = 44;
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
    // an elevated look over the square, above the farm beds and mushroom caps
    player.gravity = 1;
    player.pos.set(48.5, 68, 76);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    player.pitch = -0.42;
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
  } else if (name === 'trade') {
    // the market huddle: camera at eye level, villagers close enough to be talking
    state.timeOfDay = 41;
    state.night = false;
    player.gravity = 1;
    player.pos.set(49.0, 52.4, 63.0);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    player.pitch = -0.2;
    player.onGround = true;
    poseTrade();
    state.got = 2;
    state.hearts = 3;
    state.shards = 3;
    state.wispKills = 1;
    state.inv[B.ORE] = 4;
    state.inv[B.STONE] = 7;
    state.inv[B.WOOD] = 5;
    renderStats();
    renderHotbar();
    renderHearts();
    renderGravity();
    HUD.crystals.textContent = '2';
  } else if (name === 'night') {
    state.timeOfDay = 178;
    state.night = true;
    // on the square's north edge, tilted up so the aurora sits left of the ringed planet
    const x = 48, z = 66;
    const top = groundTop(x, z);
    player.gravity = 1;
    player.pos.set(x + 0.5, top + 1.02, z + 0.5);
    player.vel.set(0, 0, 0);
    player.yaw = -0.15;
    player.pitch = 0.3;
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
  } else if (name === 'ember') {
    state.timeOfDay = 40;
    state.night = false;
    state.got = 4;
    state.hearts = 3;
    player.gravity = -1;
    player.pos.set(66.5, 132.5, 89.5);
    player.vel.set(0, 0, 0);
    player.yaw = -0.714;
    player.pitch = 0.36;
    posedGolem(83, 69, -1);
    player.onGround = true;
    flipMobGravity(-1);
    renderGravity();
    renderStats();
    renderHearts();
    HUD.crystals.textContent = '4';
  } else if (name === 'boss') {
    // daylight under the hanging Highlands: the warm ember ceiling backs the lord, so its
    // dark silhouette and the arena ring actually read instead of sinking into night
    state.timeOfDay = 58;
    state.night = false;
    state.got = 5;
    state.hearts = 2;
    state.bossAwake = true;
    state.pickTier = 2;
    state.mobKills = 4;
    player.gravity = -1;
    player.pos.set(80.5, 135.2, 80.0);
    player.vel.set(0, 0, 0);
    player.yaw = 0.5;
    player.pitch = 0.16;
    player.onGround = true;
    flipMobGravity(-1);
    poseBoss(0.48);
    summonWispsAt(76, 139, 73, 2);
    posedGolem(83, 69, -1);
    renderGravity();
    renderPick();
    renderStats();
    renderHearts();
    HUD.crystals.textContent = '5';
    HUD.bossBar.classList.add('on');
    HUD.bossFill.style.width = '48%';
    HUD.bossPhase.textContent = 'Phase II';
  } else if (name === 'portal') {
    state.timeOfDay = 62;
    state.night = false;
    state.got = 6;
    state.hearts = 3;
    state.pickTier = 2;
    state.mobKills = 6;
    // the ending moment: the lord is already down, so keep it (and its banner) out of the
    // frame and let the altar arch carry the shot
    state.bossAwake = true;
    resetBoss();
    player.gravity = -1;
    player.pos.set(76.5, 136.4, 73.6);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    player.pitch = 0.11;
    player.onGround = true;
    for (const c of crystals) { c.taken = true; c.group.visible = false; }
    setPortalActive(true);
    flipMobGravity(-1);
    renderGravity();
    renderPick();
    renderStats();
    renderHearts();
    HUD.crystals.textContent = '6';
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
      } else if (name === 'volcanic' || name === 'ice' || name === 'mesa') {
    state.timeOfDay = 46;
    state.night = false;
    state.hearts = 3;
    state.shards = 2;
    state.got = 3;
    player.gravity = 1;
    const spot = BIOME_SPOTS[name];
    player.pos.set(spot.x + 0.5, spot.y, spot.z + 0.5);
    player.vel.set(0, 0, 0);
    player.yaw = spot.yaw;
    player.pitch = spot.pitch;
    player.onGround = true;
    renderGravity();
    renderStats();
    renderHearts();
    HUD.crystals.textContent = '3';
  } else if (name === 'cave') {
    state.timeOfDay = 60;
    state.night = false;
    state.hearts = 3;
    state.got = 2;
    player.gravity = 1;
    // hover off the south rim, level with the stepped terraces, looking into them
    player.pos.set(48.5, 48, 92);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    player.pitch = -0.06;
    player.onGround = true;
    renderGravity();
    renderStats();
    renderHearts();
    HUD.crystals.textContent = '2';
  } else if (name === 'floating') {
    state.timeOfDay = 52;
    state.night = false;
    state.hearts = 3;
    state.got = 4;
    player.gravity = 1;
    player.pos.set(48.5, 127, 96);
    player.vel.set(0, 0, 0);
    player.yaw = 0;
    player.pitch = -0.14;
    player.onGround = true;
    renderGravity();
    renderStats();
    renderHearts();
    HUD.crystals.textContent = '4';
  }
}

const SHOT_BIOME = {
  start: 'village', village: 'village', trade: 'village', night: 'village', craft: 'village',
  volcanic: 'volcanic', ice: 'ice', mesa: 'mesa', cave: 'cave', floating: 'floating',
  boss: 'ember', portal: 'ember', ember: 'ember', flip: 'sky', sky: 'sky', play: 'village',
};

const params = new URLSearchParams(location.search);
if (params.has('shot')) {
  const shot = params.get('shot');
  setTimeout(() => {
    pose(shot);
    forceBiomeLabel(SHOT_BIOME[shot] || 'village');
  }, 120);
}
window.__upfall = {
  player, state, pose, startGame, aliveWispCount, debugState,
  scene, renderer,
  // round-three end-to-end hooks
  teleport: (x, y, z) => {
    player.pos.set(x, y, z);
    player.vel.set(0, 0, 0);
    player.onGround = false;
    padFlight = null;
  },
  setGravity: (g) => { player.gravity = g > 0 ? 1 : -1; renderGravity(); },
  spawnOrbAt, bossDebug, telegraphActive, orbCount, forceBossAttack,
  dropsList, spawnTestMob, listMobs, killMob, tryHitMob, mobDebugList,
  pad: { ...PAD }, padTarget: { ...PAD_TARGET }, ember: { ...EMBER },
  padFlightActive: () => !!padFlight,
  lastFlash: () => lastFlash,
  resetInvuln: () => { player.invuln = 0; },
  mobDebug: () => ({
    playing: state.mode === 'playing' && !state.talkOpen,
    mode: state.mode,
    player: {
      x: player.pos.x, y: player.pos.y, z: player.pos.z,
      invuln: +player.invuln.toFixed(3),
    },
    mobs: mobDebugList(),
  }),
  inEmber: () => Math.hypot(player.pos.x - (EMBER.cx + 0.5), player.pos.z - (EMBER.cz + 0.5)) <= EMBER.r,
  // bounded to the ground island for dir>0, so the crown island overhead does not answer
  surfaceAt: (x, z, dir) => surfaceY(Math.floor(x), Math.floor(z), dir, 1, dir > 0 ? MIRROR - 1 : SIZE.SY - 1),
  craft: craftLantern, addLanternGlow, tryHitWisp, flipGravity,
  doBreak, tryPlace, toggleCraft, damagePlayer,
  craftPick, bossHp, wakeBoss, mobCount, mobKills, questProgress, bossPos,
  villagers: allVillagers, portalReady: () => portal.active,
  crystalList: () => crystals.map((c) => ({
    x: c.group.position.x, y: c.group.position.y, z: c.group.position.z, taken: c.taken,
  })),
  lanternCount: () => lanternList.length,
};
