// UPFALL r4 biomes: the main island is one landmass cut into cosmic zones.
//   NW volcanic cone under a glass dome, NE ice mountains + frozen lake, SE red mesa
//   + oasis + biodome, centre living village, a stepped mine cutaway on the south rim,
//   and small floating isles overhead. Ember Highlands still hangs out past the rim.
//
// world.js owns the voxel array, so every builder here is handed a small API:
// { place, hash3, B, topAt, glow }. That keeps the dependency one-way (world -> biomes).

// ---------------------------------------------------------------- zone map

export const ZONES = {
  volcanic: { cx: 30, cz: 35, r: 12, name: 'Ember Reach' },
  ice: { cx: 67, cz: 35, r: 11, name: 'Glacier Crown' },
  mesa: { cx: 64, cz: 65, r: 12, name: 'Red Mesa' },
  village: { cx: 48, cz: 60, name: 'Hearth Village' },
};

// Camera anchors used by main.js for the ?shot= presets.
export const BIOME_SPOTS = {
  volcanic: { x: 45, y: 68, z: 8, yaw: 2.55, pitch: -0.55 },
  ice: { x: 86, y: 66, z: 12, yaw: 2.45, pitch: -0.49 },
  mesa: { x: 76, y: 64, z: 84, yaw: 0.58, pitch: -0.55 },
  village: { x: 48, y: 68, z: 76, yaw: 0, pitch: -0.42 },
  cave: { x: 48, y: 42, z: 86, yaw: 0, pitch: 0.05 },
  floating: { x: 48, y: 127, z: 96, yaw: 0, pitch: -0.14 },
};

// Which zone a ground column belongs to. Simple rectangular split with the
// village as the connective middle, so the borders read as one continuous island.
export function biomeAt(x, z) {
  if (x < 43 && z < 52) return 'volcanic';
  if (x > 53 && z < 50) return 'ice';
  if (x > 52 && z > 57) return 'mesa';
  return 'village';
}

// ---------------------------------------------------------------- terrain shape

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function heightFor(biome, x, z, base) {
  let h = base;
  if (biome === 'volcanic') {
    const d = Math.hypot(x - ZONES.volcanic.cx, z - ZONES.volcanic.cz);
    if (d < 12.5) {
      const t = 1 - d / 12.5;
      h += 13 * t * t;
      if (d < 2.6) h -= 4; // crater bowl
    } else {
      h += Math.sin(x * 0.4) * 0.5;
    }
  } else if (biome === 'ice') {
    const d = Math.hypot(x - ZONES.ice.cx, z - ZONES.ice.cz);
    if (d < 11.5) {
      const t = 1 - d / 11.5;
      h += 12 * t * t;
    }
    // frozen lake is a flat depression in the west of the zone
    const dl = Math.hypot(x - 55, z - 42);
    if (dl < 5.5) h -= 2.2;
  } else if (biome === 'mesa') {
    const d = Math.hypot((x - 64) * 0.95, (z - 66) * 1.05);
    if (d < 13) h += 2 + Math.floor((13 - d) / 4) * 1.5;
    else h += Math.sin(x * 0.32 + z * 0.2) * 0.6;
  } else {
    h += Math.sin(x * 0.33) * 0.45 + Math.cos(z * 0.29) * 0.45;
  }
  return Math.round(h);
}

export function surfaceBlock(biome, x, z, top) {
  if (biome === 'volcanic') {
    const d = Math.hypot(x - ZONES.volcanic.cx, z - ZONES.volcanic.cz);
    return d < 6 ? (d < 2.6 ? 'LAVA' : 'OBSIDIAN') : 'EMBER';
  }
  if (biome === 'ice') {
    return Math.hypot(x - 55, z - 42) < 5.5 ? 'ICE' : 'SNOW';
  }
  if (biome === 'mesa') return top > 52 ? 'MESA' : 'RED_SAND';
  return 'GRASS';
}

export function subBlock(biome, k) {
  if (k > 3) return 'STONE';
  if (biome === 'ice') return 'SNOW';
  if (biome === 'mesa') return 'RED_SAND';
  if (biome === 'volcanic') return 'OBSIDIAN';
  return 'DIRT';
}

// ---------------------------------------------------------------- small build helpers

function columnTop(place, B, topAt, x, z, type) {
  const t = topAt(x, z);
  if (t < 0) return;
  place(x, t + 1, z, B[type]);
}

function box(place, B, x0, y0, z0, w, h, d, type) {
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++)
      for (let z = 0; z < d; z++) place(x0 + x, y0 + y, z0 + z, B[type]);
}

