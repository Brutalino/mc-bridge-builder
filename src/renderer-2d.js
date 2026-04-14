/**
 * 2D canvas renderer: side-view slice of the bridge with layer navigation.
 * Each "layer" is an across-axis slice (one row of the bridge width).
 */

/**
 * @typedef {Object} Renderer2DState
 * @property {CanvasRenderingContext2D} ctx
 * @property {HTMLCanvasElement} canvas
 * @property {number} currentLayer
 * @property {number} totalLayers
 * @property {import('./voxelizer.js').VoxelBlock[]} blocks
 * @property {number[]} layerValues - sorted unique across-axis Z values
 * @property {HTMLElement | null} indicator
 */

/** @type {Renderer2DState | null} */
let state = null;

/** Color map for block types (CSS colors). */
const BLOCK_COLORS_2D = {
  full: '#808080',
  slab: '#c0b040',
  stair: '#9070b0',
  trapdoor: '#50b880',
};

const BLOCK_HEIGHTS_2D = {
  full: 1.0,
  slab: 0.5,
  stair: 0.5,
  trapdoor: 0.1875,
};

/** Initializes the 2D renderer with a canvas context. */
export function init2D(canvas) {
  const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  state = {
    ctx,
    canvas,
    currentLayer: 0,
    totalLayers: 0,
    blocks: [],
    layerValues: [],
    indicator: document.getElementById('layer-indicator'),
  };
  resizeCanvas();
  return state;
}

/** Loads voxel blocks and computes the layer range for navigation. */
export function loadBlocks(blocks) {
  if (!state) return;
  state.blocks = blocks;

  // Compute unique Z values (across-axis slices) as layers
  const zSet = new Set(blocks.map(b => b.z));
  state.layerValues = [...zSet].sort((a, b) => a - b);
  state.totalLayers = state.layerValues.length;
  state.currentLayer = 0;

  updateIndicator();
  renderCurrentLayer();
}

/** Renders the current layer as a side-view slice along the bridge axis. */
export function renderCurrentLayer() {
  if (!state || state.totalLayers === 0) return;

  const { ctx, canvas, blocks, layerValues, currentLayer } = state;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const currentZ = layerValues[currentLayer];
  const layerBlocks = blocks.filter(b => b.z === currentZ);

  if (layerBlocks.length === 0) {
    ctx.fillStyle = '#666';
    ctx.font = '14px system-ui';
    ctx.fillText('No blocks in this layer', 20, h / 2);
    return;
  }

  // Compute bounds for this layer
  const minX = Math.min(...layerBlocks.map(b => b.x));
  const maxX = Math.max(...layerBlocks.map(b => b.x));
  const minY = Math.min(...layerBlocks.map(b => b.y));
  const maxY = Math.max(...layerBlocks.map(b => b.y)) + 1;

  const rangeX = maxX - minX + 1;
  const rangeY = maxY - minY + 1;

  // Scale to fit canvas with padding
  const pad = 40;
  const scaleX = (w - pad * 2) / rangeX;
  const scaleY = (h - pad * 2) / rangeY;
  const scale = Math.min(scaleX, scaleY, 30); // cap block size

  const offsetX = pad + (w - pad * 2 - rangeX * scale) / 2;
  const offsetY = pad + (h - pad * 2 - rangeY * scale) / 2;

  // Draw grid lines
  ctx.strokeStyle = '#222244';
  ctx.lineWidth = 0.5;
  for (let x = 0; x <= rangeX; x++) {
    const px = offsetX + x * scale;
    ctx.beginPath();
    ctx.moveTo(px, offsetY);
    ctx.lineTo(px, offsetY + rangeY * scale);
    ctx.stroke();
  }
  for (let y = 0; y <= rangeY; y++) {
    const py = offsetY + y * scale;
    ctx.beginPath();
    ctx.moveTo(offsetX, py);
    ctx.lineTo(offsetX + rangeX * scale, py);
    ctx.stroke();
  }

  // Draw blocks (Y axis is flipped: higher Y = higher on screen)
  for (const block of layerBlocks) {
    const bx = offsetX + (block.x - minX) * scale;
    const blockH = BLOCK_HEIGHTS_2D[block.blockType] || 1.0;
    // Flip Y: higher MC Y → lower screen Y
    const by = offsetY + (maxY - block.y - blockH) * scale;
    const bw = scale - 1;
    const bh = blockH * scale - 1;

    ctx.fillStyle = BLOCK_COLORS_2D[block.blockType] || '#808080';
    ctx.fillRect(bx + 0.5, by + 0.5, bw, bh);

    // Draw block type label if scale is large enough
    if (scale >= 15) {
      ctx.fillStyle = '#fff';
      ctx.font = `${Math.min(10, scale * 0.3)}px system-ui`;
      ctx.fillText(block.blockType[0].toUpperCase(), bx + 3, by + bh - 2);
    }
  }

  // Axis labels
  ctx.fillStyle = '#888';
  ctx.font = '11px system-ui';
  ctx.fillText(`X: ${minX}–${maxX}`, offsetX, h - 8);
  ctx.fillText(`Y: ${minY}–${maxY}`, w - 80, h - 8);
  ctx.fillText(`Z = ${currentZ} (layer ${currentLayer + 1}/${state.totalLayers})`, offsetX, 14);
}

/** Navigates to the next layer. */
export function nextLayer() {
  if (!state || state.totalLayers === 0) return;
  state.currentLayer = Math.min(state.currentLayer + 1, state.totalLayers - 1);
  updateIndicator();
  renderCurrentLayer();
}

/** Navigates to the previous layer. */
export function prevLayer() {
  if (!state || state.totalLayers === 0) return;
  state.currentLayer = Math.max(state.currentLayer - 1, 0);
  updateIndicator();
  renderCurrentLayer();
}

/** Updates the layer indicator text. */
function updateIndicator() {
  if (!state || !state.indicator) return;
  if (state.totalLayers === 0) {
    state.indicator.textContent = 'No layers';
  } else {
    state.indicator.textContent = `Layer ${state.currentLayer + 1} / ${state.totalLayers}`;
  }
}

/** Resizes the canvas to match its container. */
function resizeCanvas() {
  if (!state) return;
  const parent = state.canvas.parentElement;
  if (!parent) return;
  const rect = parent.getBoundingClientRect();
  // Account for the layer nav bar height (~40px)
  state.canvas.width = rect.width;
  state.canvas.height = Math.max(100, rect.height - 50);
}

/** Handles canvas resize. */
export function onResize(canvas) {
  if (!state) return;
  resizeCanvas();
  renderCurrentLayer();
}
