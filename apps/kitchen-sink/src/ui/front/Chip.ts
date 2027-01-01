import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE } from '@/utils/Constants';
import { Container, Focusable, Interactive, Signal } from '@caperjs/core';
import { Rectangle, type Sprite, type Text } from 'pixi.js';
import { pillTexture } from './textures';

export interface ChipProps {
  label: string;
  active?: boolean;
}

/** Drawn 36 high (`.categories button`); the tap target is 44. */
const HEIGHT = 36;
const HIT = 44;

const _Base = Focusable(Interactive(Container));

/**
 * Category chip on Brine (All, 3D, Physics, ...): 1px Sage pill, Label text;
 * Caper fill and Ink text when active. Hover and keyboard focus brighten the edge.
 * Pressing emits `onPress`; the owner decides which chip is active (they act as radio buttons).
 */
export class Chip extends _Base {
  /** Draws its own focus ring; the app outliner skips it (src/ui/ExampleOutliner.ts). */
  readonly ownFocusRing = true;
  onPress = new Signal<(chip: Chip) => void>();
  readonly label: string;
  readonly chipWidth: number;
  readonly chipHeight = HEIGHT;
  private bg: Sprite;
  private text: Text;
  private _active = false;
  private hovered = false;

  constructor(props: ChipProps) {
    super();
    this.label = props.label;
    this.cursor = 'pointer';
    this.accessibleTitle = props.label;
    this.bg = this.add.sprite();
    this.text = this.add.text({
      text: props.label,
      anchor: 0.5,
      style: { fontFamily: FONT_BODY, fontSize: 15, fill: Front.label },
    });
    this.chipWidth = Math.ceil(this.text.width) + 32;
    this.text.position.set(this.chipWidth / 2, HEIGHT / 2);
    this.hitArea = new Rectangle(0, (HEIGHT - HIT) / 2, this.chipWidth, HIT);
    this.on('pointerover', () => this.setHover(true));
    this.on('pointerout', () => this.setHover(false));
    this.active = props.active ?? false;
  }

  get active() {
    return this._active;
  }

  set active(value: boolean) {
    this._active = value;
    this.redraw();
  }

  click() {
    this.onPress.emit(this);
  }

  private setHover(value: boolean) {
    this.hovered = value;
    this.redraw();
  }

  private redraw() {
    const kind = this._active ? 'chipActive' : 'chip';
    this.bg.texture = pillTexture(this, kind, this.chipWidth, HEIGHT, this.hovered ? 'hover' : 'default');
    this.text.style.fill = this._active ? Front.ink : Front.label;
    this.text.style.fontWeight = this._active ? '600' : '400';
  }
}

/** Mono "uses" chip on Label (`.chip`): 1px Ink outline, radius 4, JetBrains Mono 12px. Not interactive. */
export class UsesChip extends Container {
  readonly chipWidth: number;
  readonly chipHeight: number;

  constructor(text: string) {
    super();
    const bg = this.add.graphics();
    const label = this.add.text({
      text,
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.chipWidth = Math.ceil(label.width) + 14;
    this.chipHeight = Math.ceil(label.height) + 10;
    label.position.set(7, 5);
    bg.roundRect(0.5, 0.5, this.chipWidth - 1, this.chipHeight - 1, 4).stroke({ width: 1, color: Front.ink });
  }
}
