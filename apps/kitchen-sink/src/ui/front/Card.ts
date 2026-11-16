import { catalog, type CatalogEntry } from '@/shell/catalog';
import { Front } from '@/theme';
import { FONT_BODY, FONT_TITLE } from '@/utils/Constants';
import { Container, Focusable, Interactive, Signal } from '@caperjs/core';
import { type Graphics, Matrix, Rectangle, type Sprite } from 'pixi.js';
import Seal from './Seal';
import Tag from './Tag';
import { cardTexture } from './textures';

export type CardSize = 'special' | 'shelf' | 'phone' | 'phoneSpecial';

export interface CardProps {
  entry: CatalogEntry;
  size: CardSize;
  /** Card width; defaults to the board's width for the size (440 / 324 / 172 / 358). */
  width?: number;
  /** Job number; defaults to the entry's position in the catalog. */
  job?: number;
}

interface SizeSpec {
  width: number;
  /** Thumb height / width. Shelf and phone are 8:5; the specials row draws a 200px thumb at 440. */
  thumb: number;
  padTop: number;
  padX: number;
  padBottom: number;
  minCopy: number;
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
 * Numbers from `.card`, `.featured-grid`, `.grid-four` and `.phone .grid-two` in D1-Home / D1-Phone.
 * `phoneSpecial` is D1-Phone's one large "Today's special" (`main > .card`: 180px thumb, 90px copy).
 */
const SIZES: Record<CardSize, SizeSpec> = {
  special: {
    width: 440,
    thumb: 200 / 440,
    padTop: 12,
    padX: 18,
    padBottom: 6,
    minCopy: 74,
    title: 28,
    titleGap: 6,
    blurb: 16,
    seal: 58,
    sealRight: 14,
    sealTop: -44,
    tag: { x: 12, y: 12, compact: false },
    caps: 11,
  },
  shelf: {
    width: 324,
    thumb: 5 / 8,
    padTop: 8,
    padX: 16,
    padBottom: 8,
    minCopy: 78,
    title: 23,
    titleGap: 4,
    blurb: 15,
    seal: 46,
    sealRight: 10,
    sealTop: -31,
    tag: { x: 12, y: 12, compact: false },
    caps: 11,
  },
  phone: {
    width: 172,
    thumb: 5 / 8,
    padTop: 16,
    padX: 12,
    padBottom: 12,
    minCopy: 120,
    title: 19,
    titleGap: 7,
    blurb: 14,
    seal: 46,
    sealRight: 9,
    sealTop: -31,
    tag: { x: 7, y: 7, compact: true },
    caps: 12,
  },
  phoneSpecial: {
    width: 358,
    thumb: 180 / 358,
    padTop: 15,
    padX: 16,
    padBottom: 15,
    minCopy: 90,
    title: 28,
    titleGap: 8,
    blurb: 15,
    seal: 58,
    sealRight: 14,
    sealTop: -39,
    tag: { x: 12, y: 12, compact: false },
    caps: 12,
  },
};

const RADIUS = 10;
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
    const copyWidth = width - spec.padX * 2;
    const title = this.make.text({
      text: entry.name,
      style: {
        fontFamily: FONT_TITLE,
        fontSize: spec.title,
        lineHeight: Math.round(spec.title * 1.06),
        fill: Front.ink,
        wordWrap: true,
        wordWrapWidth: copyWidth,
      },
    });
    const blurb = this.make.text({
      text: entry.blurb,
      style: {
        fontFamily: FONT_BODY,
        fontSize: spec.blurb,
        lineHeight: Math.round(spec.blurb * 1.25),
        fill: Front.ink,
        wordWrap: true,
        wordWrapWidth: copyWidth,
      },
    });
    const copyHeight = Math.max(
      spec.minCopy,
      Math.ceil(spec.padTop + title.height + spec.titleGap + blurb.height + spec.padBottom),
    );
    this.cardHeight = thumbHeight + copyHeight;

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

  /** The hover / focus look: ring on, shadow at 10,10. */
  get highlighted() {
    return this._highlighted;
  }

  set highlighted(value: boolean) {
    this._highlighted = value;
    this.ring.visible = value;
    this.bg.texture = cardTexture(this, this.cardWidth, this.cardHeight, value);
  }

  click() {
    this.onSelect.emit(this.entry);
  }
}
