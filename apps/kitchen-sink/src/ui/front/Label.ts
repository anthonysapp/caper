import { Front } from '@/theme';
import { FONT_BODY, FONT_TITLE } from '@/utils/Constants';
import { Container, defineUI } from '@caperjs/core';
import { GraphicsContext, type Text } from 'pixi.js';
// The required bundle loads .svg files as textures (only `loadAssets` sets parseAsGraphicsContext),
// so the garland's vector context is built from the asset's source text instead.
import garlandSvg from '../../../assets/required{m}/garland.svg?raw';

export const ui = defineUI({ id: 'label' });

export type LabelSize = 'full' | 'compact' | 'tile';

export interface LabelProps {
  size: LabelSize;
  width?: number;
}

/** Widths at which each size starts (F-Flourish board). */
const FULL_MIN = 420;
const COMPACT_MIN = 160;
/** Small-caps lines are never drawn under this size. */
const MIN_CAPS = 11;
const SHADOW = 6;
const TAGLINE = 'A perfectly legitimate game framework';
/** Most letter-spacing the full lockup's caps take (em) when they spread to fill their column. */
const CAPS_SPREAD = 0.2;

/**
 * Numbers from the `.lockup*` rules in plan/the-front/boards/F-Flourish.dc.html.
 * `large` is the 900px lockup, `small` the 420px `.full-lockup`; `full` widths in
 * between are interpolated, wider ones scale `large`.
 */
const FULL = {
  large: {
    w: 900,
    h: 330,
    pad: 10,
    radius: 10,
    rule: 3,
    padX: 24,
    seal: 264,
    title: 134,
    titleTop: 12,
    titleBottom: 20,
    caps: 14,
  },
  small: {
    w: 420,
    h: 120,
    pad: 5,
    radius: 6,
    rule: 2,
    padX: 10,
    seal: 98,
    title: 57,
    titleTop: 4,
    titleBottom: 6,
    caps: 8,
  },
};
/** `.compact-lockup`, 240px wide. Narrower compacts scale down, wider ones keep these numbers. */
const COMPACT = {
  w: 240,
  h: 100,
  pad: 5,
  radius: 6,
  rule: 2,
  padX: 6,
  seal: 74,
  /** Garland stem stroke in the 180-unit garland box (full draws the svg's own 2). */
  stem: 3.5,
  title: 43,
  /** 12, not MIN_CAPS: the compact is the phone home's label, and phone type is never under 12px. */
  caps: 12,
  tracking: 0.07,
};
/** `.brand-icon`: 40px Label square, 36px mascot, radius 8. */
const TILE = { w: 40, radius: 8, inset: 2 };

const DEFAULT_WIDTH: Record<LabelSize, number> = { full: FULL.large.w, compact: COMPACT.w, tile: TILE.w };
const ORDER: LabelSize[] = ['full', 'compact', 'tile'];

/** Garland contexts by stem stroke width (2 is the svg as drawn). */
const garlands = new Map<number, GraphicsContext>();

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The jar-label lockup: Label panel, hard Deep brine offset, Ink inner rule,
 * small caps, the Caprasimo wordmark and the mascot on the garland.
 * `full` (420px and up), `compact` (160 to 420px), `tile` (under 160px, mascot only).
 * A size whose small caps would fall under 11px drops to the next size down.
 */
export default class Label extends Container {
  readonly size: LabelSize;
  readonly labelWidth: number;
  labelHeight = 0;

  constructor(props: LabelProps = { size: 'full' }) {
    super();
    const width = Math.round(props.width ?? DEFAULT_WIDTH[props.size]);
    this.labelWidth = width;

    const allowed: LabelSize = width >= FULL_MIN ? 'full' : width >= COMPACT_MIN ? 'compact' : 'tile';
    let size = ORDER[Math.max(ORDER.indexOf(props.size), ORDER.indexOf(allowed))];
    if (size === 'full' && !this.buildFull(width)) {
      size = 'compact';
    }
    if (size === 'compact') {
      this.buildCompact(width);
    } else if (size === 'tile') {
      this.buildTile(width);
    }
    this.size = size;
  }

  /** Builds the full lockup; returns false (and builds nothing) if the small caps cannot fit. */
  private buildFull(width: number): boolean {
    const t = Math.min(1, Math.max(0, (width - FULL.small.w) / (FULL.large.w - FULL.small.w)));
    const k = width > FULL.large.w ? width / FULL.large.w : 1;
    const v = (key: keyof typeof FULL.large) => lerp(FULL.small[key], FULL.large[key], t) * k;

    const pad = v('pad');
    const rule = v('rule');
    const seal = v('seal');
    const caps = Math.max(MIN_CAPS, v('caps'));
    // One padding inside the rule on every side; the copy-to-mascot gap matches it.
    const inset = v('padX');
    const edge = pad + rule + inset;
    const copyWidth = width - edge * 2 - inset - seal;

    // The caps spread (up to 0.2em) so the column fills the room left of the mascot.
    const lines = this.fitCaps(['Fine pickled capers', TAGLINE], caps, CAPS_SPREAD, copyWidth);
    if (!lines) {
      return false;
    }
    const [top, bottom] = lines;

    const title = this.makeTitle(v('title'));
    const copyCenterX = edge + copyWidth / 2;
    // Caprasimo's line box carries more room above the caps than under the baseline, so the gap
    // under the wordmark is the board's larger one and the two read even.
    const stack = top.height + v('titleTop') + title.height + v('titleBottom') + bottom.height;
    // Grow past the board's height when the copy or the mascot would crowd the padding.
    const height = Math.max(v('h'), stack + edge * 2, seal + edge * 2);
    this.drawPanel(width, height, v('radius'), pad, rule);
    let y = (height - stack) / 2;
    for (const [node, after] of [
      [top, v('titleTop')],
      [title, v('titleBottom')],
      [bottom, 0],
    ] as [Text, number][]) {
      this.addChild(node);
      node.position.set(copyCenterX, y);
      y += node.height + after;
    }
    this.addSeal(width - edge - seal, (height - seal) / 2, seal);
    return true;
  }

