/**
 * Voxelizer: converts continuous curve profiles into discrete Minecraft blocks.
 * Uses dynamic programming to find optimal block combinations per column
 * with the constraint that adjacent columns differ by at most 1.0 walkable height.
 */

import { BlockType, Facing, Placement, getEnabledBlocks, enumerateBlockCombinations } from './block-definitions.js';

/**
 * @typedef {Object} VoxelBlock
 * @property {number} x - Minecraft world X
 * @property {number} y - Minecraft world Y
 * @property {number} z - Minecraft world Z
 * @property {string} blockType - one of BlockType values
 * @property {string} placement - 'top' | 'bottom' | 'none'
 * @property {string} facing - one of Facing values or 'none'
 */

/**
 * @typedef {Object} ColumnSolution
 * @property {VoxelBlock[]} blocks
 * @property {number} walkableHeight - effective top-of-surface Y
 * @property {number} error - absolute difference from target height
 * @property {number} alongIndex - column index along bridge axis
 */

/**
 * @typedef {Object} VoxelizeResult
 * @property {VoxelBlock[]} blocks - all blocks in the bridge
 * @property {ColumnSolution[]} columns - per-column solutions
 * @property {number} totalError - sum of all column errors
 */

/** Main entry: voxelizes a bridge given its profile and footprint. */
export function voxelizeBridge(params) {
  const { profile, footprint, axis, palette, curveType, archProfile } = params;
  const enabledBlocks = getEnabledBlocks(palette);
  const combos = enumerateBlockCombinations(enabledBlocks, 3.0);

  if (combos.length === 0) {
    return { blocks: [], columns: [], totalError: 0 };
  }

  // Group footprint cells by their along-axis column index
  const numColumns = profile.length;
  const columnCells = groupCellsByColumn(footprint, numColumns, axis.span);

  // Build target heights array from profile
  const targetHeights = profile.map(y => y);

  // Run DP solver to find optimal block stacks per column
  const columnSolutions = solveColumnsDP(targetHeights, combos);

  // Assign block orientations based on slope direction
  assignBlockOrientations(columnSolutions, profile, axis.angle);

  // Expand column solutions into world-positioned blocks
  let allBlocks = expandColumnsToBlocks(columnSolutions, columnCells, axis);

  // For concave bridges, also generate the arch supports
  if (curveType === 'concave' && archProfile) {
    const archBlocks = generateArchSupports(profile, archProfile, columnCells, axis, numColumns);
    allBlocks = allBlocks.concat(archBlocks);
  }

  // Widen diagonal edges to prevent walkable gaps
  allBlocks = widenDiagonalEdges(allBlocks, axis);

  const totalError = columnSolutions.reduce((sum, c) => sum + c.error, 0);
  return { blocks: allBlocks, columns: columnSolutions, totalError };
}

/** Groups footprint cells into column buckets based on their along-axis position. */
function groupCellsByColumn(footprint, numColumns, span) {
  const columns = Array.from({ length: numColumns }, () => []);
  for (const cell of footprint) {
    // Map along-axis position to column index
    const t = Math.max(0, Math.min(span, cell.along)) / span;
    const colIdx = Math.min(numColumns - 1, Math.floor(t * numColumns));
    columns[colIdx].push(cell);
  }
  return columns;
}

/**
 * DP solver: finds the optimal block combination for each column along the bridge.
 * Minimizes total height error while constraining adjacent column height difference <= 1.0.
 *
 * // 💡 INSIGHT: the DP state space is (column_index, combo_index). For each column we try
 * // every combo and keep only the one minimizing cumulative error given the previous column's
 * // chosen height. With ~100 combos and ~50 columns this is ~5000 states — trivial.
 */
