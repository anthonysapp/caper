import { Front } from '@/theme';
import { FONT_BODY } from '@/utils/Constants';
import { Container, Focusable, Interactive, Signal } from '@caperjs/core';
import { type Graphics, Rectangle } from 'pixi.js';
import { drawFocusRing } from './textures';

export interface ToggleProps {
  label: string;
  value: boolean;
  /** Row width, switch at the right edge. Omitted: just the label, a 10px gap and the switch. */
  width?: number;
  /** Phone panel (F-PhoneDemo `.settings .toggle`): Label text, a Caper switch with an Ink knob, Caper ring. */
  onBrine?: boolean;
  fontSize?: number;
}

const HEIGHT = 44;
const W = 42;
const H = 24;
const KNOB = 18;

const _Base = Focusable(Interactive(Container));

/**
 * Controls toggle on Label (`.path` + `.toggle`): label left, a 42x24 Brine switch right with an
 * 18px Caper knob (right when on). Off is a Brine outline with the knob left. The whole 44px row
 * is the tap target; Space / Enter toggle it while focused.
 */
export default class Toggle extends _Base {
  /** Draws its own focus ring; the app outliner skips it (src/ui/ExampleOutliner.ts). */
  readonly ownFocusRing = true;
  onChange = new Signal<(value: boolean) => void>();
  readonly toggleWidth: number;
  readonly toggleHeight = HEIGHT;
  private sw: Graphics;
  private ring: Graphics;
  private switchX: number;
  private onBrine: boolean;
  private _value: boolean;

  constructor(props: ToggleProps) {
    super();
    this.onBrine = props.onBrine ?? false;
    this.cursor = 'pointer';
    this.accessibleTitle = props.label;
    const label = this.add.text({
      text: props.label,
      style: { fontFamily: FONT_BODY, fontSize: props.fontSize ?? 15, fill: this.onBrine ? Front.label : Front.ink },
    });
    label.y = (HEIGHT - label.height) / 2;
    this.toggleWidth = props.width ?? Math.ceil(label.width) + 10 + W;
    this.switchX = this.toggleWidth - W;
    this.ring = drawFocusRing(
      this.add.graphics(),
      { x: this.switchX, y: (HEIGHT - H) / 2, width: W, height: H, radius: H / 2 },
      this.onBrine ? Front.caper : Front.ink,
    );
    this.ring.visible = false;
    this.sw = this.add.graphics();
    this.hitArea = new Rectangle(0, 0, this.toggleWidth, HEIGHT);
    this._value = props.value;
    this.render();
    this.on('pointerover', () => (this.ring.visible = true));
    this.on('pointerout', () => (this.ring.visible = false));
  }

  get value() {
    return this._value;
  }

  set value(v: boolean) {
    if (v === this._value) {
      return;
    }
    this._value = v;
    this.render();
    this.onChange.emit(v);
  }

  click() {
    this.value = !this._value;
  }

  private render() {
    const y = (HEIGHT - H) / 2;
    const knobX = this._value ? this.switchX + W - 3 - KNOB / 2 : this.switchX + 3 + KNOB / 2;
    // On Label: a Brine switch, Caper knob. On Brine (phone): a Caper switch, Ink knob.
    const track = this.onBrine ? Front.caper : Front.brine;
    const knob = this.onBrine ? Front.ink : Front.caper;
    this.sw.clear();
    if (this._value) {
      this.sw.roundRect(this.switchX, y, W, H, H / 2).fill(track);
      this.sw.circle(knobX, HEIGHT / 2, KNOB / 2).fill(knob);
    } else {
      this.sw.roundRect(this.switchX + 1, y + 1, W - 2, H - 2, H / 2 - 1).stroke({ width: 2, color: track });
      this.sw.circle(knobX, HEIGHT / 2, KNOB / 2 - 1).fill(track);
    }
  }
}
