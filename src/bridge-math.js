/**
 * Bridge mathematics: catenary curves, parabolic arches,
 * axis interpolation for diagonal bridges, and feasibility checks.
 */

/**
 * @typedef {Object} Vec3
 * @property {number} x
 * @property {number} y
 * @property {number} z
 */

/**
 * @typedef {Object} BridgeEndpoints
 * @property {Vec3} a1 - first point of endpoint A
 * @property {Vec3} a2 - second point of endpoint A
 * @property {Vec3} b1 - first point of endpoint B
 * @property {Vec3} b2 - second point of endpoint B
 */

/**
 * @typedef {Object} BridgeAxis
 * @property {Vec3} startCenter - center of endpoint A
 * @property {Vec3} endCenter - center of endpoint B
 * @property {number} span - horizontal distance between centers
 * @property {number} width - bridge width in blocks
 * @property {number} angle - rotation angle in XZ plane (radians)
 * @property {number} elevationDelta - Y difference between endpoints
 */

/**
 * @typedef {'convex' | 'concave'} CurveType
 */

/** Computes the central axis, span, width, and orientation from 4 input points. */
export function computeBridgeAxis(endpoints) {
  const { a1, a2, b1, b2 } = endpoints;

  const startCenter = {
    x: (a1.x + a2.x) / 2,
    y: (a1.y + a2.y) / 2,
    z: (a1.z + a2.z) / 2,
  };
  const endCenter = {
    x: (b1.x + b2.x) / 2,
    y: (b1.y + b2.y) / 2,
    z: (b1.z + b2.z) / 2,
  };

  const dx = endCenter.x - startCenter.x;
  const dz = endCenter.z - startCenter.z;
  const span = Math.sqrt(dx * dx + dz * dz);
  const angle = Math.atan2(dz, dx);
  const elevationDelta = endCenter.y - startCenter.y;

  // Width = average distance between the two side points at each endpoint
  const widthA = Math.sqrt(
    (a2.x - a1.x) ** 2 + (a2.z - a1.z) ** 2
  );
  const widthB = Math.sqrt(
    (b2.x - b1.x) ** 2 + (b2.z - b1.z) ** 2
  );
  const width = Math.max(1, Math.round((widthA + widthB) / 2));

  return /** @type {BridgeAxis} */ ({
    startCenter,
    endCenter,
    span,
    width,
    angle,
    elevationDelta,
  });
}

/**
 * Checks if a valid walkable bridge can exist given span and elevation delta.
 * The max gradient per column must not exceed 1.0 block.
 */
export function checkFeasibility(span, elevationDelta, sagRatio, curveType) {
  const numColumns = Math.max(1, Math.ceil(span));
  // Max supported delta: each column can rise at most 1.0, so max delta = numColumns
  const maxSupportedDelta = numColumns;

  if (Math.abs(elevationDelta) > maxSupportedDelta) {
    return { feasible: false, maxSupportedDelta };
  }

  // For convex bridges, the sag adds extra height variation — check that
  // the slope at the endpoints (steepest part of catenary) doesn't exceed 1.0/column
  if (curveType === 'convex' && numColumns > 1) {
    const a = solveCatenaryParameter(span, sagRatio);
    // Derivative of catenary at endpoint: sinh(span/(2a))
    const maxSlope = Math.sinh(span / (2 * a));
    // 💡 INSIGHT: the derivative of a·cosh(x/a) is sinh(x/a) — no extra /a factor.
    // Step per column ≈ slope × column_width. Threshold 1.5 gives slack for DP to solve.
    const columnWidth = span / numColumns;
    const stepPerColumn = maxSlope * columnWidth;
    if (stepPerColumn > 1.5) {
      const maxDelta = Math.floor(numColumns * 1.0);
      return { feasible: false, maxSupportedDelta: maxDelta };
    }
  }

  return { feasible: true, maxSupportedDelta };
}

/**
 * Solves for the catenary parameter `a` given span and sag ratio using Newton-Raphson.
 * Equation: a * (cosh(L/(2a)) - 1) = sag, where sag = sagRatio * span.
 *
 * // 💡 INSIGHT: cosh(x/a) - 1 = sagRatio is transcendental — no closed-form inverse.
 * // Newton-Raphson converges in 5-10 iterations from a = span as initial guess.
 */
export function solveCatenaryParameter(span, sagRatio) {
  const L = span;
  const sag = sagRatio * span;
  if (sag <= 0 || L <= 0) return L;

  // 💡 INSIGHT: f(a) → +∞ as a→0+ and f(a) → -sag as a→∞, so there is always exactly one root.
  // Bisection finds a safe bracket first, then Newton-Raphson refines.
  const f = (a) => a * (Math.cosh(L / (2 * a)) - 1) - sag;

  // Bisection to bracket the root: f(lo) > 0, f(hi) < 0
  let lo = 0.01;
  let hi = L * 10;
  while (f(lo) < 0 && lo > 1e-6) lo /= 2;
  while (f(hi) > 0 && hi < 1e8) hi *= 2;

  // Bisect to get a reasonable initial guess
  let a = (lo + hi) / 2;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid; else hi = mid;
    if (hi - lo < 1e-8) break;
    a = (lo + hi) / 2;
  }

  // Refine with Newton-Raphson from the bisection result
  for (let i = 0; i < 20; i++) {
    const halfLa = L / (2 * a);
    const coshVal = Math.cosh(halfLa);
    const sinhVal = Math.sinh(halfLa);
    const fVal = a * (coshVal - 1) - sag;
    const fPrime = coshVal - 1 - halfLa * sinhVal;

    if (Math.abs(fPrime) < 1e-15) break;
    const delta = fVal / fPrime;
    a -= delta;
    if (a <= 0.001) a = 0.001;
    if (Math.abs(delta) < 1e-12) break;
  }

  return a;
}