// A tree with a round, slightly ragged crown in a chosen leaf colour.
function tree(place, B, hash3, topAt, x, z, trunk, leaf) {
  const t = topAt(x, z);
  if (t < 0) return;
  for (let i = 1; i <= trunk; i++) place(x, t + i, z, B.WOOD);
  for (let i = 2; i <= trunk + 2; i++) {
    const r = i >= trunk ? 1 : 2;
    for (let dx = -r; dx <= r; dx++)
      for (let dz = -r; dz <= r; dz++) {
        if (Math.abs(dx) === r && Math.abs(dz) === r) continue;
        if (dx === 0 && dz === 0 && i <= trunk) continue;
        if (hash3(x + dx, t + i, z + dz) < 0.08) continue;
        place(x + dx, t + i, z + dz, B[leaf]);
      }
  }
  place(x, t + trunk + 3, z, B[leaf]);
  // the trunk is mirrored too, so a sawn crown should not leave a bare pole
  if (hash3(x, t + trunk, z) > 0.55) place(x + 1, t + trunk + 1, z, B[leaf]);
}

function mushroom(place, B, topAt, x, z, stem, capR) {
  const t = topAt(x, z);
  if (t < 0) return;
  for (let i = 1; i <= stem; i++) place(x, t + i, z, B.MUSHROOM_STEM);
  for (let dx = -capR; dx <= capR; dx++)
    for (let dz = -capR; dz <= capR; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > capR + 0.35) continue;
      if (d < capR - 0.9) continue;             // ring cap, hollow under the rim
      place(x + dx, t + stem + 1, z + dz, B.MUSHROOM_CAP);
      if (d > capR - 0.75) place(x + dx, t + stem, z + dz, B.MUSHROOM_CAP);
    }
  place(x, t + stem + 2, z, B.MUSHROOM_CAP);
}

function house(place, B, topAt, x, z, w, d, h, wall, roof, accent) {
  const t = topAt(x + ((w / 2) | 0), z + ((d / 2) | 0));
  if (t < 0) return;
  const y0 = t + 1;
  // walls, hollow inside
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++)
      for (let zz = 0; zz < d; zz++) {
        const edge = xx === 0 || zz === 0 || xx === w - 1 || zz === d - 1;
        if (!edge) { place(x + xx, y0 + yy, z + zz, B.AIR); continue; }
        let ty = wall;
        if (yy >= h - 2 && (xx + zz) % 3 === 0) ty = accent;     // lit windows
        place(x + xx, y0 + yy, z + zz, B[ty]);
      }
  // door on the -z face
  place(x + ((w / 2) | 0), y0, z, B.AIR);
  place(x + ((w / 2) | 0), y0 + 1, z, B.AIR);
  // stepped roof
  for (let k = 0; k < 3; k++) {
    const inset = k;
    if (w - inset * 2 <= 0 || d - inset * 2 <= 0) break;
    for (let xx = inset; xx < w - inset; xx++)
      for (let zz = inset; zz < d - inset; zz++) {
        const edge = xx === inset || zz === inset || xx === w - 1 - inset || zz === d - 1 - inset;
        if (edge || k === 2) place(x + xx, y0 + h + k, z + zz, B[roof]);
      }
  }
}

// ---------------------------------------------------------------- volcanic zone

export function buildVolcanic({ place, hash3, B, topAt, glow }) {
  const { cx, cz } = ZONES.volcanic;
  // glowing crater floor
  for (let dx = -2; dx <= 2; dx++)
    for (let dz = -2; dz <= 2; dz++) {
      if (Math.hypot(dx, dz) > 2.4) continue;
      const t = topAt(cx + dx, cz + dz);
      if (t < 0) continue;
      place(cx + dx, t, cz + dz, B.LAVA);
      place(cx + dx, t + 1, cz + dz, B.AIR);
      glow(cx + dx, t + 1.5, cz + dz, 0xff7a1e, 5.5);
    }

  // lava flows: five rivers run downhill from the rim, sitting on the surface
  for (let f = 0; f < 5; f++) {
    const a = -2.6 + f * 0.85 + hash3(f, 3, 9) * 0.3;
    let prev = null;
    for (let r = 2.6; r < 14; r += 0.6) {
      const x = Math.round(cx + Math.cos(a) * r);
      const z = Math.round(cz + Math.sin(a) * r);
      const t = topAt(x, z);
      if (t < 0) break;
      // keep the flow on the ground: fill a one-block notch downhill
      place(x, t, z, B.LAVA);
      const side = Math.round(Math.cos(a + 1.57) * 0.8);
      if (side) place(x + side, topAt(x + side, z), z, B.LAVA);
      if (prev === null || Math.abs(t - prev) > 1) glow(x, t + 1.2, z, 0xff5f18, 3.4);
      prev = t;
      if (r > 9 && hash3(x, 1, z) > 0.55) break;
    }
  }

  // obsidian pillars, some tall enough to break the cone silhouette
  const pillars = [[21, 27], [38, 26], [20, 42], [39, 43], [25, 21], [35, 47]];
  for (const [x, z] of pillars) {
    const t = topAt(x, z);
    if (t < 0) continue;
    const h = 3 + Math.floor(hash3(x, 2, z) * 6);
    for (let i = 1; i <= h; i++) place(x, t + i, z, B.OBSIDIAN);
    place(x, t + h + 1, z, B.NEON_PINK);
    glow(x, t + h + 1.4, z, 0xff54c8, 2.6);
  }

  // a scatter of emberstone spikes around the ring
  for (let i = 0; i < 18; i++) {
    const a = hash3(i, 7, 2) * Math.PI * 2;
    const r = 7 + hash3(i, 9, 4) * 5;
    const x = Math.round(cx + Math.cos(a) * r);
    const z = Math.round(cz + Math.sin(a) * r);
    const t = topAt(x, z);
    if (t < 0) continue;
    place(x, t + 1, z, B.EMBER);
    place(x, t + 2, z, B.EMBER);
    if (hash3(i, 1, 3) > 0.5) place(x, t + 3, z, B.COAL);
  }

  // warm pools: small lava pockets at the zone edge
  for (const [x, z] of [[19, 47], [41, 21], [17, 34]]) {
    const t = topAt(x, z);
    if (t < 0) continue;
    place(x, t, z, B.LAVA);
    place(x + 1, t, z, B.LAVA);
    glow(x + 1, t + 1.2, z, 0xff7a1e, 4);
  }
}

