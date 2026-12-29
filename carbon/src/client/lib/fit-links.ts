/**
 * How many links a bar shows. All of them when they fit, else as many as leave
 * room for the More button that holds the rest. Sizes are along the bar: widths
 * in a bar at the top, heights in one at the left.
 */
export function fitLinks(space: number, sizes: number[], gap: number, more: number): number {
  const all = sizes.reduce((sum, size) => sum + size + gap, -gap);
  if (all <= space) return sizes.length;
  let used = more;
  let count = 0;
  for (const size of sizes) {
    used += size + gap;
    if (used > space) break;
    count += 1;
  }
  return count;
}
