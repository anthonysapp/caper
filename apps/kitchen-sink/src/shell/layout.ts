/**
 * Pure layout numbers for the shell (no Pixi, no Caper). The values come from the boards in
 * plan/the-front/boards/ so they live in one place.
 */

export type LayoutMode = 'phone' | 'desktop';

/**
 * The shell's spacing scale. Every gap, gutter and padding in the home, the demo frame and the
 * front kit comes from here, so the rhythm stays consistent (phone takes the smaller steps).
 */
export const space = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 28,
  xxxl: 40,
  page: 48,
} as const;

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
  /**
   * Every scene card, specials and shelf alike: 3 across from 1200px, 2 from 880px, 2 on phone.
   * The specials row is the first `columns` cards.
   */
  cards: CardRow;
}

const row = (contentWidth: number, columns: number, gap: number): CardRow => ({
  columns,
  gap,
  cardWidth: Math.floor((contentWidth - gap * (columns - 1)) / columns),
});

export function layoutHome(size: ViewSize): HomeLayout {
  const mode = layoutMode(size);
  const phone = mode === 'phone';
  const padX = phone ? space.lg : space.page;
  const gap = phone ? space.md : space.xxl;
  const contentWidth = Math.max(0, size.width - padX * 2);
  return {
    mode,
    width: size.width,
    height: size.height,
    barHeight: phone ? 60 : 56,
    padX,
    padTop: space.lg,
    padBottom: space.page,
    contentWidth,
    cards: row(contentWidth, size.width >= 1200 ? 3 : 2, gap),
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

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DemoLayout {
  mode: LayoutMode;
  width: number;
  height: number;
  /** Top bar height (56 desktop, 60 phone). */
  barHeight: number;
  /** Outer edge of the Label frame ring around the stage. */
  frame: Rect;
  /** Width of the Label frame ring (12 desktop, 8 phone). */
  frameBorder: number;
  /** The live stage: the hole in the matte (the frame minus its border). */
  stage: Rect;
  /** Desktop: the right-hand Label card. Phone: the scroll viewport under the stage block. */
  panel: Rect;
  /** Bottom nav strip (back, previous, next). Phone: none (zero height at the bottom edge); the
   * previous / next pills scroll with the panel instead. */
  strip: Rect;
}

/** D1-Demo `.demo-main` / `.demo-footer` (with more air): 16px above, 20px sides, 20px gap, 440 panel, 12 frame, 44 strip. */
const DEMO = { top: space.md, gutter: space.lg, gap: space.lg, panel: 440, frame: 12, strip: 44 };
/**
 * F-PhoneDemo `.phone-demo` (with more air): 16px above, 20px sides, an 8px frame, 20 to the job. The board's stage block is
 * 250 high; on taller screens it grows to 40% of the height (plan, "The phone switch"), because most demos
 * need more than 234px of stage. Never more than 45% of the height, so the panel keeps its room.
 */
const PHONE_DEMO = {
  top: space.md,
  gutter: space.lg,
  gap: space.lg,
  stage: 250,
  stageShare: 0.4,
  maxStageShare: 0.45,
  frame: 8,
};

const inset = (r: Rect, by: number): Rect => ({
  x: r.x + by,
  y: r.y + by,
  width: Math.max(0, r.width - by * 2),
  height: Math.max(0, r.height - by * 2),
});

/**
 * The demo frame: stage on the left and the panel on the right with the nav strip along the bottom
 * (desktop), or the stage block on top with the panel scrolling under it to the bottom edge (phone).
 */
export function layoutDemo(size: ViewSize): DemoLayout {
  const mode = layoutMode(size);
  const { width, height } = size;
  if (mode === 'desktop') {
    const barHeight = 56;
    const top = barHeight + DEMO.top;
    const strip = { x: 0, y: height - DEMO.strip, width, height: DEMO.strip };
    const frame = {
      x: DEMO.gutter,
      y: top,
      width: Math.max(0, width - DEMO.gutter * 2 - DEMO.gap - DEMO.panel),
      height: Math.max(0, strip.y - top),
    };
    return {
      mode,
      width,
      height,
      barHeight,
      frame,
      frameBorder: DEMO.frame,
      stage: inset(frame, DEMO.frame),
      panel: { x: frame.x + frame.width + DEMO.gap, y: top, width: DEMO.panel, height: frame.height },
      strip,
    };
  }
  const barHeight = 60;
  const top = barHeight + PHONE_DEMO.top;
  const strip = { x: 0, y: height, width, height: 0 };
  const frame = {
    x: PHONE_DEMO.gutter,
    y: top,
    width: Math.max(0, width - PHONE_DEMO.gutter * 2),
    height: Math.round(
      Math.min(Math.max(PHONE_DEMO.stage, height * PHONE_DEMO.stageShare), height * PHONE_DEMO.maxStageShare),
    ),
  };
  const panelTop = frame.y + frame.height + PHONE_DEMO.gap;
  return {
    mode,
    width,
    height,
    barHeight,
    frame,
    frameBorder: PHONE_DEMO.frame,
    stage: inset(frame, PHONE_DEMO.frame),
    panel: { x: frame.x, y: panelTop, width: frame.width, height: Math.max(0, strip.y - panelTop) },
    strip,
  };
}
