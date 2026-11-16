import type { CatalogEntry } from '@/shell/catalog';
import { catalog } from '@/shell/catalog';
import type { DemoControl, DemoSpec } from '@/shell/demo';
import { space } from '@/shell/layout';
import { Front } from '@/theme';
import { FONT_BODY, FONT_TITLE } from '@/utils/Constants';
import { type Button, Container, type IFocusable } from '@caperjs/core';
import type { Graphics, Container as PixiContainer, Text } from 'pixi.js';
import { UsesChip } from './Chip';
import CodeBlock from './CodeBlock';
import Link from './Link';
import { PillButton } from './PillButton';
import Seal from './Seal';
import Slider from './Slider';
import Tag from './Tag';
import Toggle from './Toggle';

export interface DemoPanelProps {
  entry: CatalogEntry;
  spec: DemoSpec;
  width: number;
  /** The panel's Label card is drawn at least this tall (it fills the column in the demo frame). */
  height?: number;
  /** F-PhoneDemo: no card, Label type on Brine, two-up 48px controls, code collapsed to the live line. */
  phone?: boolean;
}

const REPO = 'https://github.com/anthonysapp/caper/blob/main/';
const PAD = space.xl;
/** Slider and toggle rows have 44px hit areas but sit closer than that (board pitch is about 33). */
const ROW_PITCH = 38;
/** Between the panel's sections (Controls, Code, Uses). */
const SECTION = space.lg;
/** F-PhoneDemo `.controls`: 12px gaps, 48px pills. */
const PHONE_GAP = space.sm;

type Row = { node: PixiContainer; height: number; gap: number };

/**
 * The demo's right-hand Label card (`.recipe` in D1-Demo / F-Scene): seal, group, tag, title, blurb,
 * rule, Controls (one control per `DemoControl`), Code (with View source and TypeScript), Uses.
 * Focus rings here are Ink (never Caper green on Label); the code shell's Copy uses Caper.
 * Phone (`phone: true`, F-PhoneDemo): no card; seal, title and tag, Controls, Code collapsed.
 */
export default class DemoPanel extends Container {
  readonly panelWidth: number;
  panelHeight = 0;
  readonly code: CodeBlock;
  private props: DemoPanelProps;
  private bg: Graphics;
  private rows: Row[] = [];
  private caption?: Text;
  /** Side and top / bottom padding of the card (none on phone, where there is no card). */
  private pad: number = PAD;
  private _focusables: IFocusable[] = [];

