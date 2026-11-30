// UPFALL r4 world: one large floating landmass split into cosmic biome zones, mirrored
// into a crown-down sky island above it, with a stepped mine cutaway on the south rim and
// small floating isles in between. Chunked meshing (only dirty chunks rebuild), a voxel
// raycast and a block lookup sit underneath every system the earlier rounds built.
import {
  biomeAt, heightFor, surfaceBlock, subBlock,
  buildVolcanic, buildIce, buildMesa, buildVillage,
  buildCaveCutaway, buildFloatingIsles, buildDomes, buildEmberHighlands,
} from './biomes.js';

const THREE = window.THREE;

export const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, WOOD: 4, LEAVES: 5, ORE: 6, LANTERN: 7,
  EMBER: 8, COAL: 9, CRYSTAL_ORE: 10, CLOUD: 11, PAD: 12,
  // r4 cosmic palette
  SNOW: 13, ICE: 14, SAND: 15, RED_SAND: 16, MESA: 17, LAVA: 18, OBSIDIAN: 19,
  GLASS: 20, PINE: 21, CYAN_LEAVES: 22, MAGENTA_LEAVES: 23, MUSHROOM_STEM: 24,
  MUSHROOM_CAP: 25, CACTUS: 26, NEON_PINK: 27, NEON_CYAN: 28, RAIL: 29,
  SUPPORT: 30, TREASURE: 31, WATER: 32,
};

export const KIND = [
  null,
  { name: 'Grass', color: 0x5c8f51, top: 0x7cb45c, label: 'GRASS' },
  { name: 'Dirt', color: 0x6e4c33, label: 'DIRT' },
  { name: 'Stone', color: 0x646f7d, label: 'STONE' },
  { name: 'Wood', color: 0x8a5f39, top: 0xa2784c, label: 'WOOD' },
  { name: 'Leaves', color: 0x2f6b4d, label: 'LEAVES' },
  { name: 'Crystal ore', color: 0x2d6079, top: 0x3d8db0, label: 'ORE' },
  { name: 'Lantern', color: 0xffb648, top: 0xffe3a4, label: 'LANTERN' },
  { name: 'Emberstone', color: 0x8a3a22, top: 0xc25a2c, label: 'EMBER' },
  { name: 'Coal ore', color: 0x2b2b31, top: 0x45454f, label: 'COAL' },
  { name: 'Crystal ore', color: 0x21536b, top: 0x79e8ff, label: 'CRYSTAL' },
  { name: 'Cloud slab', color: 0xd7e2f0, top: 0xf2f8ff, label: 'CLOUD' },
  { name: 'Gust pad', color: 0xffb03a, top: 0xffe9a8, label: 'PAD' },
  { name: 'Snow', color: 0xdceaf8, top: 0xffffff, label: 'SNOW' },
  { name: 'Ice', color: 0x9fd8f0, top: 0xd4f2ff, label: 'ICE' },
  { name: 'Sand', color: 0xd8b873, top: 0xf0d493, label: 'SAND' },
  { name: 'Red sand', color: 0xc2683f, top: 0xd97b4a, label: 'RED SAND' },
  { name: 'Mesa rock', color: 0xa3422f, top: 0xcf6a43, label: 'MESA' },
  { name: 'Lava', color: 0xff5a10, top: 0xffc24a, label: 'LAVA' },
  { name: 'Obsidian', color: 0x241b30, top: 0x463356, label: 'OBSIDIAN' },
  { name: 'Glass', color: 0x9fe8ff, top: 0xd8f8ff, label: 'GLASS' },
  { name: 'Pine needles', color: 0x2f6b52, top: 0x3f8f68, label: 'PINE' },
  { name: 'Cyan leaves', color: 0x1fa9a4, top: 0x35d8cb, label: 'CYAN' },
  { name: 'Magenta leaves', color: 0xb23a94, top: 0xe058bd, label: 'MAGENTA' },
  { name: 'Mushroom stem', color: 0xd8c8b2, label: 'STEM' },
  { name: 'Mushroom cap', color: 0xd93f8f, top: 0xff70b8, label: 'CAP' },
  { name: 'Cactus', color: 0x3f8a51, top: 0x58ae68, label: 'CACTUS' },
  { name: 'Neon pink', color: 0xff3db8, top: 0xff9ce4, label: 'NEON PINK' },
  { name: 'Neon cyan', color: 0x2fd9f2, top: 0xa8f8ff, label: 'NEON CYAN' },
  { name: 'Mine rail', color: 0x7d8494, top: 0xb9c1cf, label: 'RAIL' },
  { name: 'Wood support', color: 0x6a4a2e, top: 0x8a643c, label: 'SUPPORT' },
  { name: 'Treasure', color: 0xe0a92e, top: 0xffe07a, label: 'TREASURE' },
  { name: 'Oasis water', color: 0x2f7fd0, top: 0x5fc0e8, label: 'WATER' },
];

