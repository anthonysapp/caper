import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE } from '@/utils/Constants';
import { type Container, defineScene, Input, type InputProps, type ScrollBox, type Size } from '@caperjs/core';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'ui-input',
  debug: {
    group: 'UI',
    label: 'Input',
    order: 6,
  },
});

const FIELD_W = 404;
const FIELD_H = 48;
const CAPTION_GAP = 8;
const ROW_GAP = 22;
/** `.stage-label`: 16px in from the stage corner, 9 / 12 padding, radius 4, JetBrains Mono 12. */
const LABEL_INSET = 16;
const CARD_PAD = 32;
/**
 * Below this stage width (phone) the column is not scaled (its type would fall under 12px): the fields
 * narrow to the stage and the card scrolls in a ScrollBox under the status label.
 */
const NARROW = 600;
const NARROW_MARGIN = 16;
const NARROW_PAD = 16;
const NARROW_TOP = 56;

/** On phones and touch screens the focused field is cloned big at the top, over a Deep brine backing. */
const overlaySettings = {
  activeFilter: ['mobile', 'touch'] as ('mobile' | 'touch')[],
  marginTop: 60,
  scale: 2.5,
  backing: { active: true, color: Front.deepBrine },
};

/** Shared look: a Label pill with an Ink edge, Ink text, Caper selection. */
const base: Partial<InputProps> = {
  minWidth: FIELD_W,
  padding: [12, 18],
  style: { fontFamily: FONT_BODY, fontSize: 18, fontWeight: '600', fill: Front.ink, align: 'left' },
  bg: { radius: FIELD_H / 2, fill: { color: Front.label }, stroke: { width: 2, color: Front.ink } },
  placeholder: { alpha: 0.55, color: Front.ink },
  selection: { color: Front.caper },
  caret: { color: Front.ink, alpha: 1 },
};

