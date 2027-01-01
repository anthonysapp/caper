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
  const start = childStart - inset;
  const end = childEnd - viewSize + inset;
  // For a child larger than the view, the start comes first: any position from its start to its end is fine.
  return Math.max(Math.min(start, end), Math.min(scroll, Math.max(start, end)));
}
