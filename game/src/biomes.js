// UPFALL biomes: the Ember Highlands, a third island hanging off the far side of the sky
// island. It is built from its own rock — emberstone crust, coal seams, a rare crystal
// seam, and solid cloud slabs that make the approach bridge — and it hides one sky crystal
// in a pocket inside the rock.
//
// world.js owns the voxel array, so this module is handed a small builder API instead of
// importing it: that keeps the dependency one-way (world -> biomes) and avoids a cycle.

export const EMBER = {
  cx: 79,
  cz: 73,
  r: 10,
  y: 141,          // underside of the island: with gravity flipped this is the floor
};

// The crystal inside the rock. The pocket around it is carved by buildEmberHighlands().
export const EMBER_CRYSTAL = { x: 84, z: 68, y: 149.4 };

// A decorative crystal seam (no sky crystal) on the opposite side of the Highlands.
export const CRYSTAL_NEST = { x: 71, z: 82, y: 148 };

// Gust pad on the sky island's north-east rim, and the point it throws you toward.
export const PAD = { x: 71, z: 66, y: 140 };
export const PAD_TARGET = { x: 81, z: 76, y: 140 };

function inEmber(dx, dz, r) {
  return Math.hypot(dx, dz) <= r;
}

export function buildEmberHighlands({ place, hash3, B }) {
  const { cx, cz, r, y } = EMBER;

  for (let x = 0; x < 96; x++) {
    for (let z = 0; z < 96; z++) {
      const dx = x - cx, dz = z - cz;
      const d = Math.hypot(dx, dz);
      if (d > r) continue;
      const t = d / r;
      const dome = Math.sqrt(Math.max(0, 1 - t * t));
      // the underside is a shallow bowl so the island reads as a hanging rock, the body
      // above it is thickest at the centre
      const under = y + Math.round((1 - dome) * 1.4);
      const depth = 3 + Math.round(dome * 9);

      for (let k = 0; k <= depth; k++) {
        const by = under + k;
        let type = B.STONE;
        if (k === 0) type = B.EMBER;
        else if (k <= 2) type = B.EMBER;
        else if (k <= 5 && hash3(x * 3 + 1, by, z * 3 + 7) > 0.86) type = B.EMBER;

        // Ore is a little denser and crystal reads more often the deeper it sits, so the
        // lower half of the Highlands is worth digging into instead of just skimming.
        const seam = hash3(x >> 1, by >> 1, z >> 1);
        const deep = k > 4 ? 0.02 : 0;
        if (k > 1 && seam > 0.947 - deep) type = B.CRYSTAL_ORE;
        else if (k > 1 && seam > 0.815) type = B.COAL;
        place(x, by, z, type);
      }
    }
  }

  // ---- the crystal pocket: a 3x3x3 hollow with a mouth facing the bridge, so the last
  // crystal is visible from outside but has to be mined out.
  const px = EMBER_CRYSTAL.x, pz = EMBER_CRYSTAL.z, py = Math.floor(EMBER_CRYSTAL.y);
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dz = -1; dz <= 1; dz++)
        place(px + dx, py + dy, pz + dz, B.AIR);
  place(px, py - 2, pz, B.EMBER);
  // mouth: a short tunnel out to the near rim
  for (let dz = 1; dz <= 4; dz++) {
    place(px, py, pz + dz, B.AIR);
    place(px, py + 1, pz + dz, B.AIR);
  }

  // ---- crystal nest: a second, smaller seam hollowed into the north-west fan of the
  // island. Unlike the pocket it holds no sky crystal — it is just a rich crystal wall,
  // a place to mine without walking the whole Highlands.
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
  // a short mouth so the nest is findable from the underside
  for (let dy = 0; dy <= 1; dy++) place(nest.x, nest.y + dy, nest.z + 1, B.AIR);
  place(nest.x + 1, nest.y, nest.z, B.CRYSTAL_ORE);

  // ---- solid cloud slabs: a broad landing shelf on the near side of the island
  for (let i = 0; i < 26; i++) {
    const a = -2.2 + i * 0.09;
    const sx = Math.round(cx + Math.cos(a) * (r + 1.5));
    const sz = Math.round(cz + Math.sin(a) * (r + 1.5));
    for (let k = 0; k < 2; k++) {
      if (hash3(sx, y - 1 - k, sz) > 0.18) place(sx, y - 1 - k, sz, B.CLOUD);
      place(sx, y - 3 - k, sz, B.CLOUD);
    }
  }

  // ---- the bridge from the sky island: cloud slabs stepping out from the rim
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

  // ---- the gust pad on the sky rim: a wide amber pad, so it reads as a launch pad
  // from under the cloud shelf and from the Ember side of the gap.
  place(PAD.x, PAD.y, PAD.z, B.PAD);
  place(PAD.x + 1, PAD.y, PAD.z, B.PAD);
  place(PAD.x, PAD.y, PAD.z + 1, B.PAD);
  place(PAD.x + 1, PAD.y, PAD.z + 1, B.PAD);
  // emberstone beacons either side of the pad make it findable from the sky island
  place(PAD.x - 1, PAD.y, PAD.z, B.EMBER);
  place(PAD.x, PAD.y, PAD.z - 1, B.EMBER);
}

// The boss arena: a raised ember plateau at the far end of the island, with an altar and
// room to circle. world.js reads this to place the altar and the Void Lord.
export const ARENA = { x: 76, z: 73, y: 139.6 };
export const ALTAR = { x: 76, z: 66, y: 141 };