// ---------------------------------------------------------------- ice zone

export function buildIce({ place, hash3, B, topAt, glow }) {
  const { cx, cz } = ZONES.ice;
  // snowy pines on the slopes and down toward the village
  const pines = [
    [61, 28], [65, 26], [70, 29], [74, 33], [72, 40], [66, 43], [61, 45],
    [58, 36], [63, 35], [68, 31], [75, 28], [56, 47], [60, 51],
  ];
  for (const [x, z] of pines) {
    const t = topAt(x, z);
    if (t < 0) continue;
    const h = 3 + Math.floor(hash3(x, 4, z) * 3);
    for (let i = 1; i <= h; i++) place(x, t + i, z, B.WOOD);
    for (let i = 0; i < 4; i++) {
      const r = 2 - Math.floor(i / 2);
      const y = t + h - 1 + i;
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++) {
          if (Math.hypot(dx, dz) > r + 0.3) continue;
          if (dx === 0 && dz === 0 && i < 3) continue;
          place(x + dx, y, z + dz, B.PINE);
        }
    }
    place(x, t + h + 3, z, B.SNOW);
  }

  // glowing ice-crystal clusters
  const clusters = [[60, 32], [72, 36], [66, 47], [57, 30], [75, 43], [53, 39]];
  for (const [x, z] of clusters) {
    const t = topAt(x, z);
    if (t < 0) continue;
    for (let i = 0; i < 4; i++) {
      const dx = Math.round(hash3(x, i, z) * 2 - 1);
      const dz = Math.round(hash3(z, i, x) * 2 - 1);
      place(x + dx, t + 1, z + dz, i % 2 ? B.NEON_CYAN : B.ICE);
      if (i < 2) place(x + dx, t + 2, z + dz, B.NEON_CYAN);
    }
    glow(x, t + 1.8, z, 0x54f0ff, 4.2);
  }

  // frozen lake rim: a ring of ice shards and a couple of snow drifts
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const x = Math.round(55 + Math.cos(a) * 6.2);
    const z = Math.round(42 + Math.sin(a) * 6.2);
    const t = topAt(x, z);
    if (t < 0) continue;
    if (i % 3 === 0) place(x, t + 1, z, B.ICE);
    if (i % 5 === 0) place(x, t + 1, z, B.SNOW);
  }
  // a snow arch over the lake
  for (let dx = -3; dx <= 3; dx++) {
    const hgt = Math.round(4 - dx * dx * 0.4);
    for (let y = 1; y <= hgt; y++) place(55 + dx, topAt(55 + dx, 42) + y, 42, B.SNOW);
  }
}

// ---------------------------------------------------------------- mesa zone

