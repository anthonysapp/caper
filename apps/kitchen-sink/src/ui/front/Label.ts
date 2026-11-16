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
    padY: 24,
    padX: 24,
    gap: 28,
    seal: 264,
    title: 134,
    titleTop: 12,
    titleBottom: 20,
    caps: 14,
    tracking: 0.12,
  },
  small: {
    w: 420,
    h: 120,
    pad: 5,
    radius: 6,
    rule: 2,
    padY: 6,
    padX: 10,
    gap: 8,
    seal: 98,
    title: 57,
    titleTop: 4,
    titleBottom: 6,
    caps: 8,
    tracking: 0.07,
  },
};
/** `.compact-lockup`, 240px wide. Narrower compacts scale down, wider ones keep these numbers. */
const COMPACT = {
  w: 240,
  h: 100,
  pad: 5,
  radius: 6,
  rule: 2,
  padY: 5,
  padX: 5,
  gap: 4,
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
    const tracking = lerp(FULL.small.tracking, FULL.large.tracking, t) * caps;

    const innerX = pad + rule + v('padX');
    const copyWidth = width - innerX * 2 - v('gap') - seal;

    const top = this.makeCaps('Fine pickled capers', caps, tracking);
    const bottom = this.makeCaps('A perfectly legitimate business', caps, tracking);
    if (Math.max(top.width, bottom.width) > copyWidth) {
      top.destroy();
      bottom.destroy();
      return false;
    }

    const title = this.makeTitle(v('title'));
    const copyCenterX = innerX + copyWidth / 2;
    const stack = top.height + v('titleTop') + title.height + v('titleBottom') + bottom.height;
    // The 11px caps floor can make the copy taller than the board's height; grow to fit.
    const height = Math.max(v('h'), stack + (pad + rule + v('padY')) * 2);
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
    this.addSeal(width - innerX - seal, (height - seal) / 2, seal);
    return true;
  }

  private buildCompact(width: number) {
    const s = Math.min(1, width / COMPACT.w);
    const height = COMPACT.h * s;
    const pad = COMPACT.pad * s;
    const rule = COMPACT.rule;
    const seal = COMPACT.seal * s;
    const innerX = pad + rule + COMPACT.padX * s;
    const copyWidth = width - innerX * 2 - COMPACT.gap * s - seal;

    this.drawPanel(width, height, COMPACT.radius, pad, rule);
    const title = this.makeTitle(COMPACT.title * s);
    const nodes: Text[] = [title];
    // The tagline stays when it fits at 12px (renders/D1-Phone.png); the 240px board compact has none.
    const tagline = this.makeCaps('A perfectly legitimate business', COMPACT.caps, COMPACT.tracking * COMPACT.caps);
    if (tagline.width <= copyWidth) {
      nodes.push(tagline);
    } else {
      tagline.destroy();
    }
    const gap = 2;
    const stack = nodes.reduce((sum, n) => sum + n.height, 0) + gap * (nodes.length - 1);
    let y = (height - stack) / 2;
    for (const node of nodes) {
      this.addChild(node);
      node.position.set(innerX + copyWidth / 2, y);
      y += node.height + gap;
    }
    this.addSeal(width - innerX - seal, (height - seal) / 2, seal, COMPACT.stem);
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

  private makeCaps(text: string, fontSize: number, letterSpacing: number): Text {
    const caps = this.make.text({
      text: text.toUpperCase(),
      style: { fontFamily: FONT_BODY, fontWeight: '600', fontSize, letterSpacing, fill: Front.ink },
    });
    caps.anchor.set(0.5, 0);
    return caps;
  }
}
