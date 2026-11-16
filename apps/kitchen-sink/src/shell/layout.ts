/**
 * Pure layout numbers for the shell (no Pixi, no Caper). The values come from the boards in
 * plan/the-front/boards/ so they live in one place.
 */

export type LayoutMode = 'phone' | 'desktop';

export interface ViewSize {
  width: number;
  height: number;
}

/** Below this width the shell uses the phone layout (the `stacked` breakpoint mode). */
export const PHONE_BELOW = 880;

export const layoutMode = (size: ViewSize): LayoutMode => (size.width < PHONE_BELOW ? 'phone' : 'desktop');

/** A row of equal cards: how many across, how wide each one is, and the gap between them. */
export interface CardRow {
  columns: number;
  cardWidth: number;
  gap: number;
}

export interface HomeLayout {
  mode: LayoutMode;
  width: number;
  height: number;
  /** Top bar height (56 desktop, 60 phone). The scroll area starts under it. */
  barHeight: number;
  /** Side gutter of the page. */
  padX: number;
  /** Gap between the bar and the hero. */
  padTop: number;
  /** Space under the last row, so it does not end flush with the window. */
  padBottom: number;
  /** Width between the side gutters. */
  contentWidth: number;
  /** "Today's specials" row (D1-Home `.featured-grid`). */
  specials: CardRow;
  /** The shelf grid (D1-Home `.grid-four`): 4 across from 1200px, 3 from 880px, 2 on phone. */
  grid: CardRow;
}

const row = (contentWidth: number, columns: number, gap: number): CardRow => ({
  columns,
  gap,
  cardWidth: Math.floor((contentWidth - gap * (columns - 1)) / columns),
});

export function layoutHome(size: ViewSize): HomeLayout {
  const mode = layoutMode(size);
  const phone = mode === 'phone';
  const padX = phone ? 16 : 36;
  const gap = phone ? 14 : 24;
  const contentWidth = Math.max(0, size.width - padX * 2);
  return {
    mode,
    width: size.width,
    height: size.height,
    barHeight: phone ? 60 : 56,
    padX,
    padTop: 8,
    padBottom: 36,
    contentWidth,
    specials: row(contentWidth, phone ? 1 : 3, gap),
    grid: row(contentWidth, size.width >= 1200 ? 4 : phone ? 2 : 3, gap),
  };
}

/**
 * Wraps cards into lines of `cards.columns`. Each line is as tall as its tallest card.
 * Returns each card's top-left relative to the grid origin, and the grid's total height.
 */
export function wrapCards(cards: CardRow, heights: number[]) {
  const positions: { x: number; y: number }[] = [];
  let y = 0;
  for (let start = 0; start < heights.length; start += cards.columns) {
    const line = heights.slice(start, start + cards.columns);
    line.forEach((_, col) => positions.push({ x: col * (cards.cardWidth + cards.gap), y }));
    y += Math.max(...line) + cards.gap;
  }
  return { positions, height: Math.max(0, y - cards.gap) };
}
