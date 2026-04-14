import { describe, it, expect } from 'vitest';
import {
  BlockType,
  Placement,
  Facing,
  BLOCK_DEFS,
  getEnabledBlocks,
  enumerateBlockCombinations,
} from './block-definitions.js';

// ─── getEnabledBlocks ────────────────────────────────────────────────

describe('getEnabledBlocks', () => {
  it('should return all blocks when all palette flags are true', () => {
    const palette = { full: true, slab: true, stair: true, trapdoor: true };
    const blocks = getEnabledBlocks(palette);
    expect(blocks).toHaveLength(4);
    const types = blocks.map(b => b.type);
    expect(types).toContain(BlockType.FULL);
    expect(types).toContain(BlockType.SLAB);
    expect(types).toContain(BlockType.STAIR);
    expect(types).toContain(BlockType.TRAPDOOR);
  });

  it('should return empty array when no blocks enabled', () => {
    const palette = { full: false, slab: false, stair: false, trapdoor: false };
    const blocks = getEnabledBlocks(palette);
    expect(blocks).toHaveLength(0);
  });

  it('should return only selected blocks', () => {
    const palette = { full: true, slab: false, stair: true, trapdoor: false };
    const blocks = getEnabledBlocks(palette);
    expect(blocks).toHaveLength(2);
    expect(blocks[0].type).toBe(BlockType.FULL);
    expect(blocks[1].type).toBe(BlockType.STAIR);
  });

  it('should handle missing palette properties gracefully', () => {
    const palette = {};
    const blocks = getEnabledBlocks(palette);
    expect(blocks).toHaveLength(0);
  });
});

// ─── enumerateBlockCombinations ──────────────────────────────────────

describe('enumerateBlockCombinations', () => {
  it('should generate combinations for single block type', () => {
    const enabled = [BLOCK_DEFS[BlockType.FULL]];
    const combos = enumerateBlockCombinations(enabled, 3.0);
    expect(combos.length).toBeGreaterThan(0);
    // Should include single full (1.0), double full (2.0), triple full (3.0)
    const heights = combos.map(c => c.totalHeight);
    expect(heights).toContain(1.0);
    expect(heights).toContain(2.0);
    expect(heights).toContain(3.0);
  });

  it('should not exceed max stack depth of 3', () => {
    const enabled = [BLOCK_DEFS[BlockType.SLAB]];
    const combos = enumerateBlockCombinations(enabled, 3.0);
    for (const combo of combos) {
      expect(combo.blocks.length).toBeLessThanOrEqual(3);
    }
  });

  it('should not exceed maxHeight', () => {
    const enabled = [BLOCK_DEFS[BlockType.FULL], BLOCK_DEFS[BlockType.SLAB]];
    const combos = enumerateBlockCombinations(enabled, 2.0);
    for (const combo of combos) {
      expect(combo.totalHeight).toBeLessThanOrEqual(2.0 + 0.001);
    }
  });

  it('should return empty for empty enabled blocks', () => {
    const combos = enumerateBlockCombinations([], 3.0);
    expect(combos).toHaveLength(0);
  });

  it('should deduplicate identical height+composition combos', () => {
    const enabled = [BLOCK_DEFS[BlockType.FULL]];
    const combos = enumerateBlockCombinations(enabled, 3.0);
    const keys = combos.map(c => c.totalHeight.toFixed(4) + '|' + c.blocks.map(b => b.type).join(','));
    const unique = new Set(keys);
    expect(unique.size).toBe(keys.length);
  });

  it('should include trapdoor height of 0.1875', () => {
    const enabled = [BLOCK_DEFS[BlockType.TRAPDOOR]];
    const combos = enumerateBlockCombinations(enabled, 1.0);
    expect(combos.some(c => c.totalHeight === 0.1875)).toBe(true);
  });

  it('should handle maxHeight of zero', () => {
    const enabled = [BLOCK_DEFS[BlockType.FULL]];
    const combos = enumerateBlockCombinations(enabled, 0);
    expect(combos).toHaveLength(0);
  });
});

// ─── BLOCK_DEFS constants ────────────────────────────────────────────

describe('BLOCK_DEFS', () => {
  it('should have correct height for trapdoor (3/16)', () => {
    expect(BLOCK_DEFS[BlockType.TRAPDOOR].height).toBe(0.1875);
  });

  it('should have correct properties for each block type', () => {
    expect(BLOCK_DEFS[BlockType.FULL].hasPlacement).toBe(false);
    expect(BLOCK_DEFS[BlockType.FULL].hasFacing).toBe(false);
    expect(BLOCK_DEFS[BlockType.SLAB].hasPlacement).toBe(true);
    expect(BLOCK_DEFS[BlockType.STAIR].hasFacing).toBe(true);
  });
});
