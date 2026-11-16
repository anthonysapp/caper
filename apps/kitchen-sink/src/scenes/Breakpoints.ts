import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { type Container, defineScene, type FlexContainer, type Size } from '@caperjs/core';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'breakpoints',
  debug: {
    group: 'Framework',
    label: 'Breakpoints',
  },
});

/** The ladder from caper.config.ts (`defineBreakpoints`), drawn as a ruler. */
const TIERS = [
  { name: 'mobile', stop: 0 },
  { name: 'tablet', stop: 768 },
  { name: 'desktop', stop: 1024 },
  { name: 'wide', stop: 1440 },
];
/** caper.config.ts declares `stacked: { below: 880 }`; the slider re-defines it and destroy puts it back. */
const STACKED_BELOW = 880;
const RULER_MAX = 1920;
const BOX = 56;
const MARGIN = 48;
/** `.stage-label`: 16px in from the stage corner, 9 / 12 padding, radius 4, JetBrains Mono 12. */
const LABEL_INSET = 16;
/** Below this stage width (phone) the type steps down, the ruler shows stops only, the block tucks under the label. */
const NARROW = 600;
/** Narrow: the block's top, clear of the stage label. */
const NARROW_TOP = 56;

/**
 * `app.breakpoints` reads the renderer size, which is the whole window, not this stage. So the demo
 * measures the real window and says so on the stage; resize the window (or move the slider) to see
 * the three wiring styles:
 *
 * - `bp.onChange` drives `refresh`: it fires only when a name flips, never on every resize tick.
 * - `bp.value({ mobile: 1, tablet: 2, desktop: 3, wide: 4 })` cascades a column count from the tier.
 * - `bp.when('stacked', ...)` with `bp.onLeave('stacked', ...)` drives the box row's own layout switch.
 */
