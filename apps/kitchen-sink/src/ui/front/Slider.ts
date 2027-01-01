import { Front } from '@/theme';
import { FONT_BODY } from '@/utils/Constants';
import { Container, Focusable, Interactive, Signal } from '@caperjs/core';
import { type DestroyOptions, type FederatedPointerEvent, type Graphics, Rectangle, type Text } from 'pixi.js';

export interface SliderProps {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  format?: (v: number) => string;
  width: number;
  /** Phone panel (F-PhoneDemo `.settings`): Label text, a Caper track, a Label thumb, Caper ring. */
  onBrine?: boolean;
  fontSize?: number;
}

/** Hit area height; the track and thumb draw small inside it. */
const HEIGHT = 44;
const THUMB = 18;
const TRACK = 4;

const _Base = Focusable(Interactive(Container));

/**
 * Controls slider on Label (`.blend` + `.slider`): "Blend 1.0 s", then a 4px Brine track and an
 * 18px Brine thumb with a 3px Caper edge. Drag on `globalpointermove`, arrow keys while focused.
 */
export default class Slider extends _Base {
  /** Draws its own focus ring; the app outliner skips it (src/ui/ExampleOutliner.ts). */
  readonly ownFocusRing = true;
  onChange = new Signal<(value: number) => void>();
  readonly sliderWidth: number;
  readonly sliderHeight = HEIGHT;
  private props: SliderProps;
  private valueText: Text;
  private ring: Graphics;
  private thumb: Graphics;
  private trackX: number;
  private trackWidth: number;
  private _value: number;

  constructor(props: SliderProps) {
    super();
    this.props = props;
    this.sliderWidth = props.width;
    this.cursor = 'pointer';
    this.accessibleTitle = props.label;

    const onBrine = props.onBrine ?? false;
    const style = { fontFamily: FONT_BODY, fontSize: props.fontSize ?? 15, fill: onBrine ? Front.label : Front.ink };
    const label = this.add.text({ text: props.label, style });
    label.y = (HEIGHT - label.height) / 2;
    this.valueText = this.add.text({ text: this.format(props.max), style: { ...style, fontWeight: '700' } });
    this.valueText.position.set(label.width + 8, label.y);
    // Reserve the widest value so the track does not move while dragging.
    this.trackX = Math.ceil(this.valueText.x + Math.max(this.valueText.width, this.measure(props.min)) + 16);
    this.trackWidth = props.width - this.trackX - THUMB / 2;

    this.add
      .graphics()
      .roundRect(this.trackX, (HEIGHT - TRACK) / 2, this.trackWidth + THUMB / 2, TRACK, TRACK / 2)
      .fill(onBrine ? Front.caper : Front.brine);
    this.ring = this.add.graphics();
    this.ring.visible = false;
    this.thumb = this.add.graphics();
    this.thumb
      .circle(0, 0, THUMB / 2 - 1.5)
      .fill(onBrine ? Front.label : Front.brine)
      .stroke({ width: 3, color: Front.caper });
    this.thumb.y = HEIGHT / 2;
    this.ring.circle(0, 0, THUMB / 2 + 4).stroke({ width: 3, color: onBrine ? Front.caper : Front.ink });
    this.ring.y = HEIGHT / 2;

    this.hitArea = new Rectangle(0, 0, props.width, HEIGHT);
    this._value = props.value;
    this.render();

    this.on('pointerdown', this.onDown);
    this.on('pointerup', this.onUp);
    this.on('pointerupoutside', this.onUp);
    this.on('pointerover', () => (this.ring.visible = true));
    this.on('pointerout', () => (this.ring.visible = false));
    window.addEventListener('keydown', this.onKey);
  }

  get value() {
    return this._value;
  }

  set value(v: number) {
    const { min, max, step } = this.props;
    const snapped = Math.min(max, Math.max(min, Math.round((v - min) / step) * step + min));
    const next = Number(snapped.toFixed(6));
    if (next === this._value) {
      return;
    }
    this._value = next;
    this.render();
    this.onChange.emit(next);
  }

  destroy(options?: DestroyOptions) {
    window.removeEventListener('keydown', this.onKey);
    this.off('globalpointermove', this.onMove);
    super.destroy(options);
  }

  private format(v: number) {
    return this.props.format ? this.props.format(v) : String(v);
  }

  private measure(v: number) {
    const prev = this.valueText.text;
    this.valueText.text = this.format(v);
    const width = this.valueText.width;
    this.valueText.text = prev;
    return width;
  }

  private render() {
    const { min, max } = this.props;
    const t = max === min ? 0 : (this._value - min) / (max - min);
    this.thumb.x = this.ring.x = this.trackX + t * this.trackWidth;
    this.valueText.text = this.format(this._value);
  }

  private setFromPointer(e: FederatedPointerEvent) {
    const x = this.toLocal(e.global).x;
    const { min, max } = this.props;
    this.value = min + ((x - this.trackX) / this.trackWidth) * (max - min);
  }

  private onDown = (e: FederatedPointerEvent) => {
    // Keyboard activation arrives as a synthetic event with no pointer position.
    if (!e.global) {
      return;
    }
    this.setFromPointer(e);
    this.on('globalpointermove', this.onMove);
  };

  private onMove = (e: FederatedPointerEvent) => this.setFromPointer(e);

  private onUp = () => this.off('globalpointermove', this.onMove);

  private onKey = (e: KeyboardEvent) => {
    if (!this.isFocused) {
      return;
    }
    const dir =
      e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (dir) {
      e.preventDefault();
      this.value = this._value + dir * this.props.step;
    }
  };
}