  constructor(props: DemoPanelProps) {
    super();
    this.props = props;
    const { entry, spec } = props;
    const width = (this.panelWidth = props.width);
    const inner = width - PAD * 2;
    this.bg = this.add.graphics();
    if (props.phone) {
      this.pad = 0;
      this.code = this.buildPhone();
      this.layoutPanel();
      return;
    }

    // Header: seal left; group caps and tag right, centred on the seal.
    const header = this.add.container();
    const job = catalog.findIndex((e) => e.id === entry.id) + 1;
    header.add.existing(new Seal({ job, size: 52 }));
    let right = inner;
    if (entry.experimental) {
      const tag = header.add.existing(new Tag());
      right -= tag.tagWidth;
      tag.position.set(right, 26 - tag.tagHeight / 2);
      right -= 12;
    }
    const group = header.add.existing(this.caps(entry.group, '600'));
    group.position.set(right - group.width, 26 - group.height / 2);
    this.push(header, 52, 0);

    const title = this.add.text({
      text: entry.name,
      style: {
        fontFamily: FONT_TITLE,
        fontSize: 42,
        lineHeight: 43,
        letterSpacing: -0.5,
        fill: Front.ink,
        wordWrap: true,
        wordWrapWidth: inner,
      },
    });
    this.push(title, title.height, space.sm);
    const blurb = this.add.text({
      text: entry.blurb,
      style: {
        fontFamily: FONT_BODY,
        fontSize: 18,
        lineHeight: 22.5,
        fill: Front.ink,
        wordWrap: true,
        wordWrapWidth: inner,
      },
    });
    this.push(blurb, blurb.height, space.xs);
    const rule = this.add.graphics().rect(0, 0, inner, 2).fill(Front.brine);
    this.push(rule, 2, space.md);

    // Controls
    let sticky: { label: string } | undefined;
    if (spec.controls.length) {
      const head = this.add.existing(this.caps('Controls'));
      this.push(head, head.height, space.md);
      let first = true;
      for (const control of spec.controls) {
        const pressed = this.addControl(control, inner, first);
        sticky ??= pressed;
        first = false;
      }
    }

    // Code
    const codeHead = this.add.container();
    const codeCaps = codeHead.add.existing(this.caps('Code'));
    const source = codeHead.add.existing(
      new Link({ text: 'View source', fontSize: 12, color: Front.ink, underline: true, arrow: 'ne', ring: Front.ink }),
    );
    source.position.set(codeCaps.width + 12, codeCaps.height / 2 - source.linkHeight / 2);
    source.onPress.connect(() => window.open(REPO + spec.source, '_blank', 'noopener'));
    const lang = codeHead.add.existing(this.caps('TypeScript'));
    lang.x = inner - lang.width;
    this.push(codeHead, codeCaps.height, SECTION);
    this.code = this.add.existing(new CodeBlock({ code: spec.code, liveLine: spec.liveLine, width: inner }));
    this.push(this.code, 0, space.sm);
    this.addSignalConnection(this.code.onSizeChange.connect(() => this.layoutPanel()));
    if (sticky) {
      this.caption = this.add.text({
        text: '',
        style: { fontFamily: FONT_BODY, fontSize: 11, fill: Front.ink },
      });
      this.setCaption(sticky.label);
      this.push(this.caption, this.caption.height, space.xs);
    }

    // Uses
    if (spec.uses.length) {
      const usesHead = this.add.existing(this.caps('Uses'));
      this.push(usesHead, usesHead.height, SECTION);
      const chips = this.add.container();
      let x = 0;
      let y = 0;
      let rowHeight = 0;
      for (const use of spec.uses) {
        const chip = chips.add.existing(new UsesChip(use));
        if (x > 0 && x + chip.chipWidth > inner) {
          x = 0;
          y += rowHeight + space.xs;
        }
        chip.position.set(x, y);
        x += chip.chipWidth + space.xs;
        rowHeight = chip.chipHeight;
      }
      this.push(chips, y + rowHeight, space.sm);
    }

    this._focusables.push(source, this.code.copyButton, this.code.showAll);
    this.layoutPanel();
  }

  /** Draw the Label card at least `height` tall (the demo frame fills its column on resize). */
  setHeight(height: number | undefined) {
    this.props.height = height;
    this.layoutPanel();
  }

  /** Everything focusable in the panel, in reading order, for the scene's focus layer. */
  get focusables(): IFocusable[] {
    return this._focusables;
  }

  private push(node: PixiContainer, height: number, gap: number) {
    this.rows.push({ node, height, gap });
  }