export function solveColumnsDP(targetHeights, combos) {
  const n = targetHeights.length;
  if (n === 0) return [];

  // dp[i][j] = min cumulative error when column i uses combo j
  const dp = Array.from({ length: n }, () => new Float64Array(combos.length).fill(Infinity));
  const parent = Array.from({ length: n }, () => new Int32Array(combos.length).fill(-1));

  // First column: no predecessor constraint
  for (let j = 0; j < combos.length; j++) {
    const baseY = Math.floor(targetHeights[0]);
    const walkH = baseY + combos[j].totalHeight;
    dp[0][j] = Math.abs(walkH - targetHeights[0]);
  }

  // Fill DP table
  for (let i = 1; i < n; i++) {
    for (let j = 0; j < combos.length; j++) {
      const baseY = Math.floor(targetHeights[i]);
      const walkH = baseY + combos[j].totalHeight;
      const error = Math.abs(walkH - targetHeights[i]);

      for (let k = 0; k < combos.length; k++) {
        if (dp[i - 1][k] === Infinity) continue;
        const prevBaseY = Math.floor(targetHeights[i - 1]);
        const prevWalkH = prevBaseY + combos[k].totalHeight;
        // Adjacency constraint: walkable height difference <= 1.0
        if (Math.abs(walkH - prevWalkH) > 1.0 + 0.001) continue;
        const cost = dp[i - 1][k] + error;
        if (cost < dp[i][j]) {
          dp[i][j] = cost;
          parent[i][j] = k;
        }
      }
    }
  }

  // Find best final column combo
  let bestLast = 0;
  for (let j = 1; j < combos.length; j++) {
    if (dp[n - 1][j] < dp[n - 1][bestLast]) bestLast = j;
  }

  // No valid solution: DP couldn't satisfy adjacency constraints for any path
  if (dp[n - 1][bestLast] === Infinity) {
    return [];
  }

  // Backtrack to reconstruct solution
  const chosen = new Array(n);
  chosen[n - 1] = bestLast;
  for (let i = n - 2; i >= 0; i--) {
    chosen[i] = parent[i + 1][chosen[i + 1]];
  }

  // Build column solutions
  const solutions = [];
  for (let i = 0; i < n; i++) {
    const combo = combos[chosen[i]];
    const baseY = Math.floor(targetHeights[i]);
    const walkableHeight = baseY + combo.totalHeight;
    solutions.push({
      blocks: combo.blocks.map(b => ({ ...b })),
      walkableHeight,
      error: Math.abs(walkableHeight - targetHeights[i]),
      alongIndex: i,
      baseY,
    });
  }

  return solutions;
}

/** Assigns correct block orientation based on the local slope direction. */
export function assignBlockOrientations(columns, profile, bridgeAngle) {
  const cosA = Math.cos(bridgeAngle);
  const sinA = Math.sin(bridgeAngle);

  for (let i = 0; i < columns.length; i++) {
    // Determine local slope direction
    let ascending = true;
    if (i < columns.length - 1) {
      ascending = profile[i + 1] >= profile[i];
    } else if (i > 0) {
      ascending = profile[i] >= profile[i - 1];
    }

    // Determine facing based on bridge angle and slope direction
    const facing = computeFacing(bridgeAngle, ascending);

    for (const block of columns[i].blocks) {
      if (block.type === BlockType.SLAB || block.type === BlockType.STAIR || block.type === BlockType.TRAPDOOR) {
        // Ascending → bottom placement, descending → top placement for topmost block
        block.placement = ascending ? Placement.BOTTOM : Placement.TOP;
      } else {
        block.placement = Placement.NONE;
      }

      if (block.type === BlockType.STAIR || block.type === BlockType.TRAPDOOR) {
        block.facing = facing;
      } else {
        block.facing = Facing.NONE;
      }
    }
  }
}

/** Computes the MC facing direction from bridge angle and slope direction. */
function computeFacing(bridgeAngle, ascending) {
  // Normalize angle to [0, 2π)
  let angle = bridgeAngle % (2 * Math.PI);
  if (angle < 0) angle += 2 * Math.PI;
  if (!ascending) angle = (angle + Math.PI) % (2 * Math.PI);

  // Map angle to cardinal direction
  // East = 0, South = π/2, West = π, North = 3π/2
  if (angle < Math.PI / 4 || angle >= 7 * Math.PI / 4) return Facing.EAST;
  if (angle < 3 * Math.PI / 4) return Facing.SOUTH;
  if (angle < 5 * Math.PI / 4) return Facing.WEST;
  return Facing.NORTH;
}

