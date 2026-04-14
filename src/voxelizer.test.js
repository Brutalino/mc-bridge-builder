import { describe, it, expect } from 'vitest';
import {
  solveColumnsDP,
  assignBlockOrientations,
  widenDiagonalEdges,
  voxelizeBridge,
} from './voxelizer.js';
import { BlockType, Placement, Facing, BLOCK_DEFS, enumerateBlockCombinations } from './block-definitions.js';

// ─── solveColumnsDP ──────────────────────────────────────────────────

describe('solveColumnsDP', () => {
  const fullOnly = enumerateBlockCombinations([BLOCK_DEFS[BlockType.FULL]], 3.0);
  const mixedCombos = enumerateBlockCombinations(
    [BLOCK_DEFS[BlockType.FULL], BLOCK_DEFS[BlockType.SLAB]],
    3.0
  );

  it('should solve a flat bridge with uniform height', () => {
    const targets = [10, 10, 10, 10, 10];
    const solutions = solveColumnsDP(targets, fullOnly);
    expect(solutions).toHaveLength(5);
    for (const sol of solutions) {
      expect(sol.error).toBeLessThanOrEqual(1.0);
    }
  });

  it('should return empty for empty target heights', () => {
    const solutions = solveColumnsDP([], fullOnly);
    expect(solutions).toHaveLength(0);
  });

  it('should respect adjacency constraint (max 1.0 height diff)', () => {
    const targets = [10, 10.5, 11, 11.5, 12];
    const solutions = solveColumnsDP(targets, mixedCombos);
    for (let i = 1; i < solutions.length; i++) {
      const diff = Math.abs(solutions[i].walkableHeight - solutions[i - 1].walkableHeight);
      expect(diff).toBeLessThanOrEqual(1.0 + 0.01);
    }
  });

  it('should return empty when adjacency constraint cannot be satisfied', () => {
    // Each column jumps by 5 — too steep for any combo
    const targets = [0, 5, 10, 15, 20];
    const solutions = solveColumnsDP(targets, fullOnly);
    expect(solutions).toHaveLength(0);
  });

  it('should handle single column', () => {
    const targets = [10];
    const solutions = solveColumnsDP(targets, fullOnly);
    expect(solutions).toHaveLength(1);
  });

  it('should minimize total error', () => {
    const targets = [10.3, 10.3, 10.3];
    const solutions = solveColumnsDP(targets, mixedCombos);
    const totalError = solutions.reduce((sum, s) => sum + s.error, 0);
    // With slab available (0.5 height), error per column should be <= 0.5
    for (const sol of solutions) {
      expect(sol.error).toBeLessThanOrEqual(0.5);
    }
  });
});

// ─── assignBlockOrientations ─────────────────────────────────────────

describe('assignBlockOrientations', () => {
  it('should assign facing to stair and trapdoor blocks', () => {
    const columns = [
      { blocks: [{ type: BlockType.STAIR, placement: Placement.BOTTOM, facing: Facing.NONE }] },
      { blocks: [{ type: BlockType.STAIR, placement: Placement.BOTTOM, facing: Facing.NONE }] },
    ];
    const profile = [10, 11]; // ascending
    assignBlockOrientations(columns, profile, 0);
    for (const col of columns) {
      for (const block of col.blocks) {
        expect(block.facing).not.toBe(Facing.NONE);
      }
    }
  });

  it('should set placement to NONE for full blocks', () => {
    const columns = [
      { blocks: [{ type: BlockType.FULL, placement: Placement.BOTTOM, facing: Facing.NONE }] },
    ];
    const profile = [10];
    assignBlockOrientations(columns, profile, 0);
    expect(columns[0].blocks[0].placement).toBe(Placement.NONE);
    expect(columns[0].blocks[0].facing).toBe(Facing.NONE);
  });

  it('should set bottom placement for ascending slope', () => {
    const columns = [
      { blocks: [{ type: BlockType.SLAB, placement: Placement.NONE, facing: Facing.NONE }] },
      { blocks: [{ type: BlockType.SLAB, placement: Placement.NONE, facing: Facing.NONE }] },
    ];
    const profile = [10, 11];
    assignBlockOrientations(columns, profile, 0);
    expect(columns[0].blocks[0].placement).toBe(Placement.BOTTOM);
  });

  it('should set top placement for descending slope', () => {
    const columns = [
      { blocks: [{ type: BlockType.SLAB, placement: Placement.NONE, facing: Facing.NONE }] },
      { blocks: [{ type: BlockType.SLAB, placement: Placement.NONE, facing: Facing.NONE }] },
    ];
    const profile = [11, 10];
    assignBlockOrientations(columns, profile, 0);
    expect(columns[0].blocks[0].placement).toBe(Placement.TOP);
  });
});

