/**
 * CSV exporter: generates downloadable block list with coordinates and orientation.
 */

/**
 * Generates a CSV string from the voxelized block list.
 * Columns: x, y, z, block_type, orientation
 */
export function generateCSV(blocks) {
  if (!blocks || blocks.length === 0) return '';

  const header = 'x,y,z,block_type,orientation';
  const rows = blocks.map(block => {
    const orientation = formatOrientation(block.placement, block.facing);
    return `${block.x},${block.y},${block.z},${block.blockType},${orientation}`;
  });

  return [header, ...rows].join('\n');
}

/** Formats orientation as "placement[:facing]" or "none". */
function formatOrientation(placement, facing) {
  if (!placement || placement === 'none') return 'none';
  if (!facing || facing === 'none') return placement;
  // 💡 INSIGHT: using colon separator instead of comma to avoid breaking CSV column parsing
  return `${placement}:${facing}`;
}

/** Triggers a browser download of the CSV file. */
export function downloadCSV(csvContent, filename = 'bridge-blocks.csv') {
  if (!csvContent) return;

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