export function buildMesa({ place, hash3, B, topAt, glow }) {
  // red mesa cacti and alien plants
  const cacti = [[58, 62], [71, 62], [67, 55], [76, 68], [57, 72], [73, 75], [62, 77]];
  for (const [x, z] of cacti) {
    const t = topAt(x, z);
    if (t < 0) continue;
    const h = 2 + Math.floor(hash3(x, 6, z) * 3);
    for (let i = 1; i <= h; i++) place(x, t + i, z, B.CACTUS);
    place(x - 1, t + h - 1, z, B.CACTUS);
    place(x - 2, t + h - 1, z, B.CACTUS);
    place(x + 1, t + Math.max(2, h - 2), z, B.CACTUS);
    place(x + 2, t + Math.max(2, h - 2), z, B.CACTUS);
  }

  // alien desert plants: short magenta stalks with a bright tip
  for (let i = 0; i < 24; i++) {
    const a = hash3(i, 2, 5) * Math.PI * 2;
    const r = 3 + hash3(i, 8, 1) * 9;
    const x = Math.round(64 + Math.cos(a) * r);
    const z = Math.round(66 + Math.sin(a) * r);
    const t = topAt(x, z);
    if (t < 0) continue;
    place(x, t + 1, z, B.CACTUS);
    place(x, t + 2, z, B.MAGENTA_LEAVES);
    if (i % 4 === 0) glow(x, t + 2.4, z, 0xd34fb0, 2.4);
  }

  // oasis: a sunken teal pool ringed with sand and palms
  const ox = 68, oz = 69;
  for (let dx = -4; dx <= 4; dx++)
    for (let dz = -4; dz <= 4; dz++) {
      const d = Math.hypot(dx, dz);
      const t = topAt(ox + dx, oz + dz);
      if (t < 0) continue;
      if (d < 2.6) {
        place(ox + dx, t, oz + dz, B.WATER);
        place(ox + dx, t + 1, oz + dz, B.AIR);
      } else if (d < 3.8) {
        place(ox + dx, t + 1, oz + dz, B.SAND);
      }
    }
  // palms: a thin trunk with a flat fan of leaves
  for (const [px, pz] of [[63, 64], [73, 65], [63, 74]]) {
    const t = topAt(px, pz);
    if (t < 0) continue;
    for (let i = 1; i <= 4; i++) place(px, t + i, pz, B.WOOD);
    for (let dx = -2; dx <= 2; dx++)
      for (let dz = -2; dz <= 2; dz++) {
        if (Math.abs(dx) + Math.abs(dz) > 3) continue;
        place(px + dx, t + 5, pz + dz, B.CYAN_LEAVES);
      }
  }

  // blocky settlement: three flat-roofed sandstone houses
  house(place, B, topAt, 60, 58, 5, 4, 3, 'MESA', 'MESA', 'TREASURE');
  house(place, B, topAt, 69, 58, 4, 4, 3, 'SAND', 'MESA', 'GLASS');
  house(place, B, topAt, 73, 71, 5, 4, 3, 'MESA', 'SAND', 'TREASURE');
  // low wall between them
  for (let x = 60; x <= 75; x++) {
    const t = topAt(x, 63);
    if (t < 0) continue;
    if (x % 3 !== 0) place(x, t + 1, 63, B.MESA);
  }

  // treasure glints buried in the mesa face
  for (let i = 0; i < 6; i++) {
    const x = 58 + Math.floor(hash3(i, 12, 3) * 16);
    const z = 68 + Math.floor(hash3(i, 4, 12) * 8);
    const t = topAt(x, z);
    if (t < 0) continue;
    place(x, t - 2, z, B.TREASURE);
    glow(x, t - 1.5, z, 0xffd05a, 2.2);
  }
}

// ---------------------------------------------------------------- village zone

export function buildVillage({ place, hash3, B, topAt, glow }) {
  // cosmic trees: cyan, magenta and violet crowns
  const trees = [
    [37, 57, 'CYAN_LEAVES', 4], [42, 52, 'MAGENTA_LEAVES', 3], [55, 63, 'CYAN_LEAVES', 4],
    [59, 66, 'MAGENTA_LEAVES', 3], [36, 67, 'CYAN_LEAVES', 4], [52, 68, 'LEAVES', 4],
    [34, 60, 'MAGENTA_LEAVES', 3], [58, 54, 'CYAN_LEAVES', 3], [45, 68, 'MAGENTA_LEAVES', 3],
    [50, 51, 'CYAN_LEAVES', 4], [39, 64, 'LEAVES', 3], [56, 69, 'CYAN_LEAVES', 4],
  ];
  for (const [x, z, leaf, trunk] of trees) tree(place, B, hash3, topAt, x, z, trunk, leaf);

  // giant mushrooms
  mushroom(place, B, topAt, 40, 61, 4, 3);
  mushroom(place, B, topAt, 57, 60, 3, 2);
  mushroom(place, B, topAt, 36, 54, 5, 3);
  mushroom(place, B, topAt, 44, 70, 3, 3);

  // houses around the villagers' homes (Pip/Maro/Sella/Nilo live between them)
  house(place, B, topAt, 41, 57, 5, 4, 3, 'WOOD', 'MAGENTA_LEAVES', 'LANTERN');
  house(place, B, topAt, 53, 55, 4, 5, 3, 'WOOD', 'CYAN_LEAVES', 'LANTERN');
  house(place, B, topAt, 43, 66, 5, 4, 3, 'WOOD', 'CYAN_LEAVES', 'GLASS');
  house(place, B, topAt, 57, 64, 4, 4, 3, 'WOOD', 'MAGENTA_LEAVES', 'LANTERN');

  // windmill tower, blades are an animated prop in buildProps()
  const wx = 58, wz = 57;
  const wt = topAt(wx, wz);
  if (wt >= 0) {
    for (let y = 1; y <= 7; y++) {
      const r = y < 3 ? 2 : y < 6 ? 1 : 0;
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++) {
          const edge = Math.abs(dx) === r || Math.abs(dz) === r || r === 0;
          if (!edge) continue;
          place(wx + dx, wt + y, wz + dz, y === 7 ? B.CYAN_LEAVES : B.WOOD);
        }
    }
    place(wx, wt + 8, wz, B.NEON_CYAN);
    glow(wx, wt + 8.4, wz, 0x54f0ff, 3);
  }

  // farm plots south of the houses: dirt beds, water channels, bright crops
  for (let gx = 42; gx <= 50; gx += 4) {
    for (let gz = 56; gz <= 62; gz += 3) {
      for (let dx = 0; dx < 3; dx++)
        for (let dz = 0; dz < 3; dz++) {
          const x = gx + dx, z = gz + dz;
          const t = topAt(x, z);
          if (t < 0) continue;
          place(x, t + 1, z, B.DIRT);
          const crop = hash3(x, 3, z) > 0.5 ? B.LEAVES : B.MAGENTA_LEAVES;
          if ((dx + dz) % 2 === 0) place(x, t + 2, z, crop);
        }
      // water channel between beds
      const t = topAt(gx + 3, gz + 1);
      if (t >= 0) place(gx + 3, t + 1, gz + 1, B.WATER);
    }
  }

  // a short wooden fence marking the north lane
  for (let x = 44; x <= 52; x += 2) {
    const t = topAt(x, 50);
    if (t < 0) continue;
    place(x, t + 1, 50, B.WOOD);
    place(x, t + 2, 50, B.WOOD);
  }

  // lantern posts along the lane, each with a warm halo
  for (const [x, z] of [[44, 58], [51, 58], [46, 65], [55, 62]]) {
    const t = topAt(x, z);
    if (t < 0) continue;
    place(x, t + 1, z, B.WOOD);
    place(x, t + 2, z, B.LANTERN);
    glow(x, t + 2.5, z, 0xffc46a, 3.2);
  }
}

