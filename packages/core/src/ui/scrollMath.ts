/** The furthest a viewport can move along its content. */
export function maxScroll(contentSize: number, viewSize: number): number {
  return Math.max(0, contentSize - viewSize);
}

export function clampScroll(pos: number, contentSize: number, viewSize: number): number {
  return Math.max(0, Math.min(pos, maxScroll(contentSize, viewSize)));
}

/** Decay a velocity measured in local units per millisecond. */
export function stepInertia(velocity: number, dtMs: number): number {
  return velocity * Math.pow(0.92, Math.max(0, dtMs) / (1000 / 60));
}

/** Return the nearest scroll that makes a child's bounds visible. */
export function scrollToReveal(
  childStart: number,
  childEnd: number,
  scroll: number,
  viewSize: number,
  padding: number,
): number {
  const inset = Math.max(0, padding);
  // A child larger than the view that already fills it.
  if (childStart <= scroll && childEnd >= scroll + viewSize) return scroll;
  if (childStart < scroll + inset || childEnd - childStart > viewSize) return childStart - inset;
  if (childEnd > scroll + viewSize - inset) return childEnd - viewSize + inset;
  return scroll;
}
