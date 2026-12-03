import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { type Container, defineScene, type Size } from '@caperjs/core';
import type { Graphics, Sprite, Text } from 'pixi.js';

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
/** Below this stage width (phone) the cards become full-width rows, sprite left, and the copy drops out. */
const NARROW = 600;
const ROW_H = 64;
const ROW_GAP = 12;
const ROW_SPRITE = 48;

type CardView = { view: Container; card: Graphics; ring: Graphics; sprite: Sprite; name: Text; method: Text };

export default class AssetScene extends DemoScene {
  private block: Container;
  private headline: Text;
  private sub: Text;
  private row: Container;
  private cards: CardView[] = [];
  /** Card width the cards were last drawn at: CARD_W, or a narrow row's width. */
  private cardW = 0;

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
    CARDS.forEach((card) => this.addCard(card));
    this.mark(0);
    this.resizeStage(this.stageSize);
  }

  /** A Label card with a hard Deep brine shadow, the sprite, its name and where it came from. */
  private addCard(card: AssetCard) {
    const view = this.row.add.container();
    const bg = view.add.graphics();
    const ring = view.add.graphics();
    const sprite = view.add.sprite({ asset: card.alias, anchor: 0.5 });
    const name = view.add.text({
      text: card.label,
      style: { fontFamily: FONT_BODY, fontWeight: '700', fontSize: 18, fill: Front.ink },
    });
    const method = view.add.text({
      text: card.method,
      style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.ink },
    });
    this.cards.push({ view, card: bg, ring, sprite, name, method });
  }

  /** Wide: three 220 x 250 cards in a row. Narrow: `width`-wide rows, one under the next. */
  private drawCards(width: number) {
    const narrow = width !== CARD_W;
    const h = narrow ? ROW_H : CARD_H;
    this.cards.forEach(({ view, card, ring, sprite, name, method }, i) => {
      view.position.set(narrow ? 0 : i * (CARD_W + GAP), narrow ? i * (ROW_H + ROW_GAP) : 0);
      card
        .clear()
        .roundRect(SHADOW, SHADOW, width, h, 10)
        .fill(Front.deepBrine)
        .roundRect(0, 0, width, h, 10)
        .fill(Front.label);
      ring
        .clear()
        .roundRect(-RING, -RING, width + RING * 2, h + RING * 2, 12)
        .stroke({ width: RING, color: Front.caper });
      const size = narrow ? ROW_SPRITE : SPRITE;
      sprite.width = sprite.height = size;
      if (narrow) {
        sprite.position.set(14 + size / 2, h / 2);
        name.position.set(14 + size + 14, 12);
        method.position.set(name.x, 38);
      } else {
        sprite.position.set(CARD_W / 2, 24 + SPRITE / 2);
        name.position.set(20, 168);
        method.position.set(20, 200);
      }
    });
  }

  private mark(index: number) {
    this.cards.forEach(({ ring }, i) => (ring.visible = i === index));
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.block) return;
    const narrow = width < NARROW;
    const margin = narrow ? 16 : Math.min(MARGIN, width * 0.06);
    const inner = width - margin * 2;
    const rowWidth = CARDS.length * CARD_W + (CARDS.length - 1) * GAP + SHADOW;
    const cardW = narrow ? inner - SHADOW : CARD_W;
    if (cardW !== this.cardW) {
      this.cardW = cardW;
      this.drawCards(cardW);
    }
    Object.assign(this.headline.style, narrow ? { fontSize: 36, lineHeight: 38 } : { fontSize: 72, lineHeight: 76 });
    this.headline.scale.set(1);
    this.headline.scale.set(Math.min(1, inner / this.headline.width));
    this.sub.visible = !narrow;
    this.sub.style.wordWrapWidth = Math.min(560, inner);
    this.sub.position.set(2, this.headline.height + 16);
    this.row.scale.set(narrow ? 1 : Math.min(1, inner / rowWidth));
    this.row.position.set(0, narrow ? this.headline.height + 12 : this.sub.y + this.sub.height + 40);
    const y = -this.block.height / 2;
    this.block.position.set(-width / 2 + margin, narrow ? Math.max(-height / 2 + margin, y) : y);
  }

}