// ---------------------------------------------------------------- cave cutaway

// A stepped mine cut into the island's south rim. Each terrace is 4 blocks lower,
// open to the void on the +z side, so the whole layered dungeon is visible at once.
export const CAVE = { x0: 42, x1: 54, z0: 67, z1: 79 };

export function buildCaveCutaway({ place, hash3, B, topAt, glow }) {
  const { x0, x1 } = CAVE;
  const terraces = [
    { z0: 75, z1: 79, floor: 46 },
    { z0: 71, z1: 74, floor: 42 },
    { z0: 67, z1: 70, floor: 38 },
  ];
  // clear the rim above every terrace, then lay each floor
  for (const tr of terraces) {
    for (let x = x0; x <= x1; x++)
      for (let z = tr.z0; z <= tr.z1; z++) {
        for (let y = tr.floor + 1; y < 62; y++) place(x, y, z, B.AIR);
        place(x, tr.floor, z, B.STONE);
      }
  }

  // side walls: stone and wooden supports framing the open rooms
  for (let x = x0; x <= x1; x++) {
    for (let y = 39; y <= 46; y++) {
      if (x === x0 || x === x1) {
        place(x, y, 78, B.STONE);
        place(x, y, 74, B.STONE);
      }
    }
  }
  // warm mine lanterns on the support posts, so the cutaway reads as a worked mine
  for (const [x, y, z] of [[43, 45, 77], [53, 44, 72], [44, 41, 68], [52, 40, 69], [43, 44, 74]]) {
    place(x, y, z, B.LANTERN);
    glow(x, y + 0.5, z, 0xffc46a, 3.4);
  }

  for (let z = 67; z <= 79; z += 3) {
    for (const x of [43, 48, 53]) {
      const tr = z >= 75 ? 46 : z >= 71 ? 42 : 38;
      for (let y = tr + 1; y <= tr + 3; y++) place(x, y, z, B.SUPPORT);
      place(x - 1, tr + 3, z, B.SUPPORT);
      place(x + 1, tr + 3, z, B.SUPPORT);
    }
  }

  // rails along the lowest terrace, with a minecart prop that rides them
  const railZ = 68;
  for (let x = 44; x <= 52; x++) {
    place(x, 39, railZ, B.RAIL);
    if (x % 2 === 0) place(x, 40, railZ, B.SUPPORT);
  }

  // neon crystal seams on the walls and floors
  const neon = [[43, 42, 76], [53, 44, 72], [43, 38, 69], [52, 39, 68], [47, 47, 77],
    [44, 43, 73], [50, 39, 67], [53, 40, 68]];
  for (const [x, y, z] of neon) {
    const up = hash3(x, y, z) > 0.5 ? 1 : 0;
    place(x, y, z, up ? B.NEON_PINK : B.NEON_CYAN);
    place(x, y + 1, z, up ? B.NEON_CYAN : B.NEON_PINK);
    glow(x, y + 1.2, z, up ? 0xff54c8 : 0x54f0ff, 4);
  }
  // pink and cyan pockets deeper in the rock
  for (let i = 0; i < 14; i++) {
    const x = 44 + Math.floor(hash3(i, 3, 7) * 10);
    const z = 67 + Math.floor(hash3(i, 7, 2) * 10);
    const y = 40 + Math.floor(hash3(i, 5, 5) * 6);
    place(x, y, z, hash3(i, 1, 1) > 0.5 ? B.NEON_PINK : B.NEON_CYAN);
    if (i % 3 === 0) glow(x, y + 0.6, z, hash3(i, 1, 1) > 0.5 ? 0xff54c8 : 0x54f0ff, 2.6);
  }

  // treasure room at the far end of the bottom terrace
  for (let x = 45; x <= 49; x++)
    for (let z = 67; z <= 68; z++) {
      place(x, 39, z, B.TREASURE);
      place(x, 40, z, B.TREASURE);
    }
  for (let dx = -1; dx <= 1; dx++) {
    place(47 + dx, 41, 67, B.NEON_PINK);
    place(47 + dx, 42, 67, B.NEON_PINK);
  }
  glow(47, 40.5, 67.5, 0xffd05a, 7);
  glow(47, 42, 67.2, 0xff54c8, 5);

  // lava pocket under the bottom terrace, behind a glass window
  for (let x = 50; x <= 52; x++)
    for (let z = 68; z <= 70; z++) {
      place(x, 38, z, B.LAVA);
      place(x, 39, z, B.LAVA);
      glow(x, 39.4, z, 0xff7a1e, 4);
    }
  for (let x = 50; x <= 52; x++) place(x, 40, 71, B.GLASS);

  // a few crystal ore veins inside the cutaway, so mining below is worthwhile
  for (let i = 0; i < 18; i++) {
    const x = 43 + Math.floor(hash3(i, 2, 9) * 11);
    const z = 67 + Math.floor(hash3(i, 9, 2) * 11);
    const y = 38 + Math.floor(hash3(i, 4, 4) * 8);
    place(x, y, z, B.CRYSTAL_ORE);
  }
}