export default class BreakpointsScene extends DemoScene {
  private block: Container;
  private headline: Text;
  private readout: Text;
  private ruler: Graphics;
  private rulerLabels: Text[] = [];
  private boxRow: FlexContainer;
  private stackedBelow = STACKED_BELOW;
  private stageLabel: Container;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'slider',
          label: 'Stacked below',
          min: 480,
          max: 1920,
          step: 40,
          value: this.stackedBelow,
          format: (v) => `${v} px`,
          onChange: (v) => {
            this.stackedBelow = v;
            this.app.breakpoints.define('stacked', { below: v });
            this.panel?.code.setLiveLine(`bp.define('stacked', { below: ${v} });`);
            this.drawRuler();
          },
        },
      ],
      code: [
        'const bp = this.app.breakpoints;',
        'const columns = bp.value({',
        '  mobile: 1, tablet: 2,',
        '  desktop: 3, wide: 4,',
        '});',
        "bp.when('stacked', () =>",
        '  this.setStacked(true));',
        "bp.onLeave('stacked', () =>",
        '  this.setStacked(false));',
        'bp.onChange.connect(() =>',
        '  this.refresh());',
      ].join('\n'),
      liveLine: `bp.define('stacked', { below: ${STACKED_BELOW} });`,
      uses: ['app.breakpoints', 'bp.value', 'bp.when', 'bp.define'],
      source: 'apps/kitchen-sink/src/scenes/Breakpoints.ts',
    });
  }

  async initialize() {
    await super.initialize();

    this.block = this.stage.add.container();
    this.headline = this.block.add.text({
      text: '',
      style: { fontFamily: FONT_DISPLAY, fontSize: 80, lineHeight: 84, fill: Front.label },
    });
    this.readout = this.block.add.text({
      text: '',
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage, wordWrap: true },
    });
    this.ruler = this.block.add.graphics();
    for (const tier of TIERS) {
      this.rulerLabels.push(
        this.block.add.text({
          text: `${tier.name.toUpperCase()}\n${tier.stop}`,
          style: { fontFamily: FONT_CODE, fontSize: 12, lineHeight: 16, fill: Front.sage },
        }),
      );
    }
    this.boxRow = this.block.add.flexContainer({ gap: 12, alignItems: 'flex-start' });

    this.stageLabel = this.stage.add.container();
    const labelBg = this.stageLabel.add.graphics();
    const labelText = this.stageLabel.add.text({
      text: 'MEASURED ON: THE WINDOW',
      x: 12,
      y: 9,
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    labelBg.roundRect(0, 0, Math.ceil(labelText.width) + 24, Math.ceil(labelText.height) + 18, 4).fill(Front.label);

    const bp = this.app.breakpoints;
    this.addSignalConnection(
      bp.when('stacked', () => this.setStacked(true)),
      bp.onLeave('stacked', () => this.setStacked(false)),
      bp.onChange.connect(() => this.refresh()),
    );
    this.refresh();
  }

  private refresh() {
    const bp = this.app.breakpoints;
    const columns = bp.value({ mobile: 1, tablet: 2, desktop: 3, wide: 4 }) ?? 1;
    const tier = String(bp.current);
    this.headline.text = `${tier[0].toUpperCase()}${tier.slice(1)}.`;

    this.boxRow.removeChildren().forEach((child) => child.destroy());
    for (let i = 0; i < columns; i++) {
      this.boxRow.add
        .graphics({ layout: { width: BOX, height: BOX } })
        .roundRect(0, 0, BOX, BOX, 6)
        .fill(Front.caper);
    }
    this.boxRow.updateLayout();
    this.resizeStage(this.stageSize);
  }

  private setStacked(stacked: boolean) {
    if (!this.boxRow) return;
    this.boxRow.flexDirection = stacked ? 'column' : 'row';
    this.boxRow.updateLayout();
    this.resizeStage(this.stageSize);
  }

  /** The ladder as a ruler: one band per tier, the stacked line in Sage, the window width in Caper. */
  private drawRuler() {
    const { width } = this.stageSize;
    const w = Math.min(640, width - (width < NARROW ? 16 : Math.min(MARGIN, width * 0.06)) * 2);
    const x = (px: number) => Math.round((Math.min(px, RULER_MAX) / RULER_MAX) * w);
    const g = this.ruler.clear();
    TIERS.forEach((tier, i) => {
      const end = TIERS[i + 1]?.stop ?? RULER_MAX;
      const active = this.app.breakpoints.current === tier.name;
      g.rect(x(tier.stop), 0, x(end) - x(tier.stop) - 2, 12).fill(active ? Front.label : Front.deepBrine);
      this.rulerLabels[i].position.set(this.ruler.x + x(tier.stop), this.ruler.y + 22);
      this.rulerLabels[i].style.fill = active ? Front.label : Front.sage;
    });
    g.rect(x(this.stackedBelow) - 1, -8, 3, 28).fill(Front.sage);
    g.rect(x(this.app.breakpoints.width) - 2, -14, 5, 40).fill(Front.caper);
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.block) return;
    const bp = this.app.breakpoints;
    const narrow = width < NARROW;
    const margin = narrow ? 16 : Math.min(MARGIN, width * 0.06);
    Object.assign(this.headline.style, narrow ? { fontSize: 40, lineHeight: 44 } : { fontSize: 80, lineHeight: 84 });
    Object.assign(this.readout.style, narrow ? { fontSize: 14, lineHeight: 18 } : { fontSize: 20, lineHeight: 28 });
    TIERS.forEach((tier, i) => {
      this.rulerLabels[i].text = narrow ? `${tier.stop}` : `${tier.name.toUpperCase()}\n${tier.stop}`;
    });
    const stacked = bp.is('stacked') ? 'stacked' : 'not stacked';
    this.readout.text =
      `The window is ${bp.width} by ${bp.height}, ${bp.orientation}, ${stacked}. ` +
      'Breakpoints read the whole window, not this frame. Resize it to cross a tier.';
    this.readout.style.wordWrapWidth = Math.min(560, width - margin * 2);
    this.readout.position.set(2, this.headline.height + (narrow ? 8 : 12));
    this.ruler.position.set(0, this.readout.y + this.readout.height + (narrow ? 24 : 40));
    this.drawRuler();
    this.boxRow.position.set(0, this.ruler.y + (narrow ? 52 : 80));
    const y = -this.block.height / 2;
    this.block.position.set(-width / 2 + margin, narrow ? Math.max(-height / 2 + NARROW_TOP, y) : y);
    this.stageLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }

  destroy() {
    super.destroy();
    // `define` changes the app-wide mode, so put the config's rule back on the way out.
    this.app.breakpoints.define('stacked', { below: STACKED_BELOW });
  }
}
