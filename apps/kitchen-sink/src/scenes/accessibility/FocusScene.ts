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
/** Below this stage width (phone): smaller headline, no keyboard copy, a tighter row, the block under the label. */
const NARROW = 600;
const NARROW_TOP = 56;
const NARROW_GAP = 16;
/** The resting ring matches ExampleOutliner on an actor: focus area 130 square, 4 out, 3 wide, radius 10. */
const RING_HALF = 65 + 4 + 1.5;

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
  /** Drawn on the layer's first actor while keyboard focus is off, so the demo shows a ring at rest. */
  private names: Text[] = [];
  private restRing: Graphics;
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
    for (const i of [1, 2]) {
      this.names.push(
        this.row.add.text({
          text: `Actor ${i}`,
          y: RING_HALF + 16,
          style: { fontFamily: FONT_BODY, fontWeight: '700', fontSize: 16, fill: Front.label },
        }),
      );
    }
    this.placeRow(GAP);
    this.restRing = this.row.add
      .graphics()
      .roundRect(-RING_HALF, -RING_HALF, RING_HALF * 2, RING_HALF * 2, 10)
      .stroke({ width: 3, color: Front.caper });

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
    this.restRing.x = (two ? this.actor2 : this.actor1).x;
    this.stageLabelText.text = `FOCUS LAYER: ${two ? 'TWO' : 'ONE'}`;
    this.stageLabelBg
      .clear()
      .roundRect(0, 0, Math.ceil(this.stageLabelText.width) + 24, Math.ceil(this.stageLabelText.height) + 18, 4)
      .fill(Front.label);
    this.panel?.code.setLiveLine(
      two ? "this.app.focus.setFocusLayer('two');" : 'this.app.focus.setFocusLayer(this.id);',
    );
  }

  update() {
    // Keyboard focus draws the real ring; the resting one steps aside while it is on.
    if (!this.restRing) return;
    const resting = !this.app.focus.active;
    this.restRing.visible = resting;
    if (resting) {
      // The ringed actor looks focused too (Actor.focusIn sets alpha 1).
      const ringed = this.app.focus.currentLayerId === 'two' ? this.actor2 : this.actor1;
      this.actor1.alpha = ringed === this.actor1 ? 1 : 0.5;
      this.actor2.alpha = ringed === this.actor2 ? 1 : 0.5;
    }
  }

  /** Actor 1, actor 2 and the button, `gap` apart, with the names under the actors. */
  private placeRow(gap: number) {
    this.actor1.x = 50 + 20;
    this.actor2.x = this.actor1.x + 100 + gap + 40;
    this.button.x = this.actor2.x + 50 + gap + 20 + this.button.width / 2;
    [this.actor1, this.actor2].forEach((actor, i) => (this.names[i].x = actor.x - this.names[i].width / 2));
    if (this.restRing) {
      this.restRing.x = (this.app.focus.currentLayerId === 'two' ? this.actor2 : this.actor1).x;
    }
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.block) return;
    const narrow = width < NARROW;
    const margin = narrow ? 16 : Math.min(MARGIN, width * 0.06);
    const inner = width - margin * 2;
    Object.assign(this.headline.style, narrow ? { fontSize: 32, lineHeight: 34 } : { fontSize: 72, lineHeight: 76 });
    this.headline.scale.set(1);
    this.headline.scale.set(Math.min(1, inner / this.headline.width));
    this.sub.visible = !narrow;
    this.sub.style.wordWrapWidth = Math.min(560, inner);
    this.sub.position.set(2, this.headline.height + 16);
    this.names.forEach((name) => (name.style.fontSize = 16));
    this.placeRow(narrow ? NARROW_GAP : GAP);
    if (narrow) {
      // Scale the row to the stage; the names grow back so they read at 12px or more.
      this.row.scale.set(1);
      const bounds = this.row.getLocalBounds();
      const scale = Math.min(1, inner / bounds.maxX);
      this.row.scale.set(scale);
      this.names.forEach((name) => (name.style.fontSize = Math.max(16, Math.ceil(12 / scale))));
      this.placeRow(NARROW_GAP);
      this.row.position.set(0, this.headline.height + 16 - bounds.minY * scale);
    } else {
      this.row.scale.set(1);
      this.row.position.set(0, this.sub.y + this.sub.height + 64 + 50);
    }
    const y = -this.block.height / 2;
    this.block.position.set(-width / 2 + margin, narrow ? Math.max(-height / 2 + NARROW_TOP, y) : y);
    this.stageLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }
}