/** Expands column solutions into world-positioned VoxelBlocks. */
function expandColumnsToBlocks(columnSolutions, columnCells, axis) {
  const blocks = [];

  for (let i = 0; i < columnSolutions.length; i++) {
    const sol = columnSolutions[i];
    const cells = columnCells[i];
    if (!cells || cells.length === 0) continue;

    for (const cell of cells) {
      let currentY = sol.baseY;
      for (const blockDef of sol.blocks) {
        blocks.push({
          x: cell.gridX,
          y: currentY,
          z: cell.gridZ,
          blockType: blockDef.type,
          placement: blockDef.placement || Placement.BOTTOM,
          facing: blockDef.facing || Facing.NONE,
        });
        currentY += heightForType(blockDef.type);
      }
    }
  }

  return blocks;
}

/** Returns the height of a block type. */
function heightForType(type) {
  switch (type) {
    case BlockType.FULL: return 1.0;
    case BlockType.SLAB: return 0.5;
    case BlockType.STAIR: return 0.5;
    case BlockType.TRAPDOOR: return 0.1875;
    default: return 1.0;
  }
}

/** Generates arch support blocks for concave bridges. */
function generateArchSupports(deckProfile, archProfile, columnCells, axis, numColumns) {
  const blocks = [];

  for (let i = 0; i < numColumns; i++) {
    const cells = columnCells[i];
    if (!cells || cells.length === 0) continue;

    const archY = archProfile[i];
    const deckY = deckProfile[i];
    const bottomY = Math.floor(archY);
    const topY = Math.floor(deckY);

    // Fill column from arch bottom up to the deck with full blocks
    if (topY <= bottomY) continue;
    for (const cell of cells) {
      for (let y = bottomY; y < topY; y++) {
        blocks.push({
          x: cell.gridX,
          y,
          z: cell.gridZ,
          blockType: BlockType.FULL,
          placement: Placement.NONE,
          facing: Facing.NONE,
        });
      }
    }
  }

  return blocks;
}

/**
 * Widens edge columns on diagonal bridges to ensure walkable surface is
 * at least N blocks wide everywhere.
 *
 * // 💡 INSIGHT: diagonal bridge edges produce zig-zag patterns in the MC grid.
 * // We check each cross-section and fill gaps by copying adjacent block stacks.
 */
export function widenDiagonalEdges(blocks, axis) {
  if (blocks.length === 0) return blocks;

  // Group blocks by their Y coordinate to find the walkable surface
  const occupied = new Set(blocks.map(b => `${b.x},${b.y},${b.z}`));
  const surfaceBlocks = new Map(); // key: "x,z" -> highest Y block

  for (const block of blocks) {
    const key = `${block.x},${block.z}`;
    const existing = surfaceBlocks.get(key);
    if (!existing || block.y > existing.y) {
      surfaceBlocks.set(key, block);
    }
  }

  // For each surface block, check 4-connected neighbors
  // If a neighbor is missing and would be inside a widened footprint, add it
  const additional = [];
  const checked = new Set();

  for (const [key, block] of surfaceBlocks) {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = block.x + dx;
      const nz = block.z + dz;
      const nKey = `${nx},${nz}`;
      if (surfaceBlocks.has(nKey) || checked.has(nKey)) continue;
      checked.add(nKey);

      // Check if this neighbor position is inside the bridge footprint
      const cosA = Math.cos(axis.angle);
      const sinA = Math.sin(axis.angle);
      const ddx = nx + 0.5 - axis.startCenter.x;
      const ddz = nz + 0.5 - axis.startCenter.z;
      const along = ddx * cosA + ddz * sinA;
      const across = -ddx * sinA + ddz * cosA;
      const halfWidth = axis.width / 2;

      // Only add if it's within the bridge strip (with slightly relaxed tolerance)
      if (along >= -0.5 && along <= axis.span + 0.5 && Math.abs(across) <= halfWidth + 1.0) {
        // Count how many surface neighbors this position has
        let neighborCount = 0;
        for (const [dx2, dz2] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (surfaceBlocks.has(`${nx + dx2},${nz + dz2}`)) neighborCount++;
        }
        // Only fill if it has at least 2 neighbors (actual gap, not random extension)
        if (neighborCount >= 2) {
          additional.push({
            x: nx,
            y: block.y,
            z: nz,
            blockType: block.blockType,
            placement: block.placement,
            facing: block.facing,
          });
        }
      }
    }
  }

  return blocks.concat(additional);
}
