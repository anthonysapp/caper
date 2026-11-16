import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import { PillButton } from '@/ui/front/PillButton';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { type Button, type Container, defineScene, type Size } from '@caperjs/core';
import type { Graphics, Text } from 'pixi.js';

export const scene = defineScene({
  id: 'ui-popup',
  debug: {
    group: 'UI',
    label: 'Popups',
    order: 2,
  },
});

const MARGIN = 48;
/** `.stage-label`: 16px in from the stage corner, 9 / 12 padding, radius 4, JetBrains Mono 12. */
const LABEL_INSET = 16;
/** Below this stage width (phone) the type steps down and the block sits under the status label. */
const NARROW = 600;
/** Narrow: the block's top, clear of the status label. */
const NARROW_TOP = 60;

export default class PopupScene extends DemoScene {
  private block: Container;
  private headline: Text;
  private sub: Text;
  private open: Button;
  private status: Container;
  private statusBg: Graphics;
  private statusText: Text;
  /** The action context before this scene set `game`, put back on the way out. */
  private entryContext: typeof this.app.actionContext;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [
            {
              label: 'Example',
              line: "this.app.action('show_popup', { id: 'example' });",
              onPress: () => this.showExample(),
            },
            {
              label: 'No Escape',
              line: 'closeOnEscape: false,',
              onPress: () =>
                this.app.action('show_popup', {
                  id: 'example',
                  data: { title: "Escape won't close this one." },
                  closeOnEscape: false,
                }),
            },
            {
              label: 'No outside',
              line: 'closeOnPointerDownOutside: false,',
              onPress: () =>
                this.app.action('show_popup', {
                  id: 'example',
                  data: { title: "A click outside won't close this one." },
                  closeOnPointerDownOutside: false,
                }),
            },
            {
              label: 'Confirm',
              line: "this.app.action('show_popup', { id: 'confirm' });",
              onPress: () =>
                this.app.action('show_popup', {
                  id: 'confirm',
                  data: { title: 'Close the shop for the night?' },
                }),
            },
          ],
        },
      ],
      code: [
        "this.app.action('show_popup', {",
        "  id: 'example',",
        "  data: { title: 'Example Popup' },",
        '  closeOnEscape: false,',
        '});',
        'this.app.popups.onHidePopup.connect(',
        '  ({ id, data }) => this.closed(id, data),',
        ');',
      ].join('\n'),
      liveLine: "this.app.action('show_popup', { id: 'example' });",
      uses: ['app.popups', "app.action('show_popup')", 'definePopup'],
      source: 'apps/kitchen-sink/src/scenes/ui/PopupScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();
    this.entryContext = this.app.actionContext;
    this.app.func.setActionContext('game');

    // Popups are auto-registered from discovery (src/popups/); just reference their ids.
    this.addSignalConnection(
      this.app.popups.onShowPopup.connect(({ id }) => this.setStatus(`OPEN: ${String(id).toUpperCase()}`)),
      this.app.popups.onHidePopup.connect(({ id, data }) => this.closed(id, data)),
    );

    this.block = this.stage.add.container();
    this.headline = this.block.add.text({
      text: 'Popups sit\nover everything.',
      style: { fontFamily: FONT_DISPLAY, fontSize: 64, lineHeight: 66, fill: Front.label },
    });
    this.sub = this.block.add.text({
      text: 'Open one here or from the panel. Escape or a click outside closes it.',
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage, wordWrap: true },
    });
    this.open = this.block.add.existing(PillButton.make(this.block, 'primary', 'Show a popup'));
    this.open.onClick.connect(() => this.showExample());
    this.app.focus.add(this.open, this.id);

    this.status = this.stage.add.container();
    this.statusBg = this.status.add.graphics();
    this.statusText = this.status.add.text({
      text: '',
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });
    this.setStatus('NO POPUP OPEN');

    this.resizeStage(this.stageSize);
  }

  private showExample() {
    this.app.action('show_popup', { id: 'example', data: { title: 'Example Popup' } });
  }

  private closed(id: string | number, data?: { choice?: string }) {
    const choice = data?.choice ? `, ${data.choice.toUpperCase()}` : '';
    this.setStatus(`CLOSED: ${String(id).toUpperCase()}${choice}`);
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
    if (!this.block) return;
    const narrow = width < NARROW;
    const margin = narrow ? 16 : Math.min(MARGIN, width * 0.06);
    const inner = width - margin * 2;
    Object.assign(this.headline.style, narrow ? { fontSize: 36, lineHeight: 38 } : { fontSize: 64, lineHeight: 66 });
    Object.assign(this.sub.style, narrow ? { fontSize: 16, lineHeight: 22 } : { fontSize: 20, lineHeight: 28 });
    this.headline.scale.set(1);
    this.headline.scale.set(Math.min(1, inner / this.headline.width));
    this.sub.style.wordWrapWidth = Math.min(520, inner);
    this.sub.position.set(2, this.headline.height + (narrow ? 12 : 24));
    this.open.position.set(0, this.sub.y + this.sub.height + (narrow ? 20 : 32));
    const y = -this.block.height / 2;
    this.block.position.set(-width / 2 + margin, narrow ? Math.max(-height / 2 + NARROW_TOP, y) : y);
    this.status.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
  }

  public destroy() {
    // A scene change drops open popups without handing back the action context (KNOWN_BUGS: popups on
    // scene change), so close them here and put the context back ourselves.
    this.app.popups.removeAllPopups();
    this.app.actionContext = this.entryContext;
    super.destroy();
  }
}