// ---------------------------------------------------------------- floating isles

export const FLOATING = [
  { x: 27, z: 59, y: 106, r: 7, kind: 'cyan' },
  { x: 48, z: 72, y: 112, r: 8, kind: 'village' },
  { x: 66, z: 49, y: 100, r: 6, kind: 'ice' },
  { x: 37, z: 33, y: 116, r: 6, kind: 'volcanic' },
  { x: 60, z: 30, y: 122, r: 5, kind: 'park' },
];

export function buildFloatingIsles({ place, hash3, B, glow }) {
  for (const isle of FLOATING) {
    const { x: cx, z: cz, y, r, kind } = isle;
    for (let dx = -r; dx <= r; dx++)
      for (let dz = -r; dz <= r; dz++) {
        const d = Math.hypot(dx, dz);
        if (d > r) continue;
        const dome = Math.sqrt(Math.max(0, 1 - (d / r) ** 2));
        const top = y + Math.round(dome * 1.6);
        const depth = 2 + Math.round(dome * 4);
        for (let k = 0; k <= depth; k++) {
          let ty = 'STONE';
          if (k === 0) ty = kind === 'ice' ? 'SNOW' : kind === 'volcanic' ? 'EMBER' : 'GRASS';
          else if (k === 1) ty = kind === 'ice' ? 'SNOW' : kind === 'volcanic' ? 'OBSIDIAN' : 'DIRT';
          place(cx + dx, top - k, cz + dz, B[ty]);
        }
      }

    // a little something on top: tree, dome, antenna or dish
    if (kind === 'cyan') {
      tree(place, B, hash3, (x, z) => (Math.hypot(x - cx, z - cz) <= r ? y + 1 : -1), cx, cz, 3, 'CYAN_LEAVES');
      glow(cx, y + 4, cz, 0x54f0ff, 3);
    } else if (kind === 'village') {
      mushroom(place, B, (x, z) => (Math.hypot(x - cx, z - cz) <= r ? y + 1 : -1), cx - 2, cz, 3, 2);
      house(place, B, (x, z) => (Math.hypot(x - cx, z - cz) <= r ? y + 1 : -1), cx + 1, cz - 2, 3, 3, 2, 'WOOD', 'CYAN_LEAVES', 'LANTERN');
      // glass dome over the little house
      for (let dx = -4; dx <= 4; dx++)
        for (let dz = -4; dz <= 4; dz++)
          for (let dy = 0; dy <= 4; dy++) {
            const dd = Math.hypot(dx, dz, dy);
            if (Math.abs(dd - 4.4) < 0.75 && dy >= 0) place(cx + 1 + dx, y + 2 + dy, cz - 1 + dz, B.GLASS);
          }
    } else if (kind === 'ice') {
      for (let i = 0; i < 3; i++) {
        place(cx + i - 1, y + 1, cz, B.NEON_CYAN);
        place(cx + i - 1, y + 2, cz, B.ICE);
      }
      glow(cx, y + 2.2, cz, 0x54f0ff, 4);
    } else if (kind === 'volcanic') {
      for (let i = 1; i <= 4; i++) place(cx, y + i, cz, B.OBSIDIAN);
      place(cx, y + 5, cz, B.LAVA);
      glow(cx, y + 5.4, cz, 0xff7a1e, 4.5);
    } else {
      // park: a satellite dish on a mast
      for (let i = 1; i <= 6; i++) place(cx, y + i, cz, B.OBSIDIAN);
      for (let dx = -2; dx <= 2; dx++)
        for (let dz = -2; dz <= 2; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > 2.3) continue;
          if (d < 1.1) continue;
          place(cx + dx, y + 7, cz + dz, B.SNOW);
          place(cx + dx, y + 8, cz + dz, B.STONE);
        }
      place(cx, y + 7, cz, B.NEON_PINK);
      glow(cx, y + 7.6, cz, 0xff54c8, 2.6);
    }
  }

  // cloud bridges between three of the isles
  const bridges = [
    [FLOATING[0], FLOATING[1]],
    [FLOATING[1], FLOATING[2]],
    [FLOATING[3], FLOATING[4]],
  ];
  for (const [a, b] of bridges) {
    const steps = Math.round(Math.hypot(b.x - a.x, b.z - a.z));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = Math.round(a.x + (b.x - a.x) * t);
      const z = Math.round(a.z + (b.z - a.z) * t);
      const y = Math.round(a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * 1.5);
      for (let w = -1; w <= 1; w++) place(x, y, z + w, B.CLOUD);
      if (i % 4 === 0) place(x, y - 1, z, B.NEON_CYAN);
    }
  }
}

