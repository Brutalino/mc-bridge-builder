/**
 * Three.js 3D renderer: scene setup, block meshes, orbital camera, raycasting hover.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/** @type {import('./voxelizer.js').VoxelBlock[]} */
let currentBlocks = [];

/** @type {{ scene: THREE.Scene, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer, controls: OrbitControls, raycaster: THREE.Raycaster, bridgeGroup: THREE.Group, grid: THREE.GridHelper, hoverOutline: THREE.LineSegments | null, deckPlane: THREE.Mesh | null } | null} */
let state = null;

/** Color map for block types. */
const BLOCK_COLORS = {
  full: 0x808080,
  slab: 0xc0b040,
  stair: 0x9070b0,
  trapdoor: 0x50b880,
};

/** Block height dimensions for mesh sizing. */
const BLOCK_HEIGHTS = {
  full: 1.0,
  slab: 0.5,
  stair: 0.5,
  trapdoor: 0.1875,
};

/** Initializes the 3D scene, camera, renderer, and controls. */
export function init3D(canvas) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0a1a);

  // Lighting
  const ambient = new THREE.AmbientLight(0xffffff, 0.6);
  scene.add(ambient);
  const directional = new THREE.DirectionalLight(0xffffff, 0.8);
  directional.position.set(50, 100, 50);
  scene.add(directional);

  // Camera
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
  camera.position.set(20, 30, 20);

  // Renderer
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const rect = canvas.parentElement.getBoundingClientRect();
  renderer.setSize(rect.width, rect.height);
  renderer.setPixelRatio(window.devicePixelRatio);
  camera.aspect = rect.width / rect.height;
  camera.updateProjectionMatrix();

  // Controls
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;

  // Raycaster
  const raycaster = new THREE.Raycaster();

  // Bridge group
  const bridgeGroup = new THREE.Group();
  scene.add(bridgeGroup);

  // Grid helper for reference (repositioned when bridge is rendered)
  const grid = new THREE.GridHelper(100, 100, 0x333355, 0x222244);
  scene.add(grid);

  state = { scene, camera, renderer, controls, raycaster, bridgeGroup, grid, hoverOutline: null, deckPlane: null };
  return state;
}

/** Renders the given voxel blocks as colored box meshes in the 3D scene. */
export function renderBlocks(blocks) {
  if (!state) return;
  clearScene();
  currentBlocks = blocks;

  // Shared geometries for performance
  const geometries = {
    full: new THREE.BoxGeometry(1, 1, 1),
    slab: new THREE.BoxGeometry(1, 0.5, 1),
    stair: new THREE.BoxGeometry(1, 0.5, 1),
    trapdoor: new THREE.BoxGeometry(1, 0.1875, 1),
  };

  // Shared materials
  const materials = {};
  for (const [type, color] of Object.entries(BLOCK_COLORS)) {
    materials[type] = new THREE.MeshLambertMaterial({ color });
  }

  for (const block of blocks) {
    const geo = geometries[block.blockType] || geometries.full;
    const mat = materials[block.blockType] || materials.full;
    const mesh = new THREE.Mesh(geo, mat);

    const h = BLOCK_HEIGHTS[block.blockType] || 1.0;
    mesh.position.set(block.x + 0.5, block.y + h / 2, block.z + 0.5);

    // Store MC coords for raycasting tooltip
    mesh.userData = {
      mcX: block.x,
      mcY: block.y,
      mcZ: block.z,
      blockType: block.blockType,
      placement: block.placement,
      facing: block.facing,
    };

    state.bridgeGroup.add(mesh);
  }

  // Center camera on the bridge
  if (blocks.length > 0) {
    centerCameraOnBridge(blocks);
  }
}

/** Centers the orbit camera target on the bridge centroid and repositions the grid. */
function centerCameraOnBridge(blocks) {
  let sumX = 0, sumY = 0, sumZ = 0;
  let minY = Infinity;
  for (const b of blocks) {
    sumX += b.x;
    sumY += b.y;
    sumZ += b.z;
    if (b.y < minY) minY = b.y;
  }
  const n = blocks.length;
  const cx = sumX / n, cy = sumY / n, cz = sumZ / n;

  // 💡 INSIGHT: GridHelper is centered at its position — move it under the bridge
  // so the reference plane is visible at the bridge's base elevation.
  if (state.grid) {
    state.grid.position.set(cx, minY, cz);
  }

  state.controls.target.set(cx, cy, cz);
  state.camera.position.set(cx + 20, cy + 15, cz + 20);
  state.controls.update();
}