export default class UIInputScene extends DemoScene {
  private form: Container;
  private card: Graphics;
  private fields: Input[] = [];
  private captions: Text[] = [];
  /** Extra room above a field, for the placeholder that floats up out of it. */
  private extra: number[] = [];
  private status: Container;
  private statusBg: Graphics;
  private statusText: Text;
  /** Narrow only: scrolls the card under the status label. */
  private box?: ScrollBox;
  private fieldW = FIELD_W;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [
            { label: 'Fill in', line: "name.value = 'Ada';", onPress: () => this.fill() },
            { label: 'Clear', line: "name.value = '';", onPress: () => this.fields.forEach((f) => (f.value = '')) },
            {
              label: 'Focus',
              line: 'this.app.focus.setFocus(name);',
              onPress: () => this.app.focus.setFocus(this.fields[0]),
            },
          ],
        },
      ],
      code: [
        'const name = form.add.existing(',
        '  new Input({',
        '    ...base,',
        "    placeholder: { text: 'Your name' },",
        '  }),',
        ');',
        'name.onChange.connect(({ value }) =>',
        '  this.setStatus(`NAME: ${value}`),',
        ');',
      ].join('\n'),
      liveLine: "name.value = 'Ada';",
      uses: ['Input', 'input.onChange', 'focusOverlay'],
      source: 'apps/kitchen-sink/src/scenes/ui/UIInputScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();

    // Fields sit in one container so the column can scale down on a narrow stage.
    const form = this.stage.add.container();
    this.form = form;
    this.card = form.add.graphics();
    const name = form.add.existing(
      new Input({
        ...base,
        placeholder: { ...base.placeholder, text: 'Your name' },
      }),
    );
    name.onChange.connect(({ value }) => this.setStatus(`NAME: ${value}`));
    this.addField(name, 'TEXT');

    const tel = this.addField(
      new Input({
        ...base,
        type: 'tel',
        placeholder: { ...base.placeholder, text: 'Phone, checked by a regex' },
        regex: /^1?-?\(?([2-9][0-9]{2})\)?[-. ]?([2-9][0-9]{2})[-. ]?([0-9]{4})$/,
        error: {
          input: { fill: Front.tomato },
          bg: { fill: Front.label, stroke: { width: 3, color: Front.tomato } },
        },
      }),
      'TEL',
    );
    tel.onError.connect(() => this.setStatus('TEL: NOT A PHONE NUMBER'));

    this.addField(
      new Input({ ...base, type: 'password', placeholder: { ...base.placeholder, text: 'Password' } }),
      'PASSWORD',
    );
    this.addField(
      new Input({
        ...base,
        placeholder: {
          ...base.placeholder,
          text: 'Table number',
          positionOnType: 'top',
          scaleOnType: 0.7,
          animationOnType: { duration: 0.2, alpha: 1 },
          offsetOnType: { x: -12, y: 2 },
        },
      }),
      'FLOATING PLACEHOLDER',
      14,
    );
    this.addField(
      new Input({
        ...base,
        placeholder: { ...base.placeholder, text: 'Grows to fill a phone screen' },
        focusOverlay: overlaySettings,
      }),
      'TOUCH OVERLAY',
    );

    this.status = this.stage.add.container();
    this.statusBg = this.status.add.graphics();
    this.statusText = this.status.add.text({
      text: '',
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.setStatus('TYPE IN A FIELD');

    this.app.focus.add(this.fields, this.id);
    this.resizeStage(this.stageSize);
  }

  private addField(input: Input, caption: string, extra = 0) {
    this.extra.push(extra);
    if (!input.parent) {
      this.form.add.existing(input);
    }
    this.fields.push(input);
    this.captions.push(
      this.form.add.text({
        text: caption,
        style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.ink },
      }),
    );
    return input;
  }

  private fill() {
    // Not the password: a value set from code shows in clear text (KNOWN_BUGS.md).
    const [name, tel, , table] = this.fields;
    name.value = 'Ada';
    tel.value = '555-867-5309';
    table.value = '4';
  }

  private setStatus(text: string) {
    if (this.destroyed || !this.statusText) return;
    this.statusText.text = text;
    this.statusText.position.set(12, 9);
    this.statusBg
      .clear()
      .roundRect(0, 0, Math.ceil(this.statusText.width) + 24, Math.ceil(this.statusText.height) + 18, 4)
      .fill(Front.label);
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.status) return;
    const narrow = width < NARROW;
    const pad = narrow ? NARROW_PAD : CARD_PAD;
    const fieldW = narrow ? width - NARROW_MARGIN * 2 - 6 - pad * 2 : FIELD_W;
    if (fieldW !== this.fieldW) {
      this.fieldW = fieldW;
      for (const field of this.fields) {
        field.options.minWidth = fieldW;
        field.resetBg();
      }
    }
    const caption = this.captions[0].height;
    const pitch = caption + CAPTION_GAP + FIELD_H + ROW_GAP;
    const total = pitch * this.fields.length - ROW_GAP + this.extra.reduce((a, b) => a + b, 0);
    const x = -fieldW / 2;
    let y = pad;
    this.fields.forEach((field, i) => {
      this.captions[i].position.set(x, y);
      field.position.set(x, y + caption + CAPTION_GAP + this.extra[i]);
      y += pitch + this.extra[i];
    });
    // The form sits on a Label card with a hard Deep brine shadow.
    const cardW = fieldW + pad * 2;
    const cardH = total + pad * 2;
    this.card
      .clear()
      .roundRect(x - pad + 6, 6, cardW, cardH, 10)
      .fill(Front.deepBrine)
      .roundRect(x - pad, 0, cardW, cardH, 10)
      .fill(Front.label);
    if (narrow) {
      // A transparent block keeps NARROW_MARGIN under the card's shadow inside the scroll range.
      this.card.rect(x - pad, cardH, 1, 6 + NARROW_MARGIN).fill({ color: 0, alpha: 0 });
    }
    this.status.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
    if (narrow) {
      this.box ??= this.stage.addChildAt(this.make.scrollBox({ width, height }), this.stage.getChildIndex(this.form));
      this.box.visible = true;
      this.box.content.add.existing(this.form);
      this.form.scale.set(1);
      this.form.position.set(width / 2, 0);
      this.box.position.set(-width / 2, -height / 2 + NARROW_TOP);
      this.box.setSize(width, height - NARROW_TOP);
      this.box.refresh();
      return;
    }
    if (this.box?.visible) {
      this.box.visible = false;
      this.stage.addChildAt(this.form, this.stage.getChildIndex(this.box));
      this.form.x = 0;
    }
    const scale = Math.min(1, (width - 32) / (cardW + 6), (height - 96) / (cardH + 6));
    this.form.scale.set(scale);
    this.form.y = (-cardH / 2) * scale;
  }


  public destroy() {
    // Blur first: Input.destroy leaves a focused field's touch overlay behind (KNOWN_BUGS.md); a blur removes it.
    if (document.activeElement instanceof HTMLInputElement) {
      document.activeElement.blur();
    }
    super.destroy();
  }
}
