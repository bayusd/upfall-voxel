// UPFALL world: a hand-built floating island, mirrored into a crown-down twin above it,
// plus chunked meshing, block lookup and a voxel raycast. No external data, no textures.
import { buildEmberHighlands } from './biomes.js';

const THREE = window.THREE;

export const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, WOOD: 4, LEAVES: 5, ORE: 6, LANTERN: 7,
  EMBER: 8, COAL: 9, CRYSTAL_ORE: 10, CLOUD: 11, PAD: 12,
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
];

const SX = 96, SY = 192, SZ = 96;
export const MIRROR = 96;        // y -> 2*MIRROR - y
const CH = 16;
const CX = SX / CH, CY = SY / CH, CZ = SZ / CH;

const data = new Uint8Array(SX * SY * SZ);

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

// The gust pad is a solid block like any other; naming the test keeps the launch trigger
// and the world in one place if the pad is ever made of more than one block.
export function isPadBlock(x, y, z) {
  return getBlock(x, y, z) === B.PAD;
}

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

function groundSurface(x, z) {
  const dx = x - 47.5, dz = z - 47.5;
  const d = Math.hypot(dx, dz);
  // one block wider: the rim crowd is less cramped and the gap to the gust pad reads
  // slightly tighter from the ground island, without moving the Highlands themselves.
  const R = 29;
  if (d > R) return null;
  const t = d / R;
  const dome = Math.sqrt(Math.max(0, 1 - t * t));
  const top = Math.round(50 + dome * 6.2 + ridge(x, z) * (0.55 + 0.45 * dome));
  const bottom = Math.round(top - 3 - dome * 9 - Math.abs(ridge(x, z)) * 0.7);
  return { top, bottom };
}

function column(x, z, y0, dir) {
  // dir +1: solid sits below the surface; -1: solid sits above a downward face
  const s = groundSurface(x, z);
  if (!s) return;
  const top = s.top, bottom = s.bottom;
  const depth = top - bottom;
  for (let k = 0; k <= depth; k++) {
    const y = dir > 0 ? top - k : top + k;
    let type = B.STONE;
    if (k === 0) type = B.GRASS;
    else if (k <= 3) type = B.DIRT;
    if (hash3(x >> 1, y >> 1, z >> 1) > 0.925 && k > 3) type = B.ORE;
    place(x, y, z, type);
  }
}

function place(x, y, z, type) {
  if (!inBounds(x, y, z)) return;
  data[idx(x, y, z)] = type;
}

function tree(x, z, dir, trunk) {
  const s = groundSurface(x, z);
  if (!s) return;
  const base = s.top;
  for (let i = 1; i <= trunk; i++) place(x, base + dir * i, z, B.WOOD);
  for (let i = 2; i <= trunk + 2; i++) {
    const r = i >= trunk ? 1 : 2;
    for (let dx = -r; dx <= r; dx++)
      for (let dz = -r; dz <= r; dz++) {
        if (Math.abs(dx) === r && Math.abs(dz) === r) continue;
        if (dx === 0 && dz === 0 && i <= trunk) continue;
        place(x + dx, base + dir * i, z + dz, B.LEAVES);
      }
  }
  place(x, base + dir * (trunk + 3), z, B.LEAVES);
}

let recalced = [];

export function generate() {
  data.fill(0);
  // ---- lower island: solid hangs beneath the grass plane
  for (let x = 0; x < SX; x++)
    for (let z = 0; z < SZ; z++) column(x, z, 0, 1);

  const treesGround = [[36, 40], [58, 39], [44, 58], [60, 58], [31, 51]];
  for (const [x, z] of treesGround) tree(x, z, 1, 4);

  // ---- mirror everything into the crown-down island above
  for (let y = 0; y <= MIRROR; y++)
    for (let x = 0; x < SX; x++)
      for (let z = 0; z < SZ; z++) {
        const b = data[idx(x, y, z)];
        if (b !== B.AIR) {
          const my = MIRROR * 2 - y;
          if (inBounds(x, my, z)) data[idx(x, my, z)] = b;
        }
      }

  // ---- the third island, out past the sky island's rim: the Ember Highlands
  buildEmberHighlands({ place, hash3, B });
}

