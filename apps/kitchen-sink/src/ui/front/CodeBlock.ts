import { space } from '@/shell/layout';
import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE } from '@/utils/Constants';
import { type Button, Container, Signal } from '@caperjs/core';
import { gsap } from 'gsap';
import type { DestroyOptions, Graphics } from 'pixi.js';
import Link from './Link';
import { drawFocusRing, pillTexture } from './textures';

export interface CodeBlockProps {
  code: string;
  liveLine?: string;
  width: number;
  /** Phone (F-PhoneDemo): starts collapsed, and Copy is a 44px tap target in both states. */
  phone?: boolean;
}

const FONT = 13;
const LINE = Math.round(FONT * 1.4);
const COPY_FONT = 12;
/** Side padding of the lines, and Copy's inset from the right (desktop). */
const INSET = space.md;
/** Desktop: the band above the lines that holds Copy (30 high, 8 from the top). */
const COPY_TOP = space.xs;
const COPY_BAND = 42;

/**
 * Code lines on Deep brine (`.code-shell` + `.code-block` in D1-Demo), one `Text` per line in
 * JetBrains Mono 13px, no syntax colours. The live line sits on its own Brine band with a 5px
 * Tomato bar. Copy writes the code plus the live line to the clipboard and reads "Copied" for 1.5s.
 * Collapsed (phone, F-PhoneDemo): the live line only, then "Show all N lines".
 */
export default class CodeBlock extends Container {
  /** Emitted when the block's height changes (collapse, expand, a new live line). */
  onSizeChange = new Signal<() => void>();
  readonly blockWidth: number;
  blockHeight = 0;
  readonly copyButton: Button;
  readonly showAll: Link;
  private code: string;
  private liveLine?: string;
  private collapsed = false;
  private phone: boolean;
  private body: Container;
  private copyReset?: gsap.core.Tween;
  /** Caper ring 2px outside Copy on hover and keyboard focus. */
  private copyRing: Graphics;

  constructor(props: CodeBlockProps) {
    super();
    this.code = props.code.replace(/\n+$/, '');
    this.liveLine = props.liveLine;
    this.blockWidth = props.width;
    this.phone = props.phone ?? false;
    this.collapsed = this.phone;
    this.body = this.add.container();

    this.copyButton = this.make.button({
      textures: { default: pillTexture(this, 'copy', 50, 30) },
      textLabel: { text: 'Copy', style: { fontFamily: FONT_BODY, fontSize: COPY_FONT, fill: Front.label } },
      cursor: 'pointer',
    });
    this.copyButton.accessibleTitle = 'Copy code';
    Object.assign(this.copyButton, { ownFocusRing: true });
    this.add.existing(this.copyButton);
    this.copyRing = this.copyButton.add.graphics();
    this.copyRing.visible = false;
    this.copyButton.on('pointerover', () => (this.copyRing.visible = true));
    this.copyButton.on('pointerout', () => (this.copyRing.visible = false));
    this.copyButton.onClick.connect(() => void this.copy());

    this.showAll = this.add.existing(
      new Link({ text: 'Show all lines', fontSize: 14, color: Front.sage, underline: true }),
    );
    this.showAll.onPress.connect(() => this.setCollapsed(false));
    this.render();
  }

  /** The text Copy writes: the code, then the live line. */
  get copyText() {
    return this.liveLine ? `${this.code}\n${this.liveLine}` : this.code;
  }

  setLiveLine(line: string | undefined) {
    if (line === this.liveLine) {
      return;
    }
    this.liveLine = line;
    this.render();
  }

  setCollapsed(collapsed: boolean) {
    if (collapsed === this.collapsed) {
      return;
    }
    this.collapsed = collapsed;
    this.render();
  }

  destroy(options?: DestroyOptions) {
    this.copyReset?.kill();
    super.destroy(options);
  }

  private async copy() {
    try {
      await navigator.clipboard.writeText(this.copyText);
    } catch {
      return;
    }
    this.setCopyLabel('Copied');
    this.copyReset?.kill();
    this.copyReset = gsap.delayedCall(1.5, () => this.setCopyLabel('Copy'));
  }

  private setCopyLabel(text: string) {
    if (this.destroyed || !this.copyButton.textLabel) {
      return;
    }
    this.copyButton.textLabel.text = text;
    this.placeCopyButton();
  }

  /** 30 high at top 8 / right 16; on phone it is 44 high at top 0 / right 8. */
  private placeCopyButton() {
    const label = this.copyButton.textLabel!;
    const width = Math.ceil(label.width) + 24;
    const height = this.phone ? 44 : 30;
    this.copyButton.setTexture('hover', pillTexture(this, 'copy', width, height, 'hover'));
    this.copyButton.setTexture('active', pillTexture(this, 'copy', width, height, 'hover'));
    this.copyButton.setTexture('default', pillTexture(this, 'copy', width, height));
    this.copyButton.position.set(this.blockWidth - (this.phone ? space.xs : INSET) - width, this.phone ? 0 : COPY_TOP);
    drawFocusRing(this.copyRing, { x: 0, y: 0, width, height, radius: 4 }, Front.caper);
  }

  private render() {
    this.body.removeChildren().forEach((c) => c.destroy());
    const w = this.blockWidth;
    const lines = this.code.split('\n');
    const total = lines.length + (this.liveLine ? 1 : 0);
    const bg = this.body.add.graphics();
    const style = { fontFamily: FONT_CODE, fontSize: FONT, lineHeight: LINE, fill: Front.label };
    let height: number;

    if (this.collapsed) {
      // `.code-shell` padding-top 44, then the live line block: 5px Tomato bar, 13 / 10 padding.
      const top = 44;
      const line = this.body.add.text({ text: this.liveLine ?? lines[0], style });
      line.position.set(15, top + 13);
      height = top + 13 + LINE + 13;
      bg.roundRect(0, 0, w, height, 6).fill(Front.deepBrine);
      bg.rect(0, top, 5, height - top).fill(Front.tomato);
    } else {
      // `.code-shell` band for Copy (44 on phone, under the taller Copy); lines 12 under it and 16 in;
      // `.live` 8 under the lines, padding 8; 12 under the last line.
      let y = (this.phone ? 44 : COPY_BAND) + space.sm;
      for (const text of lines) {
        this.body.add.text({ text, style, x: INSET, y });
        y += LINE;
      }
      if (this.liveLine) {
        const bandTop = y + space.xs;
        const bandHeight = space.xs + LINE + space.xs;
        bg.rect(0, bandTop, w, bandHeight).fill(Front.brine).rect(0, bandTop, 5, bandHeight).fill(Front.tomato);
        this.body.add.text({ text: this.liveLine, style, x: INSET, y: bandTop + space.xs });
        y = bandTop + bandHeight;
      }
      height = y + space.sm;
      // The shell goes under the lines and band.
      const shell = this.body.add.graphics().roundRect(0, 0, w, height, 6).fill(Front.deepBrine);
      this.body.setChildIndex(shell, 0);
    }

    this.placeCopyButton();
    this.showAll.visible = this.collapsed && total > 1;
    this.showAll.focusEnabled = this.showAll.visible;
    if (this.showAll.visible) {
      this.showAll.text = `Show all ${total} lines`;
      this.showAll.position.set(0, height);
      height += this.showAll.linkHeight;
    }
    const changed = height !== this.blockHeight;
    this.blockHeight = height;
    if (changed) {
      this.onSizeChange.emit();
    }
  }
}