// ---------------------------------------------------------------- glass domes

// Built after the mirror pass: the domes are hollow glass shells sitting on the
// surface. One big dome over the volcano, one biodome on the mesa.
export function buildDomes({ place, B }) {
  const domes = [
    { cx: 30, cz: 35, base: 50, r: 16, skip: 0.16 },
    { cx: 65, cz: 65, base: 53, r: 6.5, skip: 0.05 },
    { cx: 48, cz: 72, base: 50, r: 5.5, skip: 0.05 },
  ];
  for (const dm of domes) {
    const r = dm.r;
    for (let dx = -r; dx <= r; dx++)
      for (let dz = -r; dz <= r; dz++)
        for (let dy = 0; dy <= r; dy++) {
          const d = Math.hypot(dx, dz, dy);
          if (Math.abs(d - r) > 0.85) continue;
          if (dy < 0) continue;
          // lattice: thin ribs keep the glass shell from reading as a solid ball
          const rib = Math.abs(Math.sin(Math.atan2(dz, dx) * 6)) < 0.22 || dy % 4 === 0;
          if (!rib && ((dx * 31 + dz * 17 + dy * 7) & 7) === 0) continue;
          place(dm.cx + dx, dm.base + dy, dm.cz + dz, B.GLASS);
        }
    // a stone plinth ring at the base
    for (let i = 0; i < 56; i++) {
      const a = (i / 56) * Math.PI * 2;
      const x = Math.round(dm.cx + Math.cos(a) * r);
      const z = Math.round(dm.cz + Math.sin(a) * r);
      place(x, dm.base, z, B.STONE);
      if (i % 6 === 0) place(x, dm.base + 1, z, B.NEON_CYAN);
    }
  }
}

// ---------------------------------------------------------------- Ember Highlands (r3, kept)

export const EMBER = { cx: 79, cz: 73, r: 10, y: 141 };
export const EMBER_CRYSTAL = { x: 84, z: 68, y: 149.4 };
export const CRYSTAL_NEST = { x: 71, z: 82, y: 148 };
export const PAD = { x: 71, z: 66, y: 140 };
export const PAD_TARGET = { x: 81, z: 76, y: 140 };

export function buildEmberHighlands({ place, hash3, B }) {
  const { cx, cz, r, y } = EMBER;

  for (let x = 0; x < 96; x++) {
    for (let z = 0; z < 96; z++) {
      const dx = x - cx, dz = z - cz;
      const d = Math.hypot(dx, dz);
      if (d > r) continue;
      const t = d / r;
      const dome = Math.sqrt(Math.max(0, 1 - t * t));
      const under = y + Math.round((1 - dome) * 1.4);
      const depth = 3 + Math.round(dome * 9);

      for (let k = 0; k <= depth; k++) {
        const by = under + k;
        let type = B.STONE;
        if (k === 0) type = B.EMBER;
        else if (k <= 2) type = B.EMBER;
        else if (k <= 5 && hash3(x * 3 + 1, by, z * 3 + 7) > 0.86) type = B.EMBER;

        const seam = hash3(x >> 1, by >> 1, z >> 1);
        const deep = k > 4 ? 0.02 : 0;
        if (k > 1 && seam > 0.947 - deep) type = B.CRYSTAL_ORE;
        else if (k > 1 && seam > 0.815) type = B.COAL;
        place(x, by, z, type);
      }
    }
  }

  const px = EMBER_CRYSTAL.x, pz = EMBER_CRYSTAL.z, py = Math.floor(EMBER_CRYSTAL.y);
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dz = -1; dz <= 1; dz++)
        place(px + dx, py + dy, pz + dz, B.AIR);
  place(px, py - 2, pz, B.EMBER);
  for (let dz = 1; dz <= 4; dz++) {
    place(px, py, pz + dz, B.AIR);
    place(px, py + 1, pz + dz, B.AIR);
  }

  const nest = CRYSTAL_NEST;
  for (let dx = -2; dx <= 2; dx++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dz = -1; dz <= 1; dz++) {
        const nx = nest.x + dx, ny = nest.y + dy, nz = nest.z + dz;
        if (Math.abs(dx) === 2 || Math.abs(dy) === 1 || Math.abs(dz) === 1) {
          if (hash3(nx, ny, nz) > 0.12) place(nx, ny, nz, B.CRYSTAL_ORE);
        } else {
          place(nx, ny, nz, B.AIR);
        }
      }
  for (let dy = 0; dy <= 1; dy++) place(nest.x, nest.y + dy, nest.z + 1, B.AIR);
  place(nest.x + 1, nest.y, nest.z, B.CRYSTAL_ORE);

  for (let i = 0; i < 26; i++) {
    const a = -2.2 + i * 0.09;
    const sx = Math.round(cx + Math.cos(a) * (r + 1.5));
    const sz = Math.round(cz + Math.sin(a) * (r + 1.5));
    for (let k = 0; k < 2; k++) {
      if (hash3(sx, y - 1 - k, sz) > 0.18) place(sx, y - 1 - k, sz, B.CLOUD);
      place(sx, y - 3 - k, sz, B.CLOUD);
    }
  }

  const fromX = 68, fromZ = 64;
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const bx = Math.round(fromX + (73 - fromX) * t);
    const bz = Math.round(fromZ + (69 - fromZ) * t);
    for (let w = -1; w <= 1; w++) {
      place(bx, y, bz + w, B.CLOUD);
      place(bx, y + 1, bz + w, B.CLOUD);
    }
  }

  place(PAD.x, PAD.y, PAD.z, B.PAD);
  place(PAD.x + 1, PAD.y, PAD.z, B.PAD);
  place(PAD.x, PAD.y, PAD.z + 1, B.PAD);
  place(PAD.x + 1, PAD.y, PAD.z + 1, B.PAD);
  place(PAD.x - 1, PAD.y, PAD.z, B.EMBER);
  place(PAD.x, PAD.y, PAD.z - 1, B.EMBER);
}

