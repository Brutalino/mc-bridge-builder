/**
 * Entry point: UI state management, event binding, orchestration.
 */

import { computeBridgeAxis, checkFeasibility, catenaryProfile, parabolicArchProfile, rasterizeBridgeFootprint } from './bridge-math.js';
import { voxelizeBridge } from './voxelizer.js';
import { init3D, renderBlocks, onMouseMove, onResize as onResize3D, animate, clearScene, addConvexDeckPlane } from './renderer-3d.js';
import { init2D, loadBlocks, renderCurrentLayer, nextLayer, prevLayer, onResize as onResize2D } from './renderer-2d.js';
import { generateCSV, downloadCSV } from './exporter.js';

/** @type {{ endpoints: null, curveType: string, sagRatio: number, palette: {full:boolean,slab:boolean,stair:boolean,trapdoor:boolean}, currentBlocks: import('./voxelizer.js').VoxelBlock[] }} */
const appState = {
  endpoints: null,
  curveType: 'convex',
  sagRatio: 0.2,
  palette: { full: true, slab: false, stair: false, trapdoor: false },
  currentBlocks: [],
};

/** Reads the 4 endpoint coordinates from the input form. */
function readEndpointsFromForm() {
  const get = (name) => {
    const el = /** @type {HTMLInputElement} */ (document.querySelector(`input[name="${name}"]`));
    const val = parseFloat(el.value);
    if (isNaN(val)) throw new Error(`Invalid coordinate: ${name} is empty or not a number`);
    return val;
  };

  try {
    return {
      a1: { x: get('a1x'), y: get('a1y'), z: get('a1z') },
      a2: { x: get('a2x'), y: get('a2y'), z: get('a2z') },
      b1: { x: get('b1x'), y: get('b1y'), z: get('b1z') },
      b2: { x: get('b2x'), y: get('b2y'), z: get('b2z') },
    };
  } catch (e) {
    throw new Error('Please fill in all 12 coordinate fields (4 points x 3 axes).');
  }
}

/** Reads the block palette checkboxes from the form. */
function readPaletteFromForm() {
  return {
    full: true, // always enabled
    slab: /** @type {HTMLInputElement} */ (document.querySelector('input[name="block-slab"]')).checked,
    stair: /** @type {HTMLInputElement} */ (document.querySelector('input[name="block-stair"]')).checked,
    trapdoor: /** @type {HTMLInputElement} */ (document.querySelector('input[name="block-trapdoor"]')).checked,
  };
}

/** Shows an error message in the UI. */
function showError(message) {
  const el = document.getElementById('error-display');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
}

/** Hides the error display. */
function hideError() {
  const el = document.getElementById('error-display');
  if (!el) return;
  el.classList.add('hidden');
}

/** Main generation pipeline: reads inputs, computes curve, voxelizes, renders. */
function onGenerate() {
  hideError();

  // 1. Read inputs
  let endpoints;
  try {
    endpoints = readEndpointsFromForm();
  } catch (e) {
    showError(e.message);
    return;
  }

  const curveType = /** @type {HTMLSelectElement} */ (document.getElementById('curve-type')).value;
  const sagRatio = parseFloat(/** @type {HTMLInputElement} */ (document.getElementById('sag-ratio')).value);
  const palette = readPaletteFromForm();

  // 2. Compute bridge axis
  const axis = computeBridgeAxis(endpoints);

  if (axis.span < 1) {
    showError('Bridge span is too short (< 1 block). Move endpoints further apart.');
    return;
  }

  // 3. Check feasibility
  const feasibility = checkFeasibility(axis.span, axis.elevationDelta, sagRatio, curveType);
  if (!feasibility.feasible) {
    showError(
      `Bridge is too steep: elevation delta is ${Math.abs(axis.elevationDelta).toFixed(1)} blocks ` +
      `but max supported for this span (${Math.ceil(axis.span)} blocks) is ${feasibility.maxSupportedDelta}. ` +
      `Reduce the height difference or increase the horizontal distance.`
    );
    return;
  }

  // 4. Generate height profile
  const numColumns = Math.max(2, Math.ceil(axis.span));
  let profile;
  let archProfile = null;

  if (curveType === 'convex') {
    profile = catenaryProfile(axis.span, sagRatio, axis.startCenter.y, axis.endCenter.y, numColumns);
  } else {
    // 💡 INSIGHT: concave bridge = walking surface dips below the straight baseline.
    // We use the arch profile directly as the walkable surface — no flat deck, no fill.
    const result = parabolicArchProfile(axis.span, sagRatio, axis.startCenter.y, axis.endCenter.y, numColumns);
    profile = result.archY;
    archProfile = null;
  }

  // 5. Rasterize bridge footprint
  const footprint = rasterizeBridgeFootprint(axis);

  if (footprint.length === 0) {
    showError('Bridge footprint is empty — no blocks generated. Check your coordinates.');
    return;
  }

  // 6. Voxelize
  const result = voxelizeBridge({
    profile,
    footprint,
    axis,
    palette,
    curveType,
    archProfile,
  });

  if (result.blocks.length === 0) {
    showError('Voxelization produced no blocks. Try different parameters.');
    return;
  }

  // 7. Render
  appState.currentBlocks = result.blocks;
  renderBlocks(result.blocks);
  loadBlocks(result.blocks);

  // 8. Add transparent deck plane for convex bridges
  if (curveType === 'convex') {
    addConvexDeckPlane(profile, axis);
  }

  console.log(`Bridge generated: ${result.blocks.length} blocks, total error: ${result.totalError.toFixed(2)}`);
}