/** Handles mouse move for hover tooltip via raycasting. */
export function onMouseMove(event, canvas, tooltip) {
  if (!state || currentBlocks.length === 0) {
    tooltip.classList.add('hidden');
    return;
  }

  const rect = canvas.getBoundingClientRect();
  const mouse = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  );

  state.raycaster.setFromCamera(mouse, state.camera);
  const intersects = state.raycaster.intersectObjects(state.bridgeGroup.children);

  if (intersects.length > 0) {
    const hit = intersects[0].object;
    const data = hit.userData;
    tooltip.textContent = `[${data.mcX}, ${data.mcY}, ${data.mcZ}] ${data.blockType}`;
    tooltip.style.left = (event.clientX - rect.left + 12) + 'px';
    tooltip.style.top = (event.clientY - rect.top + 12) + 'px';
    tooltip.classList.remove('hidden');
    showHoverOutline(hit);
  } else {
    tooltip.classList.add('hidden');
    removeHoverOutline();
  }
}

/** Shows a wireframe outline around the given mesh to highlight it on hover. */
function showHoverOutline(mesh) {
  if (!state) return;
  removeHoverOutline();
  // 💡 INSIGHT: EdgesGeometry extracts only the hard edges (not diagonals) of a BoxGeometry,
  // producing a clean wireframe cube outline instead of a fully triangulated wireframe.
  const edges = new THREE.EdgesGeometry(mesh.geometry);
  const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xffff00, linewidth: 2 }));
  line.position.copy(mesh.position);
  line.rotation.copy(mesh.rotation);
  line.scale.copy(mesh.scale);
  state.scene.add(line);
  state.hoverOutline = line;
}

/** Removes the current hover outline from the scene. */
function removeHoverOutline() {
  if (!state || !state.hoverOutline) return;
  state.scene.remove(state.hoverOutline);
  state.hoverOutline.geometry.dispose();
  state.hoverOutline.material.dispose();
  state.hoverOutline = null;
}

/** Handles canvas resize to maintain correct aspect ratio. */
export function onResize() {
  if (!state) return;
  const parent = state.renderer.domElement.parentElement;
  if (!parent) return;
  const rect = parent.getBoundingClientRect();
  state.renderer.setSize(rect.width, rect.height);
  state.camera.aspect = rect.width / rect.height;
  state.camera.updateProjectionMatrix();
}

/** Animation loop — call once, runs continuously. */
export function animate() {
  if (!state) return;
  requestAnimationFrame(animate);
  state.controls.update();
  state.renderer.render(state.scene, state.camera);
}

/** Adds a semi-transparent deck plane above a convex bridge to visualize the flat reference. */
export function addConvexDeckPlane(profile, axis) {
  if (!state) return;
  removeDeckPlane();

  const peakY = Math.max(...profile);
  const { startCenter, endCenter, span, width } = axis;
  const cx = (startCenter.x + endCenter.x) / 2;
  const cz = (startCenter.z + endCenter.z) / 2;

  // 💡 INSIGHT: PlaneGeometry is created in XZ by rotating -π/2 around X, then rotating
  // by the bridge angle around Y so the deck aligns with the bridge direction.
  const planeGeo = new THREE.PlaneGeometry(span + 2, width + 2);
  const planeMat = new THREE.MeshBasicMaterial({
    color: 0x4488ff,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(planeGeo, planeMat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = -axis.angle;
  mesh.position.set(cx + 0.5, peakY + 0.5, cz + 0.5);

  state.scene.add(mesh);
  state.deckPlane = mesh;
}

/** Removes the deck reference plane if present. */
function removeDeckPlane() {
  if (!state || !state.deckPlane) return;
  state.scene.remove(state.deckPlane);
  state.deckPlane.geometry.dispose();
  state.deckPlane.material.dispose();
  state.deckPlane = null;
}

/** Clears all bridge meshes from the scene, disposing shared resources only once. */
export function clearScene() {
  if (!state) return;
  removeDeckPlane();
  removeHoverOutline();
  // Collect unique geometries/materials before disposing to avoid double-dispose on shared objects
  const geos = new Set();
  const mats = new Set();
  for (const child of state.bridgeGroup.children) {
    if (child.geometry) geos.add(child.geometry);
    if (child.material) mats.add(child.material);
  }
  state.bridgeGroup.clear();
  geos.forEach(g => g.dispose());
  mats.forEach(m => m.dispose());
  currentBlocks = [];
}
