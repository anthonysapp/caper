import { catalog, type CatalogEntry } from '@/shell/catalog';
import { Front } from '@/theme';
import { FONT_BODY, FONT_TITLE } from '@/utils/Constants';
import { Container, Focusable, Interactive, Signal } from '@caperjs/core';
import { space } from '@/shell/layout';
import { CanvasTextMetrics, type Graphics, Matrix, Rectangle, type Sprite, TextStyle } from 'pixi.js';
import Seal from './Seal';
import Tag from './Tag';
import { cardTexture } from './textures';

export type CardSize = 'shelf' | 'phone';

export interface CardProps {
  entry: CatalogEntry;
  size: CardSize;
  /** Card width; defaults to the size's width (426 / 167). */
  width?: number;
  /** Height of the Label copy block; defaults to `Card.copyHeight(size, width)`, the same for every card. */
  copyHeight?: number;
  /** Job number; defaults to the entry's position in the catalog. */
  job?: number;
}

interface SizeSpec {
  width: number;
  /** Thumb height / width (8:5). */
  thumb: number;
  padTop: number;
  padX: number;
  padBottom: number;
  title: number;
  titleGap: number;
  blurb: number;
  seal: number;
  sealRight: number;
  sealTop: number;
  tag: { x: number; y: number; compact: boolean };
  /** Small caps (seal "JOB", tag): 11 on desktop, 12 on phone. */
  caps: number;
}

/**
 * One card for every scene (the specials row is the first row of the same cards). `shelf` is the
 * desktop card (three across from 1200px, two from 880px), `phone` the two-across phone card.
 */
const SIZES: Record<CardSize, SizeSpec> = {
  shelf: {
    width: 426,
    thumb: 5 / 8,
    padTop: space.md,
    padX: space.lg,
    padBottom: space.md,
    title: 25,
    titleGap: space.xs,
    blurb: 16,
    seal: 52,
    sealRight: space.sm,
    sealTop: -36,
    tag: { x: space.md, y: space.md, compact: false },
    caps: 11,
  },
  phone: {
    width: 167,
    thumb: 5 / 8,
    padTop: space.md,
    padX: space.sm,
    padBottom: space.md,
    title: 19,
    titleGap: space.xs,
    blurb: 14,
    seal: 46,
    sealRight: 9,
    sealTop: -31,
    tag: { x: space.xs, y: space.xs, compact: true },
    caps: 12,
  },
};

/** Name and one-liner styles for a card of `spec` whose copy is `copyWidth` wide. */
const copyStyles = (spec: SizeSpec, copyWidth: number) => ({
  title: new TextStyle({
    fontFamily: FONT_TITLE,
    fontSize: spec.title,
    lineHeight: Math.round(spec.title * 1.06),
    fill: Front.ink,
    wordWrap: true,
    wordWrapWidth: copyWidth,
  }),
  blurb: new TextStyle({
    fontFamily: FONT_BODY,
    fontSize: spec.blurb,
    lineHeight: Math.round(spec.blurb * 1.25),
    fill: Front.ink,
    wordWrap: true,
    wordWrapWidth: copyWidth,
  }),
});

const RADIUS = 10;
/** A slim edge all the way round, so a dark thumbnail never melts into the Brine page. */
const OUTLINE = { width: 1.5, color: Front.sage, alpha: 0.6 };
const RING = 3;
const RING_OFFSET = 4;

const _Base = Focusable(Interactive(Container));

/**
 * Jar-label tile: thumbnail (texture fill, rounded corners, no mask), Label copy block with
 * Caprasimo name and one-liner, a `Seal` over the seam and a `Tag` when experimental.
 * Hover and keyboard focus: 3px Caper ring and the shadow grows to 10,10. The whole card is the
 * hit target; Enter / Space (via the focus manager) and taps emit `onSelect`.
 */
export default class Card extends _Base {
  /** Draws its own focus ring; the app outliner skips it (src/ui/ExampleOutliner.ts). */
  readonly ownFocusRing = true;
  onSelect = new Signal<(entry: CatalogEntry) => void>();
  readonly entry: CatalogEntry;
  readonly cardWidth: number;
  readonly cardHeight: number;
  private bg: Sprite;
  private ring: Graphics;
  private outline: Graphics;
  private _highlighted = false;

