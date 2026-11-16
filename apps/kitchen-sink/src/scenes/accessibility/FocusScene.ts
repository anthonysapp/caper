import type { Actor } from '@/entities/Actor';
import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { type Button, type Container, defineScene, type Size } from '@caperjs/core';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'focus',
  debug: {
    group: 'Accessibility',
    label: 'Focus Management',
  },
});

const TINTS = [Front.label, Front.caper, Front.sage];
const GAP = 48;
const MARGIN = 48;
/** `.stage-label`: 16px in from the stage corner, 9 / 12 padding, radius 4, JetBrains Mono 12. */
const LABEL_INSET = 16;

/**
 * Two focus layers. Layer one is the scene's own layer (the frame's bar, panel and nav strip join it too),
 * holding both actors and the button. Layer two holds actor 2 only, so Tab has nowhere else to go.
 */
export default class FocusScene extends DemoScene {
  private block: Container;
  private headline: Text;
  private sub: Text;
  private row: Container;
  private actor1: Actor;
  private actor2: Actor;
  private button: Button;
  private tintIndex = 0;
  private stageLabel: Container;
  private stageLabelBg: Graphics;
  private stageLabelText: Text;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [
            {
              label: 'Layer one',
              line: 'this.app.focus.setFocusLayer(this.id);',
              onPress: () => this.app.focus.setFocusLayer(this.id),
            },
            {
              label: 'Layer two',
              line: "this.app.focus.setFocusLayer('two');",
              onPress: () => this.app.focus.setFocusLayer('two'),
            },
          ],
        },
        {
          type: 'buttons',
          items: [{ label: 'Tint actor 1', line: 'this.actor1.setTint(color);', onPress: () => this.nextTint() }],
        },
      ],
      code: [
        'this.app.focus.add([',
        '  this.actor1, this.actor2, this.button,',
        '], this.id);',
        'this.app.focus.addFocusLayer(',
        "  'two', false, this.actor2,",
        ');',
        "this.app.keyboard.onKeyUp('F')",
        '  .connect(() => this.swapLayer());',
      ].join('\n'),
      liveLine: 'this.app.focus.setFocusLayer(this.id);',
      uses: ['app.focus.addFocusLayer', 'app.focus.setFocusLayer', 'Focusable'],
      source: 'apps/kitchen-sink/src/scenes/accessibility/FocusScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();

    this.block = this.stage.add.container();
    this.headline = this.block.add.text({
      text: 'Two focus layers.',
      style: { fontFamily: FONT_DISPLAY, fontSize: 72, lineHeight: 76, fill: Front.label },
    });
    this.sub = this.block.add.text({
      text:
        'Tab moves focus, Enter or Space presses. F swaps the layer. ' +
        'Layer two holds actor 2 alone, so Tab stays on it. A tints actor 1.',
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage, wordWrap: true },
    });

    this.row = this.block.add.container();
    this.actor1 = this.row.add.entity('actor', { color: Front.label });
    this.actor1.accessibleTitle = 'Actor 1';
    this.actor1.accessibleHint = 'one';
    this.actor2 = this.row.add.entity('actor', { color: Front.caper });
    this.actor2.accessibleTitle = 'Actor 2';
    this.actor2.accessibleHint = 'two';
    this.button = this.row.add.button({
      scale: 0.16,
      textures: { default: 'caper', hover: 'caper2' },
      sheet: 'game/sheet',
      cursor: 'pointer',
      accessible: true,
      accessibleTitle: 'Button',
      accessibleHint: 'A sprite button',
    });
    this.button.view.anchor.set(0.5);
    this.actor1.x = 50;
    this.actor2.x = this.actor1.x + 100 + GAP;
    this.button.x = this.actor2.x + 50 + GAP + this.button.width / 2;

    // Layer one is the scene's layer (the frame's chrome is already in it); layer two is actor 2 alone.
    this.app.focus.add([this.actor1, this.actor2, this.button], this.id);
    this.app.focus.addFocusLayer('two', false, this.actor2);
    this.app.focus.setFocusLayer(this.id);

    this.stageLabel = this.stage.add.container();
    this.stageLabelBg = this.stageLabel.add.graphics();
    this.stageLabelText = this.stageLabel.add.text({
      text: '',
      x: 12,
      y: 9,
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });

    this.addSignalConnection(
      this.app.focus.onFocusLayerChange.connect(() => this.showLayer()),
      this.app.keyboard.onKeyUp('A').connect(() => this.nextTint()),
      this.app.keyboard.onKeyUp('F').connect(() => this.swapLayer()),
    );
    this.showLayer();
    this.resizeStage(this.stageSize);
  }

  private swapLayer() {
    this.app.focus.setFocusLayer(this.app.focus.currentLayerId === 'two' ? this.id : 'two');
  }

  private nextTint() {
    this.tintIndex = (this.tintIndex + 1) % TINTS.length;
    this.actor1.setTint(TINTS[this.tintIndex]);
  }

  private showLayer() {
    if (this.destroyed || !this.stageLabelText) return;
    const two = this.app.focus.currentLayerId === 'two';
    this.stageLabelText.text = `FOCUS LAYER: ${two ? 'TWO' : 'ONE'}`;
    this.stageLabelBg
      .clear()
      .roundRect(0, 0, Math.ceil(this.stageLabelText.width) + 24, Math.ceil(this.stageLabelText.height) + 18, 4)
      .fill(Front.label);
    this.panel?.code.setLiveLine(
      two ? "this.app.focus.setFocusLayer('two');" : 'this.app.focus.setFocusLayer(this.id);',
    );
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.block) return;
    const margin = Math.min(MARGIN, width * 0.06);
    const inner = width - margin * 2;
    this.headline.scale.set(1);
    this.headline.scale.set(Math.min(1, inner / this.headline.width));
    this.sub.style.wordWrapWidth = Math.min(560, inner);
    this.sub.position.set(2, this.headline.height + 16);
    this.row.position.set(0, this.sub.y + this.sub.height + 64 + 50);
    this.block.position.set(-width / 2 + margin, -this.block.height / 2);
    this.stageLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }
}
