import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { type Container, defineScene, type Size } from '@caperjs/core';
import type { Graphics, Text } from 'pixi.js';

interface AssetCard {
  alias: string;
  label: string;
  method: string;
}

const CARDS: AssetCard[] = [
  { alias: 'caper', label: 'Game sprite', method: 'GAME BUNDLE' },
  { alias: 'staticCaperLogo', label: 'Static PNG', method: 'SCENE PRELOAD' },
  { alias: 'required/caper.png', label: 'Required', method: 'REQUIRED BUNDLE' },
];

export const scene = defineScene({
  id: 'assets',
  debug: {
    group: 'Framework',
    label: 'Assets',
  },
  assets: {
    preload: {
      assets: [{ alias: 'staticCaperLogo', src: '/static/caper.png' }],
    },
  },
});

const CARD_W = 220;
const CARD_H = 250;
const GAP = 28;
const SPRITE = 120;
const SHADOW = 6;
const RING = 3;
const MARGIN = 48;

export default class AssetScene extends DemoScene {
  private block: Container;
  private headline: Text;
  private sub: Text;
  private row: Container;
  private rings: Graphics[] = [];

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          sticky: true,
          items: CARDS.map((card, i) => ({
            label: card.label,
            line: `asset: '${card.alias}',`,
            onPress: () => this.mark(i),
          })),
        },
      ],
      code: [
        'export const scene = defineScene({',
        "  id: 'assets',",
        '  assets: {',
        '    preload: {',
        '      assets: [{',
        "        alias: 'staticCaperLogo',",
        "        src: '/static/caper.png',",
        '      }],',
        '    },',
        '  },',
        '});',
      ].join('\n'),
      liveLine: `asset: '${CARDS[0].alias}',`,
      uses: ['defineScene', 'assets.preload', 'this.add.sprite'],
      source: 'apps/kitchen-sink/src/scenes/framework/AssetScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();

    this.block = this.stage.add.container();
    this.headline = this.block.add.text({
      text: 'Three ways in.',
      style: { fontFamily: FONT_DISPLAY, fontSize: 72, lineHeight: 76, fill: Front.label },
    });
    this.sub = this.block.add.text({
      text:
        'One sprite from the game bundle, one PNG the scene preloads, one from the required bundle. ' +
        'Each is ready before the scene starts.',
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage, wordWrap: true },
    });
    this.row = this.block.add.container();
    CARDS.forEach((card, i) => this.addCard(card, i));
    this.mark(0);
    this.resizeStage(this.stageSize);
  }

  /** A Label card with a hard Deep brine shadow, the sprite, its name and where it came from. */
  private addCard(card: AssetCard, i: number) {
    const view = this.row.add.container({ x: i * (CARD_W + GAP) });
    view.add
      .graphics()
      .roundRect(SHADOW, SHADOW, CARD_W, CARD_H, 10)
      .fill(Front.deepBrine)
      .roundRect(0, 0, CARD_W, CARD_H, 10)
      .fill(Front.label);
    this.rings.push(
      view.add
        .graphics()
        .roundRect(-RING, -RING, CARD_W + RING * 2, CARD_H + RING * 2, 12)
        .stroke({ width: RING, color: Front.caper }),
    );
    const sprite = view.add.sprite({ asset: card.alias, anchor: 0.5, x: CARD_W / 2, y: 24 + SPRITE / 2 });
    sprite.width = SPRITE;
    sprite.height = SPRITE;
    view.add.text({
      text: card.label,
      x: 20,
      y: 168,
      style: { fontFamily: FONT_BODY, fontWeight: '700', fontSize: 18, fill: Front.ink },
    });
    view.add.text({
      text: card.method,
      x: 20,
      y: 200,
      style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.ink },
    });
  }

  private mark(index: number) {
    this.rings.forEach((ring, i) => (ring.visible = i === index));
  }

  protected resizeStage({ width }: Size) {
    if (!this.block) return;
    const margin = Math.min(MARGIN, width * 0.06);
    const inner = width - margin * 2;
    const rowWidth = CARDS.length * CARD_W + (CARDS.length - 1) * GAP + SHADOW;
    this.headline.scale.set(1);
    this.headline.scale.set(Math.min(1, inner / this.headline.width));
    this.sub.style.wordWrapWidth = Math.min(560, inner);
    this.sub.position.set(2, this.headline.height + 16);
    this.row.scale.set(Math.min(1, inner / rowWidth));
    this.row.position.set(0, this.sub.y + this.sub.height + 40);
    this.block.position.set(-width / 2 + margin, -this.block.height / 2);
  }
}
