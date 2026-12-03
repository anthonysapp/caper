import { Front } from '@/theme';
import { FONT_BODY } from '@/utils/Constants';
import { Container, Focusable, Interactive, Signal } from '@caperjs/core';
import { type Graphics, Rectangle, type Text } from 'pixi.js';

export type LinkArrow = 'ne' | 'left' | 'right';

export interface LinkProps {
  text: string;
  fontSize?: number;
  fontWeight?: '400' | '600' | '700';
  color?: number;
  underline?: boolean;
  /** Drawn as strokes, not glyphs (Familjen Grotesk's arrow coverage is unconfirmed). `left` sits before the text. */
  arrow?: LinkArrow;
  /** Focus ring colour: Caper green on Brine (default), Ink on Label. */
  ring?: number;
}

const HEIGHT = 44;

const _Base = Focusable(Interactive(Container));

/** A text link with a 44px-high hit area ("Docs", "GitHub ↗", "View source ↗", "Show all N lines"). */
export default class Link extends _Base {
  /** Draws its own focus ring; the app outliner skips it (src/ui/ExampleOutliner.ts). */
  readonly ownFocusRing = true;
  onPress = new Signal<() => void>();
  linkWidth = 0;
  readonly linkHeight = HEIGHT;
  private props: LinkProps;
  private ringGfx: Graphics;
  private marks: Graphics;
  private labelText: Text;

  constructor(props: LinkProps) {
    super();
    this.props = props;
    this.cursor = 'pointer';
    this.ringGfx = this.add.graphics();
    this.marks = this.add.graphics();
    this.labelText = this.add.text({
      text: props.text,
      style: {
        fontFamily: FONT_BODY,
        fontSize: props.fontSize ?? 16,
        fontWeight: props.fontWeight ?? '400',
        fill: props.color ?? Front.label,
      },
    });
    this.layoutLink();
    this.on('pointerover', () => (this.ringGfx.visible = this.app.focus.active));
    this.on('pointerout', () => (this.ringGfx.visible = false));
  }

  get text() {
    return this.labelText.text;
  }

  set text(value: string) {
    this.labelText.text = value;
    this.layoutLink();
  }

  click() {
    this.onPress.emit();
  }

  private layoutLink() {
    const { arrow, underline } = this.props;
    const fontSize = this.props.fontSize ?? 16;
    const color = this.props.color ?? Front.label;
    const s = Math.round(fontSize * 0.6);
    const gap = Math.round(fontSize * 0.25);
    const head = s * 0.45;
    const midY = HEIGHT / 2;
    const textX = arrow === 'left' ? s + gap : 0;
    this.accessibleTitle = this.labelText.text;
    this.labelText.position.set(textX, (HEIGHT - this.labelText.height) / 2);
    let width = textX + Math.ceil(this.labelText.width);

    const g = this.marks.clear();
    if (arrow === 'ne') {
      const x = width + gap;
      const y = midY + s / 2;
      g.moveTo(x, y).lineTo(x + s, y - s);
      g.moveTo(x + s - head, y - s)
        .lineTo(x + s, y - s)
        .lineTo(x + s, y - s + head);
      width = x + s;
    } else if (arrow === 'right') {
      const x = width + gap;
      g.moveTo(x, midY).lineTo(x + s, midY);
      g.moveTo(x + s - head, midY - head)
        .lineTo(x + s, midY)
        .lineTo(x + s - head, midY + head);
      width = x + s;
    } else if (arrow === 'left') {
      g.moveTo(s, midY).lineTo(0, midY);
      g.moveTo(head, midY - head)
        .lineTo(0, midY)
        .lineTo(head, midY + head);
    }
    if (arrow) {
      g.stroke({ width: Math.max(1, fontSize / 12), color, cap: 'round', join: 'round' });
    }
    if (underline) {
      const y = Math.round(this.labelText.y + this.labelText.height) + 1.5;
      g.moveTo(textX, y)
        .lineTo(textX + this.labelText.width, y)
        .stroke({ width: 1, color });
    }
    this.linkWidth = width;
    this.hitArea = new Rectangle(0, 0, width, HEIGHT);
    this.ringGfx
      .clear()
      .roundRect(-6, 4, width + 12, HEIGHT - 8, 4)
      .stroke({ width: 3, color: this.props.ring ?? Front.caper });
    this.ringGfx.visible = false;
  }
}