/**
 * Generates the Y profile along the bridge axis using an inverted catenary.
 * Used for convex (suspension) bridges — the deck bows upward.
 */
export function catenaryProfile(span, sagRatio, startY, endY, numSamples) {
  if (numSamples < 2) return [startY];

  const a = solveCatenaryParameter(span, sagRatio);
  const halfSpan = span / 2;
  const sag = sagRatio * span;
  const profile = [];

  for (let i = 0; i < numSamples; i++) {
    const t = i / (numSamples - 1);
    // x goes from -halfSpan to +halfSpan
    const x = -halfSpan + t * span;

    // Raw catenary: lowest at center, highest at edges
    // We invert it: highest at center for a suspension bridge
    const catenaryRaw = a * (Math.cosh(x / a) - 1);
    const catenaryAtEdge = a * (Math.cosh(halfSpan / a) - 1);
    // Inverted: 0 at edges, sag at center
    const catenaryInverted = catenaryAtEdge - catenaryRaw;

    // Linear baseline from startY to endY
    const baseline = startY + t * (endY - startY);
    profile.push(baseline + catenaryInverted);
  }

  return profile;
}

/**
 * Generates the Y profile for a parabolic support arch.
 * Flat deck with a parabolic arch below for support.
 */
export function parabolicArchProfile(span, sagRatio, startY, endY, numSamples) {
  if (numSamples < 2) return { deckY: [startY], archY: [startY] };

  const sag = sagRatio * span;
  const deckY = [];
  const archY = [];

  for (let i = 0; i < numSamples; i++) {
    const t = i / (numSamples - 1);
    // Deck is a straight line between endpoints
    const deck = startY + t * (endY - startY);
    deckY.push(deck);
    // Arch dips below the deck by a parabola: max depth at center
    const archDepth = 4 * sag * t * (1 - t);
    archY.push(deck - archDepth);
  }

  return { deckY, archY };
}

/** Transforms local bridge-axis coordinates to Minecraft world coordinates. */
export function localToWorld(along, across, axis) {
  const cosA = Math.cos(axis.angle);
  const sinA = Math.sin(axis.angle);
  // "along" is the bridge length direction, "across" is perpendicular
  const x = axis.startCenter.x + along * cosA - across * sinA;
  const z = axis.startCenter.z + along * sinA + across * cosA;
  return { x: Math.round(x), z: Math.round(z) };
}

/**
 * Determines which Minecraft grid cells fall inside the bridge footprint.
 * Generalized Bresenham for a rotated rectangle with thickness.
 *
 * // 💡 INSIGHT: instead of true Bresenham, we iterate the axis-aligned bounding box
 * // and project each cell center into bridge-local coords, then test inclusion.
 * // This is O(boundingBox) but trivially correct for arbitrary rotation angles.
 */
export function rasterizeBridgeFootprint(axis) {
  const { startCenter, span, width, angle } = axis;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const halfWidth = width / 2;

  // Compute the 4 corners of the bridge rectangle in world coords
  const corners = [];
  for (const along of [0, span]) {
    for (const across of [-halfWidth, halfWidth]) {
      corners.push({
        x: startCenter.x + along * cosA - across * sinA,
        z: startCenter.z + along * sinA + across * cosA,
      });
    }
  }

  // Axis-aligned bounding box
  const minX = Math.floor(Math.min(...corners.map(c => c.x))) - 1;
  const maxX = Math.ceil(Math.max(...corners.map(c => c.x))) + 1;
  const minZ = Math.floor(Math.min(...corners.map(c => c.z))) - 1;
  const maxZ = Math.ceil(Math.max(...corners.map(c => c.z))) + 1;

  // 💡 INSIGHT: unbounded bounding box can freeze the browser with huge coordinates.
  // 250k cells (~500x500) is a safe upper bound for interactive use.
  const area = (maxX - minX + 1) * (maxZ - minZ + 1);
  if (area > 250_000) {
    throw new Error(`Bridge footprint too large (${area} cells, max 250000). Reduce coordinate range.`);
  }

  const cells = [];
  for (let gx = minX; gx <= maxX; gx++) {
    for (let gz = minZ; gz <= maxZ; gz++) {
      // Project grid cell center into bridge-local coordinates
      const dx = gx + 0.5 - startCenter.x;
      const dz = gz + 0.5 - startCenter.z;
      const along = dx * cosA + dz * sinA;
      const across = -dx * sinA + dz * cosA;

      // Check if inside the bridge rectangle (with 0.5 tolerance for edge rounding)
      if (along >= -0.5 && along <= span + 0.5 && Math.abs(across) <= halfWidth + 0.5) {
        cells.push({ gridX: gx, gridZ: gz, along, across });
      }
    }
  }

  return cells;
}
