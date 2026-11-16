import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { type Button, type Container, defineScene, type Size } from '@caperjs/core';
import type { Graphics, Texture } from 'pixi.js';

export const scene = defineScene({
  id: 'buttons',
  debug: {
    group: 'UI',
    label: 'Buttons',
    order: 1,
  },
});

/** F-Scene's stage, inside the frame at 1440x900. The board is drawn at this size and scaled down to fit. */
const BOARD_W = 932;
const BOARD_H = 764;
/** `.jar-button`: 108 high, radius 54, 9px padding, 3px Ink inner border, 6px Ink shadow. */
const JAR_H = 108;
/** Room around the jar in its texture for the hover ring, the lift and the hover shadow. */
const PAD = 12;
/** `.button-states`: top 61%, 28px sides and gaps. */
const ROW_Y = Math.round(BOARD_H * 0.61);
const SIDE = 28;
const GAP = 28;
/** `.counter`: the bottom third in Deep brine. */
const COUNTER_Y = BOARD_H * (2 / 3);

type JarState = 'default' | 'hover' | 'pressed' | 'disabled';
type Jar = Record<JarState, Texture>;

export default class ButtonScene extends DemoScene {
  private board: Container;
  private counter: Graphics;
  private buttons: Button[] = [];
  private textures: Texture[] = [];
  private soundOn = true;
  private swapped = false;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [
            { label: 'Play sound', line: 'play.onClick.emit();', onPress: () => this.buttons[0].onClick.emit() },
            { label: 'Disable', onPress: () => this.toggleEnabled() },
            { label: 'Swap listener', onPress: () => this.swapListener() },
          ],
        },
        { type: 'toggle', label: 'Sound', value: true, onChange: (on) => (this.soundOn = on) },
      ],
      code: [
        'const play = this.board.add.button({',
        '  textures: {',
        '    default: jar.default,',
        '    hover: jar.hover,',
        '    active: jar.pressed,',
        '    disabled: jar.disabled,',
        '  },',
        "  cursor: 'pointer',",
        '});',
        'this.app.focus.add(play, this.id);',
      ].join('\n'),
      liveLine: 'play.onClick.connect(() => this.playSound());',
      uses: ['this.add.button', 'button.onClick', 'app.audio.play'],
      source: 'apps/kitchen-sink/src/scenes/ui/ButtonScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();

    this.counter = this.stage.add.graphics();
    this.board = this.stage.add.container({ label: 'Board' });
    this.board.add.text({
      text: 'One button.\nThree states.',
      x: 48,
      y: 150,
      style: { fontFamily: FONT_DISPLAY, fontSize: 72, lineHeight: 72, fill: Front.label },
    });
    this.board.add.text({
      text: 'Hover it, press it, hear it.',
      x: 50,
      y: 320,
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage },
    });

    const width = (BOARD_W - SIDE * 2 - GAP * 2) / 3;
    const jar = this.bakeJar(width);

    // The live button. The two beside it are the same button, pinned to its hover and pressed looks.
    const play = this.board.add.button({
      textures: {
        default: jar.default,
        hover: jar.hover,
        active: jar.pressed,
        disabled: jar.disabled,
      },
      cursor: 'pointer',
    });
    this.app.focus.add(play, this.id);
    const hover = this.board.add.button({
      textures: { default: jar.hover, hover: jar.hover, active: jar.pressed, disabled: jar.disabled },
      cursor: 'pointer',
    });
    const pressed = this.board.add.button({
      textures: { default: jar.pressed, hover: jar.pressed, active: jar.pressed, disabled: jar.disabled },
      cursor: 'pointer',
    });
    this.buttons = [play, hover, pressed];

    ['DEFAULT', 'HOVER', 'PRESSED'].forEach((name, i) => {
      const button = this.buttons[i];
      const x = SIDE + i * (width + GAP);
      button.position.set(x - PAD, ROW_Y - PAD);
      button.accessibleTitle = 'Play sound';
      button.onClick.connect(() => this.playSound());
      const caption = this.board.add.text({
        text: name,
        style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.sage },
      });
      caption.anchor.set(0.5, 0);
      caption.position.set(Math.round(x + width / 2), ROW_Y + JAR_H + 28);
    });
    this.app.focus.add([hover, pressed], this.id);

    this.resizeStage(this.stageSize);
  }

  /** The jar button (`.jar-button` in F-Scene) in each state, label baked in, one texture per state. */
  private bakeJar(width: number): Jar {
    const w = Math.round(width);
    const h = JAR_H;
    const r = h / 2;
    const bake = (state: JarState) => {
      const lift = state === 'hover' ? -4 : state === 'pressed' ? 4 : 0;
      const holder = this.make.container();
      const g = holder.add.graphics();
      g.rect(0, 0, w + PAD * 2, h + PAD * 2).fill({ color: 0, alpha: 0 });
      const x = PAD;
      const y = PAD + lift;
      if (state === 'default' || state === 'hover') {
        const offset = state === 'hover' ? 10 : 6;
        g.roundRect(x + offset, y + offset, w, h, r).fill(Front.ink);
      }
      if (state === 'hover') {
        // 3px Caper ring, 4px outside the edge.
        g.roundRect(x - 5.5, y - 5.5, w + 11, h + 11, r + 5.5).stroke({ width: 3, color: Front.caper });
      }
      const fill = state === 'pressed' ? Front.caper : state === 'disabled' ? Front.sage : Front.label;
      g.roundRect(x, y, w, h, r).fill(fill);
      g.roundRect(x + 10.5, y + 10.5, w - 21, h - 21, r - 10.5).stroke({ width: 3, color: Front.ink });
      const label = holder.add.text({
        text: 'Play sound',
        style: { fontFamily: FONT_DISPLAY, fontSize: 25, fill: Front.ink },
      });
      label.anchor.set(0.5);
      label.position.set(x + w / 2, y + h / 2);
      const texture = this.app.renderer.generateTexture({ target: holder, resolution: 2, antialias: true });
      holder.destroy({ children: true });
      this.textures.push(texture);
      return texture;
    };
    return { default: bake('default'), hover: bake('hover'), pressed: bake('pressed'), disabled: bake('disabled') };
  }

  private playSound() {
    if (this.soundOn) {
      void this.app.audio.play('click', 'sfx');
    }
  }

  private playClonk() {
    if (this.soundOn) {
      void this.app.audio.play('clonk', 'sfx');
    }
  }

  private toggleEnabled() {
    const enabled = !this.buttons[0].enabled;
    this.buttons.forEach((button) => (button.enabled = enabled));
    this.panel?.code.setLiveLine(`play.enabled = ${enabled};`);
  }

  /** Swap the click listener between two sounds. */
  private swapListener() {
    this.swapped = !this.swapped;
    const listener = this.swapped ? () => this.playClonk() : () => this.playSound();
    this.buttons.forEach((button) => {
      button.onClick.disconnectAll();
      button.onClick.connect(listener);
    });
    this.panel?.code.setLiveLine(`play.onClick.connect(() => this.${this.swapped ? 'playClonk' : 'playSound'}());`);
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.board) return;
    const s = Math.min(1, width / BOARD_W, height / BOARD_H);
    const left = (-BOARD_W * s) / 2;
    const top = (-BOARD_H * s) / 2;
    this.board.scale.set(s);
    this.board.position.set(left, top);
    this.counter
      .clear()
      .rect(-width / 2, top + COUNTER_Y * s, width, height / 2 - top - COUNTER_Y * s)
      .fill(Front.deepBrine);
  }

  public destroy() {
    super.destroy();
    this.textures.forEach((texture) => texture.destroy(true));
    this.textures = [];
  }
}
