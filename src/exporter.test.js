import { describe, it, expect } from 'vitest';
import { generateCSV } from './exporter.js';

describe('generateCSV', () => {
  it('should generate correct CSV header and rows', () => {
    const blocks = [
      { x: 0, y: 10, z: 5, blockType: 'full', placement: 'none', facing: 'none' },
      { x: 1, y: 11, z: 5, blockType: 'slab', placement: 'bottom', facing: 'none' },
    ];
    const csv = generateCSV(blocks);
    const lines = csv.split('\n');
    expect(lines[0]).toBe('x,y,z,block_type,orientation');
    expect(lines[1]).toBe('0,10,5,full,none');
    expect(lines[2]).toBe('1,11,5,slab,bottom');
  });

  it('should format placement:facing orientation', () => {
    const blocks = [
      { x: 0, y: 10, z: 0, blockType: 'stair', placement: 'bottom', facing: 'east' },
    ];
    const csv = generateCSV(blocks);
    expect(csv).toContain('bottom:east');
  });

  it('should return empty string for empty blocks', () => {
    expect(generateCSV([])).toBe('');
  });

  it('should return empty string for null input', () => {
    expect(generateCSV(null)).toBe('');
  });

  it('should return empty string for undefined input', () => {
    expect(generateCSV(undefined)).toBe('');
  });

  it('should handle blocks with negative coordinates', () => {
    const blocks = [
      { x: -5, y: -10, z: -3, blockType: 'full', placement: 'none', facing: 'none' },
    ];
    const csv = generateCSV(blocks);
    expect(csv).toContain('-5,-10,-3,full,none');
  });

  it('should produce parseable CSV with correct column count', () => {
    const blocks = [
      { x: 0, y: 0, z: 0, blockType: 'stair', placement: 'top', facing: 'north' },
      { x: 1, y: 1, z: 1, blockType: 'full', placement: 'none', facing: 'none' },
    ];
    const csv = generateCSV(blocks);
    const lines = csv.split('\n');
    for (const line of lines) {
      // Each line should have exactly 5 columns
      expect(line.split(',').length).toBe(5);
    }
  });
});