  constructor(props: CardProps) {
    super();
    const { entry, size } = props;
    const spec = SIZES[size];
    const width = Math.round(props.width ?? spec.width);
    this.entry = entry;
    this.cardWidth = width;
    this.cursor = 'pointer';
    this.accessibleTitle = entry.name;

    const thumbHeight = Math.round(width * spec.thumb);
    const styles = copyStyles(spec, width - spec.padX * 2);
    const title = this.make.text({ text: entry.name, style: styles.title });
    const blurb = this.make.text({ text: entry.blurb, style: styles.blurb });
    this.cardHeight = thumbHeight + (props.copyHeight ?? Card.copyHeight(size, width));

    this.bg = this.add.sprite({ asset: cardTexture(this, width, this.cardHeight) });

    // Thumb: edge to edge, all four corners at the card's radius; the copy block covers the bottom two.
    const texture = this.make.texture({ asset: `thumbs/${entry.id}` });
    const scale = Math.max(width / texture.width, thumbHeight / texture.height);
    const matrix = new Matrix()
      .scale(scale, scale)
      .translate((width - texture.width * scale) / 2, (thumbHeight - texture.height * scale) / 2);
    this.add
      .graphics()
      .roundRect(0, 0, width, thumbHeight + RADIUS, RADIUS)
      .fill({ texture, matrix, textureSpace: 'global' })
      .rect(0, thumbHeight, width, RADIUS)
      .fill(Front.label);

    this.add.existing(title).position.set(spec.padX, thumbHeight + spec.padTop);
    this.add.existing(blurb).position.set(spec.padX, title.y + title.height + spec.titleGap);

    const job = props.job ?? catalog.findIndex((e) => e.id === entry.id) + 1;
    const seal = this.add.existing(new Seal({ job, size: spec.seal, capsSize: spec.caps }));
    seal.position.set(width - spec.sealRight - spec.seal, thumbHeight + spec.sealTop);

    if (entry.experimental) {
      this.add
        .existing(new Tag({ compact: spec.tag.compact, fontSize: spec.caps }))
        .position.set(spec.tag.x, spec.tag.y);
    }

    // Just outside the card's edge; the hover / focus ring replaces it.
    const o = OUTLINE.width / 2;
    this.outline = this.add
      .graphics()
      .roundRect(-o, -o, width + o * 2, this.cardHeight + o * 2, RADIUS + o)
      .stroke(OUTLINE);

    // Last, so the ring closes over the offset shadow block on all four sides.
    this.ring = this.add.graphics();
    this.ring
      .roundRect(
        -RING_OFFSET - RING / 2,
        -RING_OFFSET - RING / 2,
        width + (RING_OFFSET + RING / 2) * 2,
        this.cardHeight + (RING_OFFSET + RING / 2) * 2,
        RADIUS + RING_OFFSET,
      )
      .stroke({ width: RING, color: Front.caper });
    this.ring.visible = false;

    this.hitArea = new Rectangle(0, 0, width, this.cardHeight);
    this.on('pointerover', () => (this.highlighted = true));
    this.on('pointerout', () => (this.highlighted = false));
  }

  /**
   * The copy block height shared by every card of `size` at `width`: room for the tallest name plus
   * one-liner in the catalog, and never less than a one-line name over a two-line one-liner.
   */
  static copyHeight(size: CardSize, width?: number): number {
    const spec = SIZES[size];
    const styles = copyStyles(spec, Math.round(width ?? spec.width) - spec.padX * 2);
    const measure = (text: string, style: TextStyle) => CanvasTextMetrics.measureText(text, style).height;
    const floor = Number(styles.title.lineHeight) + Number(styles.blurb.lineHeight) * 2;
    const tallest = Math.max(
      floor,
      ...catalog.map((entry) => measure(entry.name, styles.title) + measure(entry.blurb, styles.blurb)),
    );
    return Math.ceil(spec.padTop + spec.titleGap + spec.padBottom + tallest);
  }

  /** The hover / focus look: ring on, shadow at 10,10. */
  get highlighted() {
    return this._highlighted;
  }

  set highlighted(value: boolean) {
    this._highlighted = value;
    this.ring.visible = value;
    this.outline.visible = !value;
    this.bg.texture = cardTexture(this, this.cardWidth, this.cardHeight, value);
  }

  click() {
    this.onSelect.emit(this.entry);
  }
}