// Surface heights used for spawning things: returns the first y where a block sits
// under an empty cell, searching the given direction. The bounds are inclusive: a
// surface that lands exactly on lo or hi is a real surface, not a miss.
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

// ---------------------------------------------------------------- meshing

const FACES = [
  { d: [1, 0, 0], v: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.74 },
  { d: [-1, 0, 0], v: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.66 },
  { d: [0, 1, 0], v: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], shade: 1.0, top: true },
  { d: [0, -1, 0], v: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.46, top: true },
  { d: [0, 0, 1], v: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], shade: 0.84 },
  { d: [0, 0, -1], v: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], shade: 0.58 },
];

// Vertex colours are linear-space values in three r150+, so authored sRGB hexes are
// converted once here instead of being written straight into the buffer.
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

const geoCache = new Map();

function buildChunkGeometry(cx, cy, cz) {
  const pos = [], col = [], nor = [];
  const c = [0, 0, 0];
  const x0 = cx * CH, y0 = cy * CH, z0 = cz * CH;
  for (let y = y0; y < y0 + CH; y++)
    for (let z = z0; z < z0 + CH; z++)
      for (let x = x0; x < x0 + CH; x++) {
        const t = data[idx(x, y, z)];
        if (t === B.AIR) continue;
        for (const face of FACES) {
          const [dx, dy, dz] = face.d;
          if (isSolid(x + dx, y + dy, z + dz)) continue;
          blockColor(t, face, x, y, z, c);
          const v = face.v;
          const tri = [0, 1, 2, 0, 2, 3];
          for (const i of tri) {
            const p = v[i];
            pos.push(x + p[0], y + p[1], z + p[2]);
            nor.push(dx, dy, dz);
            col.push(c[0], c[1], c[2]);
          }
        }
      }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

let worldGroup = null;
const voxelMat = new THREE.MeshBasicMaterial({ vertexColors: true });

export function buildAll(scene) {
  if (!worldGroup) {
    worldGroup = new THREE.Group();
    worldGroup.name = 'voxels';
    scene.add(worldGroup);
  }
  const mat = voxelMat;
  for (let cx = 0; cx < CX; cx++)
    for (let cy = 0; cy < CY; cy++)
      for (let cz = 0; cz < CZ; cz++) {
        // skip chunks that are entirely empty, cheaply
        let any = false;
        const x0 = cx * CH, y0 = cy * CH, z0 = cz * CH;
        for (let y = y0; y < y0 + CH && !any; y++)
          for (let z = z0; z < z0 + CH && !any; z++)
            for (let x = x0; x < x0 + CH; x++)
              if (data[idx(x, y, z)] !== B.AIR) { any = true; break; }
        if (!any) continue;
        const g = buildChunkGeometry(cx, cy, cz);
        if (!g) continue;
        const mesh = new THREE.Mesh(g, mat);
        mesh.frustumCulled = true;
        worldGroup.add(mesh);
        chunkMeshes.set(chunkKey(cx, cy, cz), mesh);
      }
  return worldGroup;
}

export function regenerate() {
  for (const mesh of chunkMeshes.values()) {
    worldGroup.remove(mesh);
    mesh.geometry.dispose();
  }
  chunkMeshes.clear();
  dirty.clear();
  data.fill(0);
  generate();
  buildAll(null);
}

export function flushDirty() {
  if (!dirty.size) return;
  const mat = voxelMat;
  for (const key of dirty) {
    const [cx, cy, cz] = key.split(',').map(Number);
    const old = chunkMeshes.get(key);
    if (old) {
      worldGroup.remove(old);
      old.geometry.dispose();
      chunkMeshes.delete(key);
    }
    const g = buildChunkGeometry(cx, cy, cz);
    if (g) {
      const m = new THREE.Mesh(g, mat);
      worldGroup.add(m);
      chunkMeshes.set(key, m);
    }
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

export const SIZE = { SX, SY, SZ };
export function groundTop(x, z) {
  const s = groundSurface(x, z);
  return s ? s.top : -1;
}
