import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE } from '@/utils/Constants';
import { RiveEntity } from '@caperjs/plugin-rive';
import { type Container, FlexContainer, defineScene, type Size } from '@caperjs/core';
import type { FederatedEvent, Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'rive',
  debug: {
    group: 'Display',
    label: 'Rive',
  },
  assets: {
    preload: {
      assets: [
        {
          alias: 'vehicles',
          src: 'https://cdn.rive.app/animations/vehicles.riv',
        },
        { alias: 'reactions', src: '/static/reactions_v3.riv' },
        { alias: 'skins', src: '/static/skins_demo.riv' },
        { alias: 'cup', src: '/static/cup.riv' },
        { alias: 'marty', src: '/static/marty.riv' },
      ],
    },
    autoUnload: true,
  },
  plugins: ['rive'],
});

/**
 * Reactions column (165 wide) + 20 gap + Marty (720 square) in a Label card. The file's purple backdrop
 * is part of the artboard and cannot be hidden, so the card frames it as a picture. Scaled to fit the stage.
 */
const LIST_W = 165;
const GAP = 20;
const MARTY = 720;
/** Card: 16 padding round the picture, a 64 caption strip under it, hard Deep brine shadow. */
const PAD = 16;
const CAPTION = 64;
const SHADOW = 6;
const CARD_W = MARTY + PAD * 2;
const CARD_H = MARTY + PAD + CAPTION;
const BOARD_W = LIST_W + GAP + CARD_W + SHADOW;
const BOARD_H = CARD_H + SHADOW;
/** `.stage-label`: 16px in from the stage corner. */
const LABEL_INSET = 16;
/** Below this stage width (phone) the board scales far down, so the card's captions (under 12px) hide. */
const NARROW = 600;

export default class RiveScene extends DemoScene {
  animation: RiveEntity;
  currentArtboardIndex: number = 0;
  currentAnimationIndex: number = 0;

