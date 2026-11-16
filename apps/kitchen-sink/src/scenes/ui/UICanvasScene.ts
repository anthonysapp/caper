import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_CODE } from '@/utils/Constants';
import { type Container, defineScene, type Size, type UICanvas, type UICanvasEdge } from '@caperjs/core';
import type { Graphics } from 'pixi.js';

export const scene = defineScene({
  id: 'ui-canvas',
  debug: {
    group: 'UI',
    label: 'UI Canvas',
    order: 4,
  },
});

const REGIONS: UICanvasEdge[] = [
  'top left',
  'top',
  'top right',
  'left',
  'center',
  'right',
  'bottom left',
  'bottom',
  'bottom right',
];

/**
 * A UICanvas pinned to the stage rect (not the whole screen, which belongs to the shell), with a chip in
 * each of its nine regions. Size and padding shrink the canvas inside the stage so the regions visibly follow.
 */
export default class UICanvasScene extends DemoScene {
  private ui: UICanvas;
  private bounds: Graphics;
  private padding = 24;
  private percent = 100;
  private chip: Container;
  private chipAlign: UICanvasEdge = 'center';

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'slider',
          label: 'Size',
          min: 40,
          max: 100,
          step: 5,
          value: this.percent,
          format: (v) => `${v} %`,
          onChange: (v) => {
            this.percent = v;
            this.fit();
            this.panel?.code.setLiveLine(`ui.size = [${this.ui.width | 0}, ${this.ui.height | 0}];`);
          },
        },
        {
          type: 'slider',
          label: 'Padding',
          min: 0,
          max: 80,
          step: 4,
          value: this.padding,
          format: (v) => `${v} px`,
          onChange: (v) => {
            this.padding = v;
            this.ui.padding = v;
            this.drawBounds();
            this.panel?.code.setLiveLine(`ui.padding = ${v};`);
          },
        },
        {
          type: 'buttons',
          items: [
            {
              label: 'Move a chip',
              onPress: () => this.moveChip(),
            },
          ],
        },
      ],
      code: [
        'const ui = this.stage.add.uiCanvas({',
        '  size: this.stageSize,',
        '  padding: 24,',
        '  useSafeArea: false,',
        '});',
        'ui.addElement(chip, {',
        "  align: 'top left',",
        '});',
      ].join('\n'),
      liveLine: 'ui.padding = 24;',
      uses: ['this.add.uiCanvas', 'ui.addElement', 'ui.removeElement'],
      source: 'apps/kitchen-sink/src/scenes/ui/UICanvasScene.ts',
    });
  }

  async initialize() {
    await super.initialize();

    this.bounds = this.stage.add.graphics();
    const ui = this.stage.add.uiCanvas({
      size: this.stageSize,
      padding: 24,
      useSafeArea: false,
    });
    this.ui = ui;
    for (const region of REGIONS) {
      const chip = this.makeChip(region === 'top' ? 'top center' : region === 'bottom' ? 'bottom center' : region);
      ui.addElement(chip, {
        align: region,
      });
      if (region === 'center') {
        this.chip = chip;
      }
    }
    this.resizeStage(this.stageSize);
  }

  /** A Label chip with the region's name in mono caps. */
  private makeChip(name: string) {
    const chip = this.make.container();
    const bg = chip.add.graphics();
    const text = chip.add.text({
      text: name.toUpperCase(),
      x: 12,
      y: 9,
      style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.ink },
    });
    bg.roundRect(0, 0, Math.ceil(text.width) + 24, Math.ceil(text.height) + 18, 4).fill(Front.label);
    // UICanvas does not mark a plain Container as a leaf, so it would measure 0 x 0 (KNOWN_BUGS.md).
    chip.layout = { isLeaf: true };
    return chip;
  }

  /** Hop the centre chip to the next region: remove it, then add it again with another `align`. */
  private moveChip() {
    const next = REGIONS[(REGIONS.indexOf(this.chipAlign) + 1) % REGIONS.length];
    this.ui.removeElement(this.chip);
    this.ui.addElement(this.chip, { align: next });
    this.chipAlign = next;
    this.panel?.code.setLiveLine(`ui.addElement(chip, { align: '${next}' });`);
  }

  private fit() {
    const { width, height } = this.stageSize;
    const w = Math.round((width * this.percent) / 100);
    const h = Math.round((height * this.percent) / 100);
    this.ui.size = [w, h];
    this.ui.position.set(-w / 2, -h / 2);
    this.drawBounds();
  }

  /** The canvas rect and its padding band, drawn here in brand instead of the core debug overlay. */
  private drawBounds() {
    const w = Math.round((this.stageSize.width * this.percent) / 100);
    const h = Math.round((this.stageSize.height * this.percent) / 100);
    const p = this.padding;
    const g = this.bounds.clear();
    g.rect(-w / 2, -h / 2, w, h).fill(Front.deepBrine);
    g.rect(-w / 2 + p, -h / 2 + p, w - p * 2, h - p * 2).fill(Front.brine);
    g.rect(-w / 2, -h / 2, w, h).stroke({ width: 2, color: Front.sage, alpha: 0.6, alignment: 1 });
  }

  protected resizeStage(_size: Size) {
    if (!this.ui) return;
    this.fit();
  }
}