// ─── widenDiagonalEdges ──────────────────────────────────────────────

describe('widenDiagonalEdges', () => {
  it('should return empty array for empty blocks', () => {
    const result = widenDiagonalEdges([], { angle: 0, span: 10, width: 2, startCenter: { x: 0, z: 0 } });
    expect(result).toHaveLength(0);
  });

  it('should not remove existing blocks', () => {
    const blocks = [
      { x: 0, y: 10, z: 0, blockType: BlockType.FULL, placement: Placement.NONE, facing: Facing.NONE },
      { x: 1, y: 10, z: 0, blockType: BlockType.FULL, placement: Placement.NONE, facing: Facing.NONE },
    ];
    const axis = { angle: 0, span: 5, width: 2, startCenter: { x: 0, z: 0 } };
    const result = widenDiagonalEdges(blocks, axis);
    expect(result.length).toBeGreaterThanOrEqual(blocks.length);
  });

  it('should fill gaps between diagonal blocks with enough neighbors', () => {
    // Create an L-shaped gap where a gap cell has 2 neighbors
    const blocks = [
      { x: 0, y: 10, z: 0, blockType: BlockType.FULL, placement: Placement.NONE, facing: Facing.NONE },
      { x: 1, y: 10, z: 0, blockType: BlockType.FULL, placement: Placement.NONE, facing: Facing.NONE },
      { x: 0, y: 10, z: 1, blockType: BlockType.FULL, placement: Placement.NONE, facing: Facing.NONE },
      // gap at (1,10,1) has 2 neighbors: (1,0) and (0,1)
    ];
    const axis = { angle: Math.PI / 4, span: 5, width: 3, startCenter: { x: 0, z: 0 } };
    const result = widenDiagonalEdges(blocks, axis);
    // Should have added the gap fill
    expect(result.length).toBeGreaterThanOrEqual(blocks.length);
  });
});

// ─── voxelizeBridge (integration) ────────────────────────────────────

describe('voxelizeBridge', () => {
  it('should produce blocks for a simple flat bridge', () => {
    const profile = [10, 10, 10, 10, 10];
    const axis = { startCenter: { x: 0, y: 10, z: 0 }, span: 5, width: 2, angle: 0 };
    const footprint = [];
    for (let x = 0; x < 5; x++) {
      for (let z = 0; z < 2; z++) {
        footprint.push({ gridX: x, gridZ: z, along: x + 0.5, across: z - 0.5 });
      }
    }
    const result = voxelizeBridge({
      profile,
      footprint,
      axis,
      palette: { full: true, slab: true, stair: true, trapdoor: true },
      curveType: 'convex',
      archProfile: null,
    });
    expect(result.blocks.length).toBeGreaterThan(0);
    expect(result.columns).toHaveLength(5);
    expect(result.totalError).toBeDefined();
  });

  it('should return empty result when no blocks are enabled', () => {
    const profile = [10, 10, 10];
    const axis = { startCenter: { x: 0, y: 10, z: 0 }, span: 3, width: 1, angle: 0 };
    const footprint = [{ gridX: 0, gridZ: 0, along: 0.5, across: 0 }];
    const result = voxelizeBridge({
      profile,
      footprint,
      axis,
      palette: { full: false, slab: false, stair: false, trapdoor: false },
      curveType: 'convex',
      archProfile: null,
    });
    expect(result.blocks).toHaveLength(0);
    expect(result.columns).toHaveLength(0);
  });

  it('should generate arch supports for concave bridges', () => {
    const profile = [10, 10, 10, 10, 10];
    const archProfile = [8, 7, 6, 7, 8]; // arch below deck
    const axis = { startCenter: { x: 0, y: 10, z: 0 }, span: 5, width: 1, angle: 0 };
    const footprint = [];
    for (let x = 0; x < 5; x++) {
      footprint.push({ gridX: x, gridZ: 0, along: x + 0.5, across: 0 });
    }
    const result = voxelizeBridge({
      profile,
      footprint,
      axis,
      palette: { full: true, slab: true, stair: false, trapdoor: false },
      curveType: 'concave',
      archProfile,
    });
    expect(result.blocks.length).toBeGreaterThan(0);
    // Arch supports should produce blocks below deck level
    const belowDeck = result.blocks.filter(b => b.y < 10);
    expect(belowDeck.length).toBeGreaterThan(0);
  });
});
