import { describe, it, expect } from 'vitest';
import {
  computeBridgeAxis,
  checkFeasibility,
  solveCatenaryParameter,
  catenaryProfile,
  parabolicArchProfile,
  localToWorld,
  rasterizeBridgeFootprint,
} from './bridge-math.js';

// ─── computeBridgeAxis ───────────────────────────────────────────────

describe('computeBridgeAxis', () => {
  it('should compute axis for a straight east-west bridge', () => {
    const endpoints = {
      a1: { x: 0, y: 10, z: 0 },
      a2: { x: 0, y: 10, z: 2 },
      b1: { x: 10, y: 10, z: 0 },
      b2: { x: 10, y: 10, z: 2 },
    };
    const axis = computeBridgeAxis(endpoints);
    expect(axis.startCenter.x).toBe(0);
    expect(axis.startCenter.z).toBe(1);
    expect(axis.endCenter.x).toBe(10);
    expect(axis.endCenter.z).toBe(1);
    expect(axis.span).toBe(10);
    expect(axis.width).toBe(2);
    expect(axis.angle).toBeCloseTo(0); // east
    expect(axis.elevationDelta).toBe(0);
  });

  it('should compute elevation delta for sloped bridge', () => {
    const endpoints = {
      a1: { x: 0, y: 5, z: 0 },
      a2: { x: 0, y: 5, z: 1 },
      b1: { x: 10, y: 15, z: 0 },
      b2: { x: 10, y: 15, z: 1 },
    };
    const axis = computeBridgeAxis(endpoints);
    expect(axis.elevationDelta).toBe(10);
    expect(axis.span).toBe(10);
  });

  it('should compute correct angle for diagonal bridge', () => {
    const endpoints = {
      a1: { x: 0, y: 0, z: 0 },
      a2: { x: 0, y: 0, z: 1 },
      b1: { x: 10, y: 0, z: 10 },
      b2: { x: 10, y: 0, z: 11 },
    };
    const axis = computeBridgeAxis(endpoints);
    expect(axis.angle).toBeCloseTo(Math.PI / 4, 1); // 45 degrees
  });

  it('should enforce minimum width of 1', () => {
    const endpoints = {
      a1: { x: 0, y: 0, z: 0 },
      a2: { x: 0, y: 0, z: 0 }, // zero width
      b1: { x: 5, y: 0, z: 0 },
      b2: { x: 5, y: 0, z: 0 },
    };
    const axis = computeBridgeAxis(endpoints);
    expect(axis.width).toBeGreaterThanOrEqual(1);
  });
});

// ─── solveCatenaryParameter ──────────────────────────────────────────

describe('solveCatenaryParameter', () => {
  it('should solve catenary parameter for typical values', () => {
    const a = solveCatenaryParameter(20, 0.1);
    // Verify: a*(cosh(L/2a) - 1) should equal sag = 0.1*20 = 2
    const check = a * (Math.cosh(20 / (2 * a)) - 1);
    expect(check).toBeCloseTo(2, 2);
  });

  it('should return span when sagRatio is zero', () => {
    const a = solveCatenaryParameter(10, 0);
    expect(a).toBe(10);
  });

  it('should return span when span is zero', () => {
    const a = solveCatenaryParameter(0, 0.1);
    expect(a).toBe(0);
  });

  it('should handle very small sag ratio', () => {
    const a = solveCatenaryParameter(50, 0.01);
    const check = a * (Math.cosh(50 / (2 * a)) - 1);
    expect(check).toBeCloseTo(0.5, 1);
  });

  it('should handle large sag ratio', () => {
    const a = solveCatenaryParameter(20, 0.5);
    const check = a * (Math.cosh(20 / (2 * a)) - 1);
    expect(check).toBeCloseTo(10, 1);
  });
});

// ─── catenaryProfile ─────────────────────────────────────────────────

describe('catenaryProfile', () => {
  it('should return correct number of samples', () => {
    const profile = catenaryProfile(20, 0.1, 10, 10, 5);
    expect(profile).toHaveLength(5);
  });

  it('should return single element when numSamples < 2', () => {
    const profile = catenaryProfile(20, 0.1, 10, 15, 1);
    expect(profile).toEqual([10]);
  });

  it('should have highest point at center for symmetric bridge', () => {
    const profile = catenaryProfile(20, 0.1, 10, 10, 11);
    const midIndex = 5;
    // Center should be the highest point (inverted catenary)
    expect(profile[midIndex]).toBeGreaterThan(profile[0]);
    expect(profile[midIndex]).toBeGreaterThan(profile[10]);
  });

  it('should start and end near the specified Y values', () => {
    const profile = catenaryProfile(20, 0.1, 10, 15, 21);
    // Edges should be close to startY/endY (catenary inverted is 0 at edges)
    expect(profile[0]).toBeCloseTo(10, 0);
    expect(profile[20]).toBeCloseTo(15, 0);
  });

  it('should produce symmetric profile when startY equals endY', () => {
    const profile = catenaryProfile(20, 0.1, 10, 10, 11);
    for (let i = 0; i <= 5; i++) {
      expect(profile[i]).toBeCloseTo(profile[10 - i], 5);
    }
  });
});

// ─── parabolicArchProfile ────────────────────────────────────────────