export const SIZE = { SX: 96, SY: 192, SZ: 96 };
export const MIRROR = 96;        // y -> 2*MIRROR - y
const SX = 96, SY = 192, SZ = 96;
const CH = 16;
const CX = SX / CH, CY = SY / CH, CZ = SZ / CH;

const data = new Uint8Array(SX * SY * SZ);
const topMap = new Uint8Array(SX * SZ);
const glowSpots = [];

function idx(x, y, z) { return (y * SZ + z) * SX + x; }

export function inBounds(x, y, z) {
  return x >= 0 && x < SX && y >= 0 && y < SY && z >= 0 && z < SZ;
}

export function getBlock(x, y, z) {
  if (!inBounds(x, y, z)) return B.AIR;
  return data[idx(x, y, z)];
}

export function isSolid(x, y, z) {
  if (!inBounds(x, y, z)) return false;
  return data[idx(x, y, z)] !== B.AIR;
}

function isOpaque(x, y, z) {
  const t = getBlock(x, y, z);
  return t !== B.AIR && t !== B.GLASS;
}

export function isPadBlock(x, y, z) {
  return getBlock(x, y, z) === B.PAD;
}

// The gust pad and the altar live beyond this module; naming the test keeps the launch
// trigger and the world in one place if the pad is ever made of more than one block.
export function groundTop(x, z) {
  if (x < 0 || x >= SX || z < 0 || z >= SZ) return -1;
  const v = topMap[(z * SX) + x];
  return v === 0 ? -1 : v;
}

// ---------------------------------------------------------------- generation

function hash3(x, y, z) {
  let h = x * 374761393 + y * 668265263 + z * 1442695041;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function ridge(x, z) {
  return Math.sin(x * 0.29 + 1.7) * 0.9
       + Math.cos(z * 0.24 - 0.6) * 0.9
       + Math.sin((x + z) * 0.11) * 1.4;
}

const ISLAND_R = 32;

function place(x, y, z, type) {
  if (!inBounds(x, y, z)) return;
  data[idx(x, y, z)] = type;
}

function glow(x, y, z, color, scale) {
  if (glowSpots.length < 260) glowSpots.push({ x, y, z, color, scale });
}

function topAtLocal(x, z) {
  if (x < 0 || x >= SX || z < 0 || z >= SZ) return -1;
  const v = topMap[z * SX + x];
  return v === 0 ? -1 : v;
}

function fillColumn(x, z) {
  const dx = x - 47.5, dz = z - 47.5;
  const d = Math.hypot(dx, dz);
  if (d > ISLAND_R) return;
  const biome = biomeAt(x, z);
  const base = 50 + ridge(x, z) * 0.8;
  const top = heightFor(biome, x, z, base);
  const t = d / ISLAND_R;
  const dome = Math.sqrt(Math.max(0, 1 - t * t));
  const bottom = top - 3 - Math.round(dome * 9);
  topMap[z * SX + x] = top;

  const surface = surfaceBlock(biome, x, z, top);
  for (let y = top; y >= bottom; y--) {
    const k = top - y;
    let ty = B[subBlock(biome, k)];
    if (k === 0) ty = B[surface];
    const rnd = hash3(x, y, z);
    if (k > 3) {
      if (rnd > 0.945) ty = B.CRYSTAL_ORE;
      else if (rnd > 0.875) ty = B.COAL;
      else if (biome === 'volcanic' && rnd > 0.80) ty = B.EMBER;
      else if (biome === 'volcanic' && k > 6 && rnd > 0.975) ty = B.LAVA;
      else if (biome === 'ice' && rnd > 0.90) ty = B.ICE;
    }
    place(x, y, z, ty);
  }
}

export function generate() {
  data.fill(0);
  topMap.fill(0);
  glowSpots.length = 0;

  // ---- the one big island: biome zones shape the surface, strata follow underneath
  for (let x = 0; x < SX; x++)
    for (let z = 0; z < SZ; z++) fillColumn(x, z);

  // ---- zone props (placed before the mirror, so the sky side gets crowns too)
  const api = { place, hash3, B, topAt: topAtLocal, glow };
  buildVillage(api);
  buildVolcanic(api);
  buildIce(api);
  buildMesa(api);

  // ---- mirror into the crown-down island above
  for (let y = 0; y <= MIRROR; y++)
    for (let x = 0; x < SX; x++)
      for (let z = 0; z < SZ; z++) {
        const b = data[idx(x, y, z)];
        if (b !== B.AIR) {
          const my = MIRROR * 2 - y;
          if (inBounds(x, my, z)) data[idx(x, my, z)] = b;
        }
      }

  // ---- the Ember Highlands, the stepped mine, the floating isles and the glass domes
  buildEmberHighlands(api);
  buildCaveCutaway(api);
  buildFloatingIsles(api);
  buildDomes(api);
}

// ---------------------------------------------------------------- dirty chunks

const chunkMeshes = new Map();
const dirty = new Set();

function chunkKey(cx, cy, cz) { return cx + ',' + cy + ',' + cz; }

export function setBlock(x, y, z, type) {
  if (!inBounds(x, y, z)) return false;
  const i = idx(x, y, z);
  if (data[i] === type) return false;
  data[i] = type;
  const cx = (x / CH) | 0, cy = (y / CH) | 0, cz = (z / CH) | 0;
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dz = -1; dz <= 1; dz++) {
        const nx = cx + dx, ny = cy + dy, nz = cz + dz;
        if (nx < 0 || ny < 0 || nz < 0 || nx >= CX || ny >= CY || nz >= CZ) continue;
        dirty.add(chunkKey(nx, ny, nz));
      }
  return true;
}

