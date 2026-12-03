import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_DISPLAY } from '@/utils/Constants';
import { defineScene, type FlexContainer, type JustifyContent, type Size } from '@caperjs/core';
import type { Graphics } from 'pixi.js';

export const scene = defineScene({
  id: 'flex-container',
  debug: {
    group: 'UI',
    label: 'Flex Container',
    order: 3,
  },
});

const MARGIN = 48;
const TILE = 96;
/** Tile heights cycle so `alignItems` has something to show. */
const HEIGHTS = [96, 72, 120];

export default class FlexContainerScene extends DemoScene {
  private flex: FlexContainer;
  private outline: Graphics;
  private items = 5;
  private gap = 16;
  private box: Size = { width: 800, height: 320 };

  protected demo() {
    const set = (line: string, run: () => void) => () => {
      run();
      this.flex.updateLayout();
      this.panel?.code.setLiveLine(line);
    };
    const justify = (label: string, value: JustifyContent) => ({
      label,
      line: `flex.justifyContent = '${value}';`,
      onPress: set(`flex.justifyContent = '${value}';`, () => (this.flex.justifyContent = value)),
    });
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          sticky: true,
          items: [
            {
              label: 'Row',
              line: "flex.flexDirection = 'row';",
              onPress: set("flex.flexDirection = 'row';", () => (this.flex.flexDirection = 'row')),
            },
            {
              label: 'Column',
              line: "flex.flexDirection = 'column';",
              onPress: set("flex.flexDirection = 'column';", () => (this.flex.flexDirection = 'column')),
            },
          ],
        },
        {
          type: 'buttons',
          sticky: true,
          items: [
            justify('Start', 'flex-start'),
            justify('Center', 'center'),
            justify('End', 'flex-end'),
            justify('Between', 'space-between'),
          ],
        },
        {
          type: 'slider',
          label: 'Gap',
          min: 0,
          max: 60,
          step: 2,
          value: this.gap,
          format: (v) => `${v} px`,
          onChange: (v) => {
            this.gap = v;
            set(`flex.gap = ${v};`, () => (this.flex.gap = v))();
          },
        },
        {
          type: 'slider',
          label: 'Items',
          min: 1,
          max: 12,
          step: 1,
          value: this.items,
          onChange: (v) => {
            this.items = v;
            this.addItems();
          },
        },
        {
          type: 'toggle',
          label: 'Wrap',
          value: false,
          onChange: (on) => {
            const wrap = on ? 'wrap' : 'nowrap';
            set(`flex.flexWrap = '${wrap}';`, () => (this.flex.flexWrap = wrap))();
          },
        },
      ],
      code: [
        'const flex = stage.add.flexContainer({',
        "  flexDirection: 'row',",
        "  justifyContent: 'flex-start',",
        "  alignItems: 'center',",
        '  gap: 16,',
        '  layout: { width: 800, height: 320 },',
        '});',
        'flex.add.existing(tile); // per tile',
      ].join('\n'),
      liveLine: "flex.flexDirection = 'row';",
      uses: ['this.add.flexContainer', 'flex.updateLayout'],
      source: 'apps/kitchen-sink/src/scenes/ui/FlexContainerScene.ts',
    });
  }

  async initialize() {
    await super.initialize();

    const stage = this.stage;
    this.outline = stage.add.graphics();
    const flex = stage.add.flexContainer({
      flexDirection: 'row',
      justifyContent: 'flex-start',
      alignItems: 'center',
      gap: 16,
      layout: { width: 800, height: 320 },
    });
    this.flex = flex;
    this.addItems();
    this.resizeStage(this.stageSize);
  }

  private addItems() {
    this.flex.removeChildren().forEach((child) => child.destroy({ children: true }));
    for (let i = 0; i < this.items; i++) {
      const height = HEIGHTS[i % HEIGHTS.length];
      // Build the tile first, then hand it to the flex: it is measured as a leaf when it joins.
      const tile = this.make.container();
      tile.add
        .graphics()
        .roundRect(0, 0, TILE, height, 10)
        .fill(i === 0 ? Front.caper : Front.label);
      const label = tile.add.text({
        text: String(i + 1).padStart(2, '0'),
        style: { fontFamily: FONT_DISPLAY, fontSize: 32, fill: Front.ink },
      });
      label.anchor.set(0.5);
      label.position.set(TILE / 2, height / 2);
      this.flex.add.existing(tile);
    }
    this.flex.updateLayout();
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.flex) return;
    const margin = Math.min(MARGIN, width * 0.06);
    this.box = { width: Math.round(width - margin * 2), height: Math.round(Math.min(height - margin * 2, 420)) };
    const { width: w, height: h } = this.box;
    this.flex.size = [w, h];
    this.flex.position.set(-w / 2, -h / 2);
    this.flex.updateLayout();
    // The container's own box, so justify and align have an edge to read against.
    this.outline
      .clear()
      .roundRect(-w / 2 - 12, -h / 2 - 12, w + 24, h + 24, 10)
      .stroke({ width: 2, color: Front.sage, alpha: 0.6 });
  }
}