  private buildCompact(width: number) {
    const s = Math.min(1, width / COMPACT.w);
    const pad = COMPACT.pad * s;
    const rule = COMPACT.rule;
    // One padding inside the rule on every side; the copy-to-mascot gap matches it.
    const inset = COMPACT.padX * s;
    const edge = pad + rule + inset;
    const seal = COMPACT.seal * s;
    const height = Math.max(COMPACT.h * s, seal + edge * 2);
    const copyWidth = width - edge * 2 - inset - seal;

    this.drawPanel(width, height, COMPACT.radius, pad, rule);
    const title = this.makeTitle(COMPACT.title * s);
    const nodes: Text[] = [title];
    // The tagline stays when it fits at 12px (renders/D1-Phone.png); the 240px board compact has none.
    const tagline = this.fitCaps([TAGLINE], COMPACT.caps, COMPACT.tracking, copyWidth);
    if (tagline) {
      nodes.push(tagline[0]);
    }
    const gap = 2;
    const stack = nodes.reduce((sum, n) => sum + n.height, 0) + gap * (nodes.length - 1);
    let y = (height - stack) / 2;
    for (const node of nodes) {
      this.addChild(node);
      node.position.set(edge + copyWidth / 2, y);
      y += node.height + gap;
    }
    this.addSeal(width - edge - seal, (height - seal) / 2, seal, COMPACT.stem);
  }

  private buildTile(width: number) {
    const s = width / TILE.w;
    this.add
      .graphics()
      .roundRect(0, 0, width, width, TILE.radius * s)
      .fill(Front.label);
    const inner = width - TILE.inset * 2 * s;
    const mascot = this.add.sprite({ asset: 'caper', anchor: 0.5, x: width / 2, y: width / 2 });
    mascot.scale.set(inner / mascot.texture.width);
    this.labelHeight = width;
  }

  private drawPanel(width: number, height: number, radius: number, pad: number, rule: number) {
    this.labelHeight = height;
    this.add
      .graphics()
      .roundRect(SHADOW, SHADOW, width, height, radius)
      .fill(Front.deepBrine)
      .roundRect(0, 0, width, height, radius)
      .fill(Front.label)
      .rect(pad + rule / 2, pad + rule / 2, width - pad * 2 - rule, height - pad * 2 - rule)
      .stroke({ width: rule, color: Front.ink });
  }

  /** Garland behind, mascot in front at 90% of the seal square (`.mascot-seal`). */
  private addSeal(x: number, y: number, seal: number, stem = 2) {
    let garland = garlands.get(stem);
    if (!garland) {
      // The stems are the svg's only stroke-width="2" paths (the berries are 1.5).
      garland = new GraphicsContext().svg(garlandSvg.replace(/stroke-width="2"/g, `stroke-width="${stem}"`));
      garlands.set(stem, garland);
    }
    // Svg centres its pivot on the drawn bounds; map the 180-unit viewBox onto the seal square.
    // Pixi's svg parser drops the `<g transform>` that mirrors the right stem, so the right
    // stem is a second Svg flipped about x = 90.
    const s = seal / 180;
    const left = this.add.svg({ ctx: garland });
    left.scale.set(s);
    left.position.set(x + left.pivot.x * s, y + left.pivot.y * s);
    const right = this.add.svg({ ctx: garland });
    right.scale.set(-s, s);
    right.position.set(x + (180 - right.pivot.x) * s, y + right.pivot.y * s);

    const mascot = this.add.sprite({ asset: 'caper', anchor: 0.5, x: x + seal / 2, y: y + seal / 2 });
    mascot.scale.set((seal * 0.9) / mascot.texture.width);
  }

  private makeTitle(fontSize: number): Text {
    const title = this.make.text({
      text: 'Caper',
      style: { fontFamily: FONT_TITLE, fontSize, lineHeight: fontSize * 1.02, fill: Front.ink },
    });
    title.anchor.set(0.5, 0);
    return title;
  }

  /**
   * Small-caps lines at `fontSize` with up to `tracking` em of letter-spacing, all with the same
   * spacing, tightened (never shrunk) until the widest fits `width`. Null when they cannot fit.
   */
  private fitCaps(texts: string[], fontSize: number, tracking: number, width: number): Text[] | null {
    const lines = texts.map((text) => this.makeCaps(text, fontSize, 0));
    const room = Math.min(...lines.map((line) => (width - line.width) / Math.max(1, (line.text as string).length)));
    if (room < 0) {
      lines.forEach((line) => line.destroy());
      return null;
    }
    const spacing = Math.min(tracking * fontSize, room);
    lines.forEach((line) => (line.style.letterSpacing = spacing));
    return lines;
  }

  private makeCaps(text: string, fontSize: number, letterSpacing: number): Text {
    const caps = this.make.text({
      text: text.toUpperCase(),
      style: { fontFamily: FONT_BODY, fontWeight: '600', fontSize, letterSpacing, fill: Front.ink },
    });
    caps.anchor.set(0.5, 0);
    return caps;
  }
}