/** Exports the current bridge as a CSV download. */
function onExport() {
  if (appState.currentBlocks.length === 0) {
    showError('No bridge to export. Generate a bridge first.');
    return;
  }
  hideError();
  const csv = generateCSV(appState.currentBlocks);
  downloadCSV(csv);
}

/** Initializes the application: sets up renderers, binds events. */
function initApp() {
  const canvas3D = /** @type {HTMLCanvasElement} */ (document.getElementById('canvas-3d'));
  const canvas2D = /** @type {HTMLCanvasElement} */ (document.getElementById('canvas-2d'));
  const tooltip = /** @type {HTMLElement} */ (document.getElementById('tooltip-3d'));

  // Init renderers
  init3D(canvas3D);
  init2D(canvas2D);
  animate();

  // Button bindings
  document.getElementById('btn-generate').addEventListener('click', onGenerate);
  document.getElementById('btn-export').addEventListener('click', onExport);
  document.getElementById('btn-layer-prev').addEventListener('click', prevLayer);
  document.getElementById('btn-layer-next').addEventListener('click', nextLayer);

  // Sag ratio display
  const sagSlider = /** @type {HTMLInputElement} */ (document.getElementById('sag-ratio'));
  const sagOutput = document.getElementById('sag-ratio-value');
  sagSlider.addEventListener('input', () => {
    sagOutput.textContent = sagSlider.value;
  });

  // Raycasting tooltip
  canvas3D.addEventListener('mousemove', (e) => onMouseMove(e, canvas3D, tooltip));

  // Resize handling
  window.addEventListener('resize', () => {
    onResize3D();
    onResize2D(canvas2D);
  });

  // Splitter drag for resizing 2D/3D viewports
  initSplitter(canvas3D, canvas2D);

  // Load example values for quick testing
  populateExampleValues();
}

/** Fills inputs with sensible defaults so the user can click Generate immediately. */
function populateExampleValues() {
  const defaults = {
    a1x: 0, a1y: 64, a1z: 0,
    a2x: 0, a2y: 64, a2z: 4,
    b1x: 20, b1y: 64, b1z: 0,
    b2x: 20, b2y: 64, b2z: 4,
  };

  for (const [name, value] of Object.entries(defaults)) {
    const el = /** @type {HTMLInputElement} */ (document.querySelector(`input[name="${name}"]`));
    if (el && !el.value) {
      el.value = String(value);
    }
  }
}

/** Sets up the draggable splitter between the 3D and 2D viewports. */
function initSplitter(canvas3D, canvas2D) {
  const splitter = document.getElementById('splitter-h');
  const app = document.getElementById('app');
  if (!splitter || !app) return;

  let dragging = false;

  splitter.addEventListener('mousedown', (e) => {
    e.preventDefault();
    dragging = true;
    splitter.classList.add('active');
  });

  // 💡 INSIGHT: using document-level listeners so dragging works even when cursor leaves the splitter
  document.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const appRect = app.getBoundingClientRect();
    const totalH = appRect.height;
    const mouseY = e.clientY - appRect.top;
    const splitterH = 5;
    const minBottom = 100;
    const minTop = 100;
    const bottomH = Math.max(minBottom, Math.min(totalH - minTop - splitterH, totalH - mouseY));
    const topH = totalH - splitterH - bottomH;

    app.style.gridTemplateRows = `${topH}px ${splitterH}px ${bottomH}px`;
    onResize3D();
    onResize2D(canvas2D);
  });

  document.addEventListener('mouseup', () => {
    if (dragging) {
      dragging = false;
      splitter.classList.remove('active');
    }
  });
}

// Boot
document.addEventListener('DOMContentLoaded', initApp);