  board: Container;
  reactionsList: FlexContainer;
  private _paused: boolean = false;
  private animLabel: Container;
  private animText: Text;
  private animBg: Graphics;
  private cardCaptions: Text[] = [];

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [
            {
              label: 'Next animation',
              line: 'this.animation.playAnimation(name);',
              onPress: () => this._changeAnimation(),
            },
          ],
        },
        { type: 'toggle', label: 'Paused', value: false, onChange: (on) => this.setPaused(on) },
      ],
      code: [
        'this.animation = new RiveEntity({',
        "  asset: 'marty',",
        '  interactive: true,',
        '  autoPlay: true,',
        '});',
        "reactionInstance.on('pointerover',",
        '  this._handleHover);',
        '_handleHover(e: FederatedEvent) {',
        '  (e.target as RiveEntity)',
        "    .playAnimation('Hover');",
        '}',
      ].join('\n'),
      liveLine: 'this.animation.playAnimation(name);',
      uses: ['@caperjs/plugin-rive', 'RiveEntity'],
      source: 'apps/kitchen-sink/src/scenes/rive/RiveScene.ts',
    });
  }

  async initialize(): Promise<void> {
    await super.initialize();

    this.app.actionContext = 'default';
    this.addSignalConnection(this.app.actions('toggle_pause').connect(() => this.setPaused(!this._paused)));

    this.board = this.stage.add.container({ label: 'Board' });

    this.reactionsList = this.board.add.flexContainer({
      layout: {
        flexDirection: 'column',
        width: LIST_W,
        height: BOARD_H,
        justifyContent: 'center',
      },
      label: 'Reactions List',
    });

    const card = this.board.add.container({ x: LIST_W + GAP, label: 'Marty Card' });
    card.add
      .graphics()
      .roundRect(SHADOW, SHADOW, CARD_W, CARD_H, 10)
      .fill(Front.deepBrine)
      .roundRect(0, 0, CARD_W, CARD_H, 10)
      .fill(Front.label);
    const name = card.add.text({
      text: 'Marty',
      x: PAD + 4,
      y: PAD + MARTY + 20,
      style: { fontFamily: FONT_BODY, fontWeight: '700', fontSize: 18, fill: Front.ink },
    });
    const file = card.add.text({
      text: 'MARTY.RIV',
      y: PAD + MARTY + 24,
      style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.ink },
    });
    file.x = CARD_W - PAD - 4 - file.width;
    this.cardCaptions = [name, file];
    const martyContainer = card.add.container({ x: PAD, y: PAD });

    this._addReaction('love');
    this._addReaction('mindblown');
    this._addReaction('onfire');
    this._addReaction('bullseye');

    this.app.renderer.layout.update(this.reactionsList);

    this.animation = new RiveEntity({
      asset: 'marty',
      interactive: true,
      autoPlay: true,
      cursor: 'pointer',
      anchor: 0,
      scale: 0.9,
    });

    this.animation.label = 'Marty';

    this.animation.onReady.connect(this._handleReady);
    this.animation.onPlay.connect((animations) => {
      this.setLabel(Array.isArray(animations) ? animations.join(', ') : animations);
    });
    martyContainer.add.existing(this.animation);

    // Stage label, names the animation Marty is playing.
    this.animLabel = this.stage.add.container();
    this.animBg = this.animLabel.add.graphics();
    this.animText = this.animLabel.add.text({
      text: '',
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.setLabel('');
    this.resizeStage(this.stageSize);
  }

  _addReaction(artboardName: string) {
    const reactionInstance = new RiveEntity({
      asset: 'reactions',
      interactive: true,
      autoPlay: true,
      cursor: 'pointer',
      anchor: 0,
      scale: 0.2,
      artboard: artboardName,
    });
    reactionInstance.layout = {
      applySizeDirectly: true,
      width: 165,
      height: 150,
      flexGrow: 0,
      flexShrink: 0,
      transformOrigin: 'center center',
    };

    reactionInstance.onReady.connect(() => {
      reactionInstance.on('pointerover', this._handleHover);
      reactionInstance.on('pointerout', this._handleOut);
    });

    reactionInstance.label = artboardName;

    this.reactionsList.add.existing(reactionInstance);
  }

  async _handleReady() {
    this.animation.off('click', this._changeAnimation);
    this.animation.on('click', this._changeAnimation);
  }

  _changeArtboard() {
    let ab = this.currentArtboardIndex + 1;
    if (ab > this.animation.getAvailableArtboards().length - 1) {
      ab = 0;
    }
    this.currentArtboardIndex = ab;
    const artboard = this.animation.getAvailableArtboards()[ab];
    this.animation.loadArtboard(artboard);
  }

  _changeAnimation() {
    const names = this.animation.getAvailableAnimations();
    if (!names.length) {
      return;
    }
    let anim = this.currentAnimationIndex + 1;
    if (anim > names.length - 1) {
      anim = 0;
    }
    this.currentAnimationIndex = anim;
    const animationName = names[anim];
    this.animation.playAnimation(animationName);
  }

  _handleHover(e: FederatedEvent) {
    (e.target as RiveEntity).playAnimation('Hover');
  }

  _handleOut(e: FederatedEvent) {
    (e.target as RiveEntity).playAnimation('No_hover');
  }

  private setPaused(paused: boolean) {
    this._paused = paused;
    if (this._paused) {
      this.animation.pause();
    } else {
      this.animation.resume();
    }
    this.panel?.code.setLiveLine(`this.animation.${paused ? 'pause' : 'resume'}();`);
  }

  private setLabel(name: string) {
    this.animText.text = `ANIM: ${(name || 'default').toUpperCase()}`;
    this.animText.position.set(12, 9);
    this.animBg
      .clear()
      .roundRect(0, 0, Math.ceil(this.animText.width) + 24, Math.ceil(this.animText.height) + 18, 4)
      .fill(Front.label);
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.board) return;
    const s = Math.min(1, (width - LABEL_INSET * 2) / BOARD_W, (height - LABEL_INSET * 2) / BOARD_H);
    this.board.scale.set(s);
    this.board.position.set((-BOARD_W * s) / 2, (-BOARD_H * s) / 2);
    this.cardCaptions.forEach((caption) => (caption.visible = width >= NARROW));
    this.animLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }
}