describe('parabolicArchProfile', () => {
  it('should return deck and arch arrays of correct length', () => {
    const { deckY, archY } = parabolicArchProfile(20, 0.1, 10, 10, 5);
    expect(deckY).toHaveLength(5);
    expect(archY).toHaveLength(5);
  });

  it('should return single element when numSamples < 2', () => {
    const result = parabolicArchProfile(20, 0.1, 10, 10, 1);
    expect(result.deckY).toEqual([10]);
    expect(result.archY).toEqual([10]);
  });

  it('should have arch below deck at midpoint', () => {
    const { deckY, archY } = parabolicArchProfile(20, 0.2, 10, 10, 11);
    const mid = 5;
    expect(archY[mid]).toBeLessThan(deckY[mid]);
  });

  it('should have arch equal to deck at endpoints', () => {
    const { deckY, archY } = parabolicArchProfile(20, 0.2, 10, 10, 11);
    expect(archY[0]).toBeCloseTo(deckY[0], 5);
    expect(archY[10]).toBeCloseTo(deckY[10], 5);
  });

  it('should have straight deck between different start and end Y', () => {
    const { deckY } = parabolicArchProfile(20, 0.2, 5, 15, 11);
    // Deck should be linear interpolation
    for (let i = 0; i < 11; i++) {
      const t = i / 10;
      expect(deckY[i]).toBeCloseTo(5 + t * 10, 5);
    }
  });
});

// ─── checkFeasibility ────────────────────────────────────────────────

describe('checkFeasibility', () => {
  it('should be feasible for flat bridge', () => {
    const result = checkFeasibility(10, 0, 0.1, 'convex');
    expect(result.feasible).toBe(true);
  });

  it('should be infeasible when elevation delta exceeds span', () => {
    const result = checkFeasibility(5, 20, 0.1, 'convex');
    expect(result.feasible).toBe(false);
    expect(result.maxSupportedDelta).toBeDefined();
  });

  it('should be feasible for concave bridge with moderate slope', () => {
    const result = checkFeasibility(20, 3, 0.1, 'concave');
    expect(result.feasible).toBe(true);
  });

  it('should detect steep catenary as infeasible', () => {
    // Very high sag on short span
    const result = checkFeasibility(5, 0, 0.8, 'convex');
    expect(result.feasible).toBe(false);
  });
});

// ─── localToWorld ────────────────────────────────────────────────────

describe('localToWorld', () => {
  it('should map along-axis movement with angle 0', () => {
    const axis = { startCenter: { x: 0, z: 0 }, angle: 0 };
    const result = localToWorld(5, 0, axis);
    expect(result.x).toBe(5);
    expect(result.z).toBe(0);
  });

  it('should map across-axis movement perpendicular to bridge', () => {
    const axis = { startCenter: { x: 0, z: 0 }, angle: 0 };
    const result = localToWorld(0, 3, axis);
    expect(result.x).toBe(0);
    expect(result.z).toBe(3);
  });

  it('should handle 90 degree rotated bridge', () => {
    const axis = { startCenter: { x: 0, z: 0 }, angle: Math.PI / 2 };
    const result = localToWorld(5, 0, axis);
    expect(result.x).toBe(0);
    expect(result.z).toBe(5);
  });

  it('should offset from startCenter', () => {
    const axis = { startCenter: { x: 100, z: 200 }, angle: 0 };
    const result = localToWorld(5, 0, axis);
    expect(result.x).toBe(105);
    expect(result.z).toBe(200);
  });
});

// ─── rasterizeBridgeFootprint ────────────────────────────────────────

describe('rasterizeBridgeFootprint', () => {
  it('should rasterize a simple east-west bridge', () => {
    const axis = {
      startCenter: { x: 0, y: 10, z: 0 },
      span: 5,
      width: 1,
      angle: 0,
    };
    const cells = rasterizeBridgeFootprint(axis);
    expect(cells.length).toBeGreaterThan(0);
    // All cells should have along >= -0.5 and along <= span + 0.5
    for (const cell of cells) {
      expect(cell.along).toBeGreaterThanOrEqual(-0.5);
      expect(cell.along).toBeLessThanOrEqual(5.5);
    }
  });

  it('should throw for excessively large footprint', () => {
    const axis = {
      startCenter: { x: 0, y: 0, z: 0 },
      span: 1000,
      width: 500,
      angle: 0,
    };
    expect(() => rasterizeBridgeFootprint(axis)).toThrow(/too large/i);
  });

  it('should produce cells with valid grid coordinates', () => {
    const axis = {
      startCenter: { x: 5, y: 10, z: 5 },
      span: 3,
      width: 2,
      angle: 0,
    };
    const cells = rasterizeBridgeFootprint(axis);
    for (const cell of cells) {
      expect(Number.isInteger(cell.gridX)).toBe(true);
      expect(Number.isInteger(cell.gridZ)).toBe(true);
    }
  });

  it('should handle diagonal bridge angle', () => {
    const axis = {
      startCenter: { x: 0, y: 0, z: 0 },
      span: 10,
      width: 2,
      angle: Math.PI / 4, // 45 degrees
    };
    const cells = rasterizeBridgeFootprint(axis);
    expect(cells.length).toBeGreaterThan(0);
  });
});
