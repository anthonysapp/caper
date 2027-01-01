import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { type Button, type Container, defineScene, type Size } from '@caperjs/core';
import type { Graphics, Text, Texture } from 'pixi.js';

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

/**
 * Below this stage width (phone) the board is not scaled (its type would fall under 12px): the headline steps
 * down, the copy drops out and the three jars stack, smaller, with their captions beside them.
 */
const NARROW = 600;
const NARROW_MARGIN = 16;
const NARROW_JAR_W = 180;
const NARROW_JAR_H = 52;
const NARROW_JAR_GAP = 14;

type JarState = 'default' | 'hover' | 'pressed' | 'disabled';
type Jar = Record<JarState, Texture>;

export default class ButtonScene extends DemoScene {
  private board: Container;
  private counter: Graphics;
  private buttons: Button[] = [];
  private textures: Texture[] = [];
  private soundOn = true;
  private swapped = false;
  private headline: Text;
  private sub: Text;
  private captions: Text[] = [];
  private jars: { wide?: Jar; narrow?: Jar } = {};
  private narrow = false;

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
    this.headline = this.board.add.text({
      text: 'One button.\nThree states.',
      x: 48,
      y: 150,
      style: { fontFamily: FONT_DISPLAY, fontSize: 72, lineHeight: 72, fill: Front.label },
    });
    this.sub = this.board.add.text({
      text: 'Hover it, press it, hear it.',
      x: 50,
      y: 320,
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage },
    });

    const width = (BOARD_W - SIDE * 2 - GAP * 2) / 3;
    const jar = this.bakeJar(width);
    this.jars.wide = jar;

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
      button.accessibleTitle = 'Play sound';
      button.onClick.connect(() => this.playSound());
      const caption = this.board.add.text({
        text: name,
        style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.sage },
      });
      this.captions.push(caption);
    });
    this.placeWide();
    this.app.focus.add([hover, pressed], this.id);

    this.resizeStage(this.stageSize);
  }

  /** F-Scene's board: the headline and copy top left, the three jars in a row with their captions under them. */
  private placeWide() {
    const width = (BOARD_W - SIDE * 2 - GAP * 2) / 3;
    Object.assign(this.headline.style, { fontSize: 72, lineHeight: 72 });
    this.headline.position.set(48, 150);
    this.sub.visible = true;
    this.buttons.forEach((button, i) => {
      const x = SIDE + i * (width + GAP);
      button.position.set(x - PAD, ROW_Y - PAD);
      this.captions[i].anchor.set(0.5, 0);
      this.captions[i].position.set(Math.round(x + width / 2), ROW_Y + JAR_H + 28);
    });
  }

  /** Narrow: the headline, then the jars stacked with their captions to the right. Returns the jars' top. */
  private placeNarrow() {
    Object.assign(this.headline.style, { fontSize: 32, lineHeight: 34 });
    this.headline.position.set(0, 0);
    this.sub.visible = false;
    const top = this.headline.height + 18;
    this.buttons.forEach((button, i) => {
      const y = top + i * (NARROW_JAR_H + NARROW_JAR_GAP);
      button.position.set(-PAD, y - PAD);
      this.captions[i].anchor.set(0, 0.5);
      this.captions[i].position.set(NARROW_JAR_W + 18, y + NARROW_JAR_H / 2);
    });
    return top;
  }

  /** Puts a jar set on the three buttons: live, pinned to hover, pinned to pressed. */
  private applyJar(jar: Jar) {
    const [play, hover, pressed] = this.buttons;
    const sets: [Button, Texture, Texture, Texture][] = [
      [play, jar.default, jar.hover, jar.pressed],
      [hover, jar.hover, jar.hover, jar.pressed],
      [pressed, jar.pressed, jar.pressed, jar.pressed],
    ];
    for (const [button, normal, over, active] of sets) {
      button.setTexture('hover', over);
      button.setTexture('active', active);
      button.setTexture('disabled', jar.disabled);
      button.setTexture('default', normal);
    }
  }

  /** The jar button (`.jar-button` in F-Scene) in each state, label baked in, one texture per state. */
  private bakeJar(width: number, h = JAR_H, fontSize = 25): Jar {
    const w = Math.round(width);
    const r = h / 2;
    // The inner Ink border's inset: 10.5 on the full jar, closer in on the small one.
    const inset = h >= JAR_H ? 10.5 : 6.5;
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
      g.roundRect(x + inset, y + inset, w - inset * 2, h - inset * 2, r - inset).stroke({ width: 3, color: Front.ink });
      const label = holder.add.text({
        text: 'Play sound',
        style: { fontFamily: FONT_DISPLAY, fontSize, fill: Front.ink },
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
    const narrow = width < NARROW;
    if (narrow !== this.narrow) {
      this.narrow = narrow;
      if (narrow) {
        this.jars.narrow ??= this.bakeJar(NARROW_JAR_W, NARROW_JAR_H, 18);
      }
      this.applyJar(narrow ? this.jars.narrow! : this.jars.wide!);
      if (!narrow) {
        this.placeWide();
      }
    }
    if (narrow) {
      const top = this.placeNarrow();
      const left = -width / 2 + NARROW_MARGIN;
      const boardTop = -height / 2 + NARROW_MARGIN;
      this.board.scale.set(1);
      this.board.position.set(left, boardTop);
      const counterTop = boardTop + top - 14;
      this.counter
        .clear()
        .rect(-width / 2, counterTop, width, height / 2 - counterTop)
        .fill(Front.deepBrine);
      return;
    }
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
