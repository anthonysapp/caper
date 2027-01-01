import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY_BITMAP } from '@/utils/Constants';
import { defineScene, type Size } from '@caperjs/core';
import type { BitmapText, HTMLText, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'text',
  debug: {
    label: 'Text',
    group: 'UI',
    order: 0,
  },
});

const MARGIN = 48;
const CAPTION_GAP = 12;
const ROW_GAP = 48;
/** Below this stage width (phone) the samples shrink and wrap so all three rows fit. */
const NARROW = 600;
const NARROW_ROW_GAP = 16;
const SAMPLES = ['Text, from a web font', 'Hello from the shop'];

export default class TextScene extends DemoScene {
  private text: Text;
  private html: HTMLText;
  private bitmap: BitmapText;
  private captions: Text[] = [];
  private fontSize = 48;
  private sample = 0;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [{ label: 'Change text', onPress: () => this.changeText() }],
        },
        {
          type: 'slider',
          label: 'Size',
          min: 24,
          max: 72,
          step: 4,
          value: this.fontSize,
          format: (v) => `${v} px`,
          onChange: (v) => this.setFontSize(v),
        },
      ],
      code: [
        'this.stage.add.text({',
        "  text: 'Text, from a web font',",
        '  style: { fontFamily: FONT_BODY },',
        '});',
        'this.stage.add.htmlText({',
        "  text: 'HTML with <b>bold</b>',",
        '});',
        'this.stage.add.bitmapText({',
        "  text: 'Bitmap font',",
        '});',
      ].join('\n'),
      liveLine: `text.style.fontSize = ${this.fontSize};`,
      uses: ['this.add.text', 'this.add.htmlText', 'this.add.bitmapText'],
      source: 'apps/kitchen-sink/src/scenes/ui/TextScene.ts',
    });
  }

  async initialize() {
    await super.initialize();

    for (const name of ['TEXT', 'HTML TEXT', 'BITMAP TEXT']) {
      this.captions.push(
        this.stage.add.text({
          text: name,
          style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.sage },
        }),
      );
    }

    this.text = this.stage.add.text({
      text: SAMPLES[0],
      style: { fontFamily: FONT_BODY, fontSize: this.fontSize, fill: Front.label },
    });
    this.html = this.stage.add.htmlText({
      text:
        'HTML with <b>bold</b>, <i>italic</i>, <u>underline</u>, <s>strike</s> and ' +
        `<span style="color: #B5CC3A">a</span> <span style="color: #A9BDAE">second colour</span>.`,
      style: { fontFamily: FONT_BODY, fontSize: this.fontSize * 0.6, fill: Front.label, wordWrap: true },
    });
    this.bitmap = this.stage.add.bitmapText({
      text: 'Bitmap font',
      style: { fontFamily: FONT_DISPLAY_BITMAP, fontSize: this.fontSize, fill: Front.label },
    });

    this.resizeStage(this.stageSize);
  }

  private changeText() {
    this.sample = (this.sample + 1) % SAMPLES.length;
    this.text.text = SAMPLES[this.sample];
    this.panel?.code.setLiveLine(`text.text = '${SAMPLES[this.sample]}';`);
    this.resizeStage(this.stageSize);
  }

  private setFontSize(size: number) {
    this.fontSize = size;
    this.panel?.code.setLiveLine(`text.style.fontSize = ${size};`);
    this.resizeStage(this.stageSize);
  }

  /** The slider's size on a wide stage; on a narrow one, half of it, kept between 14 and 28. */
  private applyFontSize(narrow: boolean) {
    const size = narrow ? Math.min(28, Math.max(14, Math.round(this.fontSize / 2))) : this.fontSize;
    this.text.style.fontSize = size;
    this.html.style.fontSize = narrow ? Math.max(14, Math.round(size * 0.6)) : size * 0.6;
    this.bitmap.style.fontSize = size;
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.text) return;
    const narrow = width < NARROW;
    this.applyFontSize(narrow);
    const margin = narrow ? 16 : Math.min(MARGIN, width * 0.06);
    const rowGap = narrow ? NARROW_ROW_GAP : ROW_GAP;
    this.html.style.wordWrapWidth = Math.max(100, width - margin * 2);
    this.text.style.wordWrap = narrow;
    this.text.style.wordWrapWidth = width - margin * 2;
    const nodes = [this.text, this.html, this.bitmap];
    const total = nodes.reduce((sum, node, i) => sum + this.captions[i].height + CAPTION_GAP + node.height, 0);
    let y = Math.max(-height / 2 + margin, -(total + rowGap * 2) / 2);
    const x = -width / 2 + margin;
    nodes.forEach((node, i) => {
      this.captions[i].position.set(x, y);
      y += this.captions[i].height + CAPTION_GAP;
      node.position.set(x, y);
      y += node.height + rowGap;
    });
  }
}
