/**
 * Minecraft block definitions with real dimensions and orientations.
 * Used by the voxelizer to pick optimal block combinations per column.
 */

/** @enum {string} */
export const BlockType = /** @type {const} */ ({
  FULL: 'full',
  SLAB: 'slab',
  STAIR: 'stair',
  TRAPDOOR: 'trapdoor',
});

/** @enum {string} */
export const Placement = /** @type {const} */ ({
  TOP: 'top',
  BOTTOM: 'bottom',
  NONE: 'none',
});

/** @enum {string} */
export const Facing = /** @type {const} */ ({
  NORTH: 'north',
  SOUTH: 'south',
  EAST: 'east',
  WEST: 'west',
  NONE: 'none',
});

/**
 * @typedef {Object} BlockDefinition
 * @property {string} type
 * @property {number} height - walkable height contribution
 * @property {boolean} hasPlacement - whether block has top/bottom placement
 * @property {boolean} hasFacing - whether block has a facing direction
 */

/** @type {Record<string, BlockDefinition>} */
export const BLOCK_DEFS = {
  [BlockType.FULL]: {
    type: BlockType.FULL,
    height: 1.0,
    hasPlacement: false,
    hasFacing: false,
  },
  [BlockType.SLAB]: {
    type: BlockType.SLAB,
    height: 0.5,
    hasPlacement: true,
    hasFacing: false,
  },
  [BlockType.STAIR]: {
    type: BlockType.STAIR,
    height: 0.5,
    hasPlacement: true,
    hasFacing: true,
  },
  [BlockType.TRAPDOOR]: {
    type: BlockType.TRAPDOOR,
    // 💡 INSIGHT: trapdoor in MC is exactly 3/16 of a block = 0.1875, not 0.2 as commonly approximated
    height: 0.1875,
    hasPlacement: true,
    hasFacing: true,
  },
};

/** Returns the list of enabled block definitions based on user palette selection. */
export function getEnabledBlocks(palette) {
  const enabled = [];
  if (palette.full) enabled.push(BLOCK_DEFS[BlockType.FULL]);
  if (palette.slab) enabled.push(BLOCK_DEFS[BlockType.SLAB]);
  if (palette.stair) enabled.push(BLOCK_DEFS[BlockType.STAIR]);
  if (palette.trapdoor) enabled.push(BLOCK_DEFS[BlockType.TRAPDOOR]);
  return enabled;
}

/**
 * Returns all valid block stack combinations up to a max height.
 * Each combo is a stack of blocks with a total walkable height.
 *
 * // 💡 INSIGHT: limiting stack depth to 3 blocks keeps the combo space tractable (~100 combos max)
 * // while covering all practical MC bridge heights — a 4-deep stack would be redundant since
 * // full+full+slab already reaches 2.5 which exceeds the max step constraint of 1.0/column.
 */
export function enumerateBlockCombinations(enabledBlocks, maxHeight) {
  const combos = [];
  const MAX_STACK_DEPTH = 3;

  /**
   * Recursively builds block stacks up to maxHeight.
   * @param {Array<{type: string, height: number}>} stack
   * @param {number} currentHeight
   */
  function recurse(stack, currentHeight) {
    if (stack.length > 0) {
      combos.push({
        blocks: stack.map(b => ({ type: b.type, placement: Placement.BOTTOM })),
        totalHeight: round(currentHeight),
      });
    }
    if (stack.length >= MAX_STACK_DEPTH) return;

    for (const block of enabledBlocks) {
      const nextHeight = currentHeight + block.height;
      if (nextHeight > maxHeight + 0.001) continue;
      recurse([...stack, block], nextHeight);
    }
  }

  recurse([], 0);

  // Deduplicate combos with identical totalHeight and block composition
  const seen = new Set();
  const unique = [];
  for (const combo of combos) {
    const key = combo.totalHeight.toFixed(4) + '|' + combo.blocks.map(b => b.type).join(',');
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(combo);
    }
  }

  return unique;
}

/** Rounds to 4 decimal places to avoid floating point drift. */
function round(n) {
  return Math.round(n * 10000) / 10000;
}