export const ARENA = { x: 76, z: 73, y: 139.6 };
export const ALTAR = { x: 76, z: 66, y: 141 };

// ---------------------------------------------------------------- animated props

// A windmill's blades and a minecart riding the lowest rail. Built as normal
// meshes so they can move independently of the chunked voxel world.
export function buildProps(scene, groundTop) {
  const THREE = window.THREE;
  const group = new THREE.Group();
  group.name = 'r4-props';
  scene.add(group);

  // ---- windmill blades
  const wx = 58, wz = 57;
  const wt = groundTop(wx, wz);
  const hubY = (wt < 0 ? 57 : wt + 5) + 0.5;
  const hub = new THREE.Group();
  hub.position.set(wx + 0.5, hubY, wz + 0.5);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 3.6, 0.9),
      new THREE.MeshBasicMaterial({ color: 0xe8f4ff }),
    );
    blade.position.y = 1.9;
    const arm = new THREE.Group();
    arm.add(blade);
    arm.rotation.z = (i / 4) * Math.PI * 2;
    hub.add(arm);
  }
  const hubCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.7, 0.7),
    new THREE.MeshBasicMaterial({ color: 0x8a5f39 }),
  );
  hub.add(hubCap);
  group.add(hub);

  // ---- mine cart on the lowest rail
  const cart = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.55, 0.7),
    new THREE.MeshBasicMaterial({ color: 0x6c7482 }),
  );
  body.position.y = 0.42;
  const load = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.3, 0.5),
    new THREE.MeshBasicMaterial({ color: 0x3a2f2a }),
  );
  load.position.y = 0.75;
  const wheelMat = new THREE.MeshBasicMaterial({ color: 0x24242c });
  const wheels = [];
  for (const [dx, dz] of [[-0.34, -0.3], [0.34, -0.3], [-0.34, 0.3], [0.34, 0.3]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 8), wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(dx, 0.17, dz);
    cart.add(w);
    wheels.push(w);
  }
  cart.add(body, load);
  cart.position.set(44.5, 39.2, 66.5);
  group.add(cart);

  // ---- volcano smoke puffs
  const smokeTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    grad.addColorStop(0, 'rgba(200,190,200,0.55)');
    grad.addColorStop(1, 'rgba(90,80,100,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const puffs = [];
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: smokeTex, transparent: true, opacity: 0.5,
      blending: THREE.NormalBlending, depthWrite: false,
    }));
    s.position.set(30.5 + (Math.random() - 0.5) * 2, 60 + Math.random() * 9, 35.5 + (Math.random() - 0.5) * 2);
    s.scale.set(4 + Math.random() * 2, 4 + Math.random() * 2, 1);
    s.userData = { phase: Math.random() * 9, speed: 0.35 + Math.random() * 0.3 };
    group.add(s);
    puffs.push(s);
  }

  return {
    update(dt, t) {
      hub.rotation.z += dt * 0.9;
      const span = 8;
      const k = (t * 1.4) % span;
      cart.position.x = 44 + (k < span / 2 ? k : span - k) * 1.1;
      for (const w of wheels) w.rotation.x += dt * 3.4;
      for (const s of puffs) {
        s.userData.phase += dt * s.userData.speed;
        const life = (t * s.userData.speed + s.userData.phase) % 1;
        s.position.y = 59 + life * 22;
        s.position.x = 30.5 + Math.sin(t * 0.5 + s.userData.phase) * 1.4;
        s.position.z = 35.5 + Math.cos(t * 0.4 + s.userData.phase) * 1.4;
        s.material.opacity = 0.45 * (1 - life);
        s.scale.setScalar(3.5 + life * 5);
      }
    },
  };
}