// ---------------------------------------------------------------- meshing

const FACES = [
  { d: [1, 0, 0], v: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.74 },
  { d: [-1, 0, 0], v: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.66 },
  { d: [0, 1, 0], v: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], shade: 1.0, top: true },
  { d: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.46, top: true },
  { d: [0, 0, 1], v: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.84 },
  { d: [0, 0, -1], v: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.58 },
];

const TMP = new THREE.Color();
function lin(hex) {
  TMP.setHex(hex, THREE.SRGBColorSpace);
  return [TMP.r, TMP.g, TMP.b];
}
const LINEAR = KIND.map((k) => (k ? { color: lin(k.color), top: k.top !== undefined ? lin(k.top) : null } : null));

function blockColor(type, face, x, y, z, out) {
  const k = LINEAR[type];
  const rgb = face.top && k.top ? k.top : k.color;
  const v = (0.84 + hash3(x, y, z) * 0.26) * face.shade;
  out[0] = rgb[0] * v; out[1] = rgb[1] * v; out[2] = rgb[2] * v;
}

function newBucket() { return { pos: [], col: [], nor: [] }; }

function pushFace(bucket, x, y, z, face, color) {
  const v = face.v;
  const tri = [0, 1, 2, 0, 2, 3];
  for (const i of tri) {
    const p = v[i];
    bucket.pos.push(x + p[0], y + p[1], z + p[2]);
    bucket.nor.push(face.d[0], face.d[1], face.d[2]);
    bucket.col.push(color[0], color[1], color[2]);
  }
}

