import { Front } from '@/theme';
import { FONT_BODY } from '@/utils/Constants';
import type { Button, Container } from '@caperjs/core';
import { CanvasTextMetrics, Rectangle, TextStyle } from 'pixi.js';
import { drawFocusRing, pillTexture } from './textures';

export type PillButtonKind = 'primary' | 'outline' | 'outlineActive' | 'control' | 'controlActive';

/** `.button` (48 high, 22px sides) and `.button.control` (44 high, 12px sides) in the boards. */
const SPEC: Record<PillButtonKind, { height: number; pad: number; color: number }> = {
  primary: { height: 48, pad: 22, color: Front.label },
  outline: { height: 48, pad: 22, color: Front.label },
  /** The pressed sticky control on Brine (F-PhoneDemo `.controls .active`). */
  outlineActive: { height: 48, pad: 22, color: Front.ink },
  control: { height: 44, pad: 12, color: Front.ink },
  controlActive: { height: 44, pad: 12, color: Front.ink },
};

/**
 * Thin helper over `this.make.button`: a pill with a text label, textures from `textures.ts`.
 * `primary` is the only Tomato piece; `outline` sits on Brine, `control` / `controlActive` on Label.
 * Hover and keyboard focus share the `hover` texture (a 3px edge ring) on Brine; on Label (`control`,
 * `controlActive`) they show an Ink ring 2px outside the pill instead.
 */
const labelStyle = (kind: PillButtonKind) =>
  ({ fontFamily: FONT_BODY, fontWeight: '700', fontSize: 16, fill: SPEC[kind].color }) as const;

export const PillButton = {
  /**
   * The width a pill of `kind` needs for `label` (no `minWidth`), measured without building it. `pad` (the
   * side padding) defaults to the kind's.
   */
  measure(kind: PillButtonKind, label: string, pad: number = SPEC[kind].pad): number {
    return Math.ceil(CanvasTextMetrics.measureText(label, new TextStyle(labelStyle(kind))).width) + pad * 2;
  },

  /** `pad` overrides the kind's side padding (a tight row of three on phone). */
  make(owner: Container, kind: PillButtonKind, label: string, minWidth = 0, pad?: number): Button {
    const { height } = SPEC[kind];
    const text = owner.make.text({ text: label, style: labelStyle(kind) });
    const width = Math.max(minWidth, PillButton.measure(kind, label, pad));
    const button = owner.make.button({
      textures: {
        default: pillTexture(owner, kind, width, height),
        hover: pillTexture(owner, kind, width, height, 'hover'),
        active: pillTexture(owner, kind, width, height, 'hover'),
      },
      cursor: 'pointer',
    });
    button.addLabel(text);
    button.accessibleTitle = label;
    // The hover texture is the focus ring; the app outliner skips it (src/ui/ExampleOutliner.ts).
    Object.assign(button, { ownFocusRing: true });
    // Pill textures are never under 44px high, so the sprite bounds are the tap target.
    button.hitArea = new Rectangle(0, 0, width, height);
    if (kind === 'control' || kind === 'controlActive') {
      const ring = drawFocusRing(button.add.graphics(), { x: 0, y: 0, width, height, radius: height / 2 });
      ring.visible = false;
      button.on('pointerover', () => (ring.visible = true));
      button.on('pointerout', () => (ring.visible = false));
    }
    return button;
  },

  /** Swap a pill between kinds in place (a sticky control becoming the active one), keeping its size. */
  setKind(button: Button, kind: PillButtonKind) {
    const width = button.view.width;
    const height = button.view.height;
    button.setTexture('hover', pillTexture(button, kind, width, height, 'hover'));
    button.setTexture('active', pillTexture(button, kind, width, height, 'hover'));
    button.setTexture('default', pillTexture(button, kind, width, height));
    if (button.textLabel) {
      button.textLabel.style.fill = SPEC[kind].color;
    }
  },
};