  /** Adds one control's row(s). Returns the initially pressed sticky item, if any. */
  private addControl(control: DemoControl, inner: number, first: boolean): { label: string } | undefined {
    if (control.type === 'slider') {
      const slider = this.add.existing(new Slider({ ...control, width: inner }));
      slider.onChange.connect(control.onChange);
      this._focusables.push(slider);
      this.push(slider, ROW_PITCH, first ? space.xs : 0);
      return undefined;
    }
    if (control.type === 'toggle') {
      const toggle = this.add.existing(new Toggle({ ...control, width: inner }));
      toggle.onChange.connect(control.onChange);
      this._focusables.push(toggle);
      this.push(toggle, ROW_PITCH, first ? space.xs : 0);
      return undefined;
    }

    // Buttons: four equal columns when they fit (D1-Demo `.controls`), otherwise wrapped pills (F-Scene).
    const items = control.items;
    const gap = space.xs;
    const cell = Math.floor((inner - gap * 3) / 4);
    const grid = items.length <= 4 && items.every((item) => PillButton.measure('control', item.label) <= cell);
    const pills = items.map((item) => PillButton.make(this, 'control', item.label, grid ? cell : 0));
    let active: Button | undefined;
    if (control.sticky) {
      const index = items.findIndex((item) => item.line !== undefined && item.line === this.props.spec.liveLine);
      active = pills[Math.max(0, index)];
      PillButton.setKind(active, 'controlActive');
    }

    const box = this.add.container();
    let x = 0;
    let y = 0;
    pills.forEach((pill, i) => {
      if (x > 0 && x + pill.view.width > inner) {
        x = 0;
        y += 44 + gap;
      }
      box.add.existing(pill).position.set(x, y);
      x += pill.view.width + (grid ? gap : 8);

      const item = items[i];
      pill.onClick.connect(() => {
        item.onPress();
        if (item.line !== undefined) {
          this.code.setLiveLine(item.line);
        }
        if (control.sticky && pill !== active) {
          if (active) {
            PillButton.setKind(active, 'control');
          }
          active = pill;
          PillButton.setKind(pill, 'controlActive');
          this.setCaption(item.label);
        }
      });
      this._focusables.push(pill);
    });
    this.push(box, y + 44, space.sm);
    return active ? { label: items[pills.indexOf(active)].label } : undefined;
  }

  private setCaption(label: string) {
    if (this.caption) {
      this.caption.text = `The marked line runs ${label}.`;
    }
  }

  private caps(text: string, weight: '600' | '700' = '700', fill: number = Front.ink) {
    return this.make.text({
      text: text.toUpperCase(),
      style: { fontFamily: FONT_BODY, fontSize: 12, fontWeight: weight, letterSpacing: 0.96, fill },
    });
  }

  /** F-PhoneDemo `.job`, `.take` and `.method`, on Brine at the full panel width. Returns the code block. */
  private buildPhone(): CodeBlock {
    const { entry, spec } = this.props;
    const inner = this.panelWidth;

    // `.job-title`: a 48px seal spanning two rows, the 30px title, the tag under it.
    const header = this.add.container();
    const job = catalog.findIndex((e) => e.id === entry.id) + 1;
    const seal = header.add.existing(new Seal({ job, size: 48, capsSize: 12 }));
    const title = header.add.text({
      text: entry.name,
      x: 60,
      style: {
        fontFamily: FONT_TITLE,
        fontSize: 30,
        lineHeight: 31,
        letterSpacing: -0.4,
        fill: Front.label,
        wordWrap: true,
        wordWrapWidth: inner - 60,
      },
    });
    const tag = entry.experimental ? header.add.existing(new Tag({ fontSize: 12 })) : undefined;
    tag?.position.set(60, title.height + 6);
    let height = tag ? tag.y + tag.tagHeight : title.height;
    if (height < seal.size) {
      // Centre the title (and tag) on the seal.
      const shift = (seal.size - height) / 2;
      title.y += shift;
      if (tag) {
        tag.y += shift;
      }
      height = seal.size;
    }
    this.push(header, height, 0);

    // Controls: buttons two across, slider and toggle as 44px rows (one shared row when they pair up).
    if (spec.controls.length) {
      const head = this.add.existing(this.caps('Controls', '700', Front.label));
      this.push(head, head.height, space.xl);
      let gap = space.sm;
      for (let i = 0; i < spec.controls.length; i++) {
        const control = spec.controls[i];
        const next = spec.controls[i + 1];
        if (control.type === 'buttons') {
          this.addPhoneButtons(control, inner, gap);
        } else if (control.type === 'slider' && next?.type === 'toggle') {
          const row = this.add.container();
          const toggle = new Toggle({ ...next, width: undefined, onBrine: true, fontSize: 12 });
          const slider = row.add.existing(
            new Slider({ ...control, width: inner - toggle.toggleWidth - space.md, onBrine: true, fontSize: 12 }),
          );
          row.add.existing(toggle).x = inner - toggle.toggleWidth;
          slider.onChange.connect(control.onChange);
          toggle.onChange.connect(next.onChange);
          this._focusables.push(slider, toggle);
          this.push(row, 44, gap);
          i++;
        } else if (control.type === 'slider') {
          const slider = this.add.existing(new Slider({ ...control, width: inner, onBrine: true }));
          slider.onChange.connect(control.onChange);
          this._focusables.push(slider);
          this.push(slider, 44, gap);
        } else {
          const toggle = this.add.existing(new Toggle({ ...control, width: inner, onBrine: true }));
          toggle.onChange.connect(control.onChange);
          this._focusables.push(toggle);
          this.push(toggle, 44, gap);
        }
        gap = PHONE_GAP;
      }
    }

    // `.code-heading`: a 44px row, CODE left, View source right.
    const codeHead = this.add.container();
    const codeCaps = codeHead.add.existing(this.caps('Code', '700', Front.label));
    codeCaps.y = (44 - codeCaps.height) / 2;
    const source = codeHead.add.existing(new Link({ text: 'View source', fontSize: 12, underline: true, arrow: 'ne' }));
    source.x = inner - source.linkWidth;
    source.onPress.connect(() => window.open(REPO + spec.source, '_blank', 'noopener'));
    this.push(codeHead, 44, space.md);
    const code = this.add.existing(
      new CodeBlock({ code: spec.code, liveLine: spec.liveLine, width: inner, phone: true }),
    );
    this.push(code, 0, space.xs);
    this.addSignalConnection(code.onSizeChange.connect(() => this.layoutPanel()));
    this._focusables.push(source, code.copyButton, code.showAll);
    return code;
  }