function buildChunkGeometry(cx, cy, cz) {
  const solid = newBucket();
  const glass = newBucket();
  const c = [0, 0, 0];
  const x0 = cx * CH, y0 = cy * CH, z0 = cz * CH;
  for (let y = y0; y < y0 + CH; y++)
    for (let z = z0; z < z0 + CH; z++)
      for (let x = x0; x < x0 + CH; x++) {
        const t = data[idx(x, y, z)];
        if (t === B.AIR) continue;
        const isGlass = t === B.GLASS;
        for (const face of FACES) {
          const [dx, dy, dz] = face.d;
          const nb = getBlock(x + dx, y + dy, z + dz);
          if (isGlass) {
            if (nb !== B.AIR) continue;   // no faces between glass or against rock
          } else if (nb !== B.AIR && nb !== B.GLASS) {
            continue;                     // only open air and glass let a face show
          }
          blockColor(t, face, x, y, z, c);
          pushFace(isGlass ? glass : solid, x, y, z, face, c);
        }
      }
  const out = {};
  for (const [name, b] of [['solid', solid], ['glass', glass]]) {
    if (!b.pos.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    g.computeBoundingSphere();
    out[name] = g;
  }
  return (out.solid || out.glass) ? out : null;
}

let worldGroup = null;
let glowGroup = null;
const voxelMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const glassMat = new THREE.MeshBasicMaterial({
  vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false,
  side: THREE.FrontSide,
});

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let glowTex = null;

function addChunk(cx, cy, cz) {
  const key = chunkKey(cx, cy, cz);
  const parts = buildChunkGeometry(cx, cy, cz);
  if (!parts) return null;
  const group = new THREE.Group();
  if (parts.solid) {
    const m = new THREE.Mesh(parts.solid, voxelMat);
    m.frustumCulled = true;
    group.add(m);
  }
  if (parts.glass) {
    const m = new THREE.Mesh(parts.glass, glassMat);
    m.frustumCulled = true;
    group.add(m);
  }
  worldGroup.add(group);
  chunkMeshes.set(key, group);
  return group;
}

function removeChunk(key) {
  const g = chunkMeshes.get(key);
  if (!g) return;
  worldGroup.remove(g);
  for (const child of g.children) child.geometry.dispose();
  chunkMeshes.delete(key);
}

export function buildAll(scene) {
  if (!worldGroup) {
    worldGroup = new THREE.Group();
    worldGroup.name = 'voxels';
    if (scene) scene.add(worldGroup);
  }
  if (!glowTex) glowTex = glowTexture();
  if (!glowGroup) {
    glowGroup = new THREE.Group();
    glowGroup.name = 'block-glows';
    worldGroup.add(glowGroup);
  }
  for (const key of [...chunkMeshes.keys()]) removeChunk(key);
  while (glowGroup.children.length) glowGroup.remove(glowGroup.children[0]);

  for (let cx = 0; cx < CX; cx++)
    for (let cy = 0; cy < CY; cy++)
      for (let cz = 0; cz < CZ; cz++) {
        let any = false;
        const x0 = cx * CH, y0 = cy * CH, z0 = cz * CH;
        for (let y = y0; y < y0 + CH && !any; y++)
          for (let z = z0; z < z0 + CH && !any; z++)
            for (let x = x0; x < x0 + CH; x++)
              if (data[idx(x, y, z)] !== B.AIR) { any = true; break; }
        if (!any) continue;
        addChunk(cx, cy, cz);
      }

  for (const s of glowSpots) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: s.color, transparent: true, opacity: 0.6,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.position.set(s.x + 0.5, s.y, s.z + 0.5);
    sp.scale.set(s.scale, s.scale, 1);
    glowGroup.add(sp);
  }
  return worldGroup;
}

export function regenerate() {
  for (const key of [...chunkMeshes.keys()]) removeChunk(key);
  dirty.clear();
  data.fill(0);
  generate();
  buildAll(null);
}

export function flushDirty() {
  if (!dirty.size) return;
  for (const key of dirty) {
    const [cx, cy, cz] = key.split(',').map(Number);
    removeChunk(key);
    addChunk(cx, cy, cz);
  }
  dirty.clear();
}

// ---------------------------------------------------------------- raycast

export function raycast(origin, dir, maxDist = 7) {
  let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
  const stepX = Math.sign(dir.x), stepY = Math.sign(dir.y), stepZ = Math.sign(dir.z);
  const tDeltaX = stepX ? Math.abs(1 / dir.x) : Infinity;
  const tDeltaY = stepY ? Math.abs(1 / dir.y) : Infinity;
  const tDeltaZ = stepZ ? Math.abs(1 / dir.z) : Infinity;
  const frac = (v, s) => (s > 0 ? 1 - (v - Math.floor(v)) : v - Math.floor(v));
  let tMaxX = stepX ? tDeltaX * frac(origin.x, stepX) : Infinity;
  let tMaxY = stepY ? tDeltaY * frac(origin.y, stepY) : Infinity;
  let tMaxZ = stepZ ? tDeltaZ * frac(origin.z, stepZ) : Infinity;
  let normal = [0, 0, 0];
  let t = 0;
  for (let i = 0; i < 128 && t <= maxDist; i++) {
    if (isSolid(x, y, z)) return { x, y, z, nx: normal[0], ny: normal[1], nz: normal[2], type: getBlock(x, y, z) };
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX; t = tMaxX; tMaxX += tDeltaX; normal = [-stepX, 0, 0];
    } else if (tMaxY < tMaxZ) {
      y += stepY; t = tMaxY; tMaxY += tDeltaY; normal = [0, -stepY, 0];
    } else {
      z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; normal = [0, 0, -stepZ];
    }
  }
  return null;
}

// Surface heights used for spawning things: first y where a block sits under an empty
// cell, searching the given direction.
export function surfaceY(x, z, dir, lo = 1, hi = SY - 1) {
  if (dir > 0) {
    for (let y = hi; y >= lo; y--) {
      if (isSolid(x, y, z) && !isSolid(x, y + 1, z)) return y + 1;
    }
  } else {
    for (let y = lo; y <= hi; y++) {
      if (isSolid(x, y, z) && !isSolid(x, y - 1, z)) return y - 1;
    }
  }
  return -1;
}