  /** F-PhoneDemo `.controls`: outline pills two across (wrapped pills when a label does not fit). */
  private addPhoneButtons(control: Extract<DemoControl, { type: 'buttons' }>, inner: number, gap: number) {
    const items = control.items;
    const cell = Math.floor((inner - PHONE_GAP) / 2);
    const grid = items.every((item) => PillButton.measure('outline', item.label) <= cell);
    const pills = items.map((item) => PillButton.make(this, 'outline', item.label, grid ? cell : 0));
    let active: Button | undefined;
    if (control.sticky) {
      const index = items.findIndex((item) => item.line !== undefined && item.line === this.props.spec.liveLine);
      active = pills[Math.max(0, index)];
      PillButton.setKind(active, 'outlineActive');
    }
    const box = this.add.container();
    let x = 0;
    let y = 0;
    pills.forEach((pill, i) => {
      if (x > 0 && x + pill.view.width > inner) {
        x = 0;
        y += 48 + PHONE_GAP;
      }
      box.add.existing(pill).position.set(x, y);
      x += pill.view.width + PHONE_GAP;
      const item = items[i];
      pill.onClick.connect(() => {
        item.onPress();
        if (item.line !== undefined) {
          this.code.setLiveLine(item.line);
        }
        if (control.sticky && pill !== active) {
          if (active) {
            PillButton.setKind(active, 'outline');
          }
          active = pill;
          PillButton.setKind(pill, 'outlineActive');
        }
      });
      this._focusables.push(pill);
    });
    this.push(box, y + 48, gap);
  }

  private layoutPanel() {
    const pad = this.pad;
    let y = pad;
    for (const row of this.rows) {
      y += row.gap;
      row.node.position.set(pad, y);
      y += row.node === this.code ? this.code.blockHeight : row.height;
    }
    // Slider / toggle rows are pitched tighter than their 44px hit areas; keep the last one's full height.
    const last = this.rows[this.rows.length - 1];
    if (last && (last.node instanceof Slider || last.node instanceof Toggle)) {
      y += 44 - ROW_PITCH;
    }
    y += pad;
    this.panelHeight = Math.max(y, this.props.height ?? 0);
    if (this.props.phone) {
      return;
    }
    this.bg
      .clear()
      .roundRect(6, 6, this.panelWidth, this.panelHeight, 10)
      .fill(Front.deepBrine)
      .roundRect(0, 0, this.panelWidth, this.panelHeight, 10)
      .fill(Front.label);
  }
}
