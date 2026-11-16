// TEMPORARY (T9): a gallery of the Front UI kit for design review. Deleted in T13.
import { catalog, type CatalogEntry } from '@/shell/catalog';
import { defineDemo } from '@/shell/demo';
import { Front } from '@/theme';
import Card from '@/ui/front/Card';
import { Chip, UsesChip } from '@/ui/front/Chip';
import CodeBlock from '@/ui/front/CodeBlock';
import DemoPanel from '@/ui/front/DemoPanel';
import { PillButton } from '@/ui/front/PillButton';
import Seal from '@/ui/front/Seal';
import Slider from '@/ui/front/Slider';
import Tag from '@/ui/front/Tag';
import Toggle from '@/ui/front/Toggle';
import TopBar from '@/ui/front/TopBar';
import { Container, defineScene, type IFocusable, Scene } from '@caperjs/core';

export const scene = defineScene({
  id: 'front-kit',
  active: true,
  debug: { label: 'Front kit (temporary)', group: 'Front' },
  assets: { preload: { bundles: ['thumbs'] } },
});

const entry = (id: CatalogEntry['id']) => catalog.find((e) => e.id === id) as CatalogEntry;

const CAMERA_RIG = defineDemo({
  controls: [
    {
      type: 'buttons',
      sticky: true,
      items: [
        { label: 'Follow', line: "rig.cut('follow', { blend: 1 });", onPress: () => {} },
        { label: 'Overview', line: "rig.cut('overview', { blend: 1 });", onPress: () => {} },
        { label: 'Orbit', line: "rig.cut('orbit', { blend: 1 });", onPress: () => {} },
        { label: 'Shake', line: 'rig.shake(0.4);', onPress: () => {} },
      ],
    },
    {
      type: 'slider',
      label: 'Blend',
      min: 0,
      max: 2,
      step: 0.1,
      value: 1,
      format: (v) => `${v.toFixed(1)} s`,
      onChange: () => {},
    },
    { type: 'toggle', label: 'Show path', value: true, onChange: () => {} },
  ],
  code: [
    'const rig = view.add.cameraRig({',
    '  fitAspect: 0.8,',
    '});',
    "rig.add.shot('follow', {",
    '  follow: robot,',
    '  offset: [0, 2.8, -4.8],',
    '});',
    "rig.add.shot('overview', {",
    '  position: [0, 15, 19],',
    '});',
  ].join('\n'),
  liveLine: "rig.cut('follow', { blend: 1 });",
  uses: ['@caperjs/plugin-3d', '@caperjs/plugin-klipp', 'view.add.cameraRig'],
  source: 'apps/kitchen-sink/src/scenes/display/CameraRigScene.ts',
});

/** Lays every Front kit piece out on Brine, in each state, to screenshot against the boards. */
export default class FrontKit extends Scene {
  private root: Container;
  private phone = false;

  initialize() {
    this.app.focus.addFocusLayer(this.id);
    this.build();
  }

  resize() {
    const phone = this.app.size.width < 880;
    if (this.root && phone !== this.phone) {
      this.build();
    }
    this.root?.position.set(-this.app.size.width / 2, -this.app.size.height / 2);
  }

  private build() {
    this.root?.destroy({ children: true });
    this.phone = this.app.size.width < 880;
    this.root = this.add.container();
    this.root.add.graphics().rect(0, 0, 4000, 4000).fill(Front.brine);
    const focusables: IFocusable[] = [];
    if (this.phone) {
      this.buildPhone(focusables);
    } else {
      this.buildDesktop(focusables);
    }
    this.app.focus.add(focusables, this.id);
    this.root.position.set(-this.app.size.width / 2, -this.app.size.height / 2);
  }

  private card(props: ConstructorParameters<typeof Card>[0], x: number, y: number, focusables: IFocusable[]) {
    const card = this.root.add.existing(new Card(props));
    card.position.set(x, y);
    focusables.push(card);
    return card;
  }

  private buildDesktop(focusables: IFocusable[]) {
    const r = this.root;
    const bar = r.add.existing(new TopBar({ mode: 'home', phone: false }));
    focusables.push(...bar.focusables);

    // Specials: rest and hover / focus.
    const top = 76;
    this.card({ entry: entry('view-3d'), size: 'special' }, 24, top, focusables);
    const hovered = this.card({ entry: entry('camera-rig'), size: 'special' }, 488, top, focusables);
    hovered.highlighted = true;

    // Category chips.
    const chipsY = top + hovered.cardHeight + 24;
    let x = 24;
    for (const label of ['All', '3D', 'Physics', 'Display', 'UI', 'Audio', 'Framework', 'Accessibility', 'Store']) {
      const chip = r.add.existing(new Chip({ label, active: label === 'All' }));
      chip.position.set(x, chipsY);
      chip.onPress.connect((c) => r.children.forEach((n) => n instanceof Chip && (n.active = n === c)));
      focusables.push(chip);
      x += chip.chipWidth + 10;
    }

    // Shelf and phone cards.
    const shelfY = chipsY + 36 + 24;
    const shelf = this.card({ entry: entry('endless-runner'), size: 'shelf' }, 24, shelfY, focusables);
    this.card({ entry: entry('rive'), size: 'shelf' }, 24 + 324 + 24, shelfY, focusables);
    this.card({ entry: entry('crunch-physics'), size: 'phone' }, 24 + (324 + 24) * 2, shelfY, focusables);

    // Pills on Brine, tag, seals.
    const rowY = shelfY + shelf.cardHeight + 28;
    x = 24;
    for (const [kind, label] of [
      ['primary', 'Explore demos'],
      ['outline', 'Read the docs'],
    ] as const) {
      const pill = r.add.existing(PillButton.make(r, kind, label));
      pill.position.set(x, rowY);
      focusables.push(pill);
      x += pill.view.width + 12;
    }
    const tag = r.add.existing(new Tag());
    tag.position.set(x + 8, rowY + 12);
    x += tag.tagWidth + 24;
    for (const size of [58, 46, 38]) {
      r.add.existing(new Seal({ job: 2, size })).position.set(x, rowY + 24 - size / 2);
      x += size + 12;
    }

    // Controls on a Label swatch.
    const swatch = r.add.container({ x: 24, y: rowY + 64 });
    swatch.add
      .graphics()
      .roundRect(6, 6, 920, 60, 10)
      .fill(Front.deepBrine)
      .roundRect(0, 0, 920, 60, 10)
      .fill(Front.label);
    x = 16;
    for (const [kind, label] of [
      ['controlActive', 'Follow'],
      ['control', 'Overview'],
    ] as const) {
      const pill = swatch.add.existing(PillButton.make(swatch, kind, label, 94));
      pill.position.set(x, 8);
      focusables.push(pill);
      x += pill.view.width + 6;
    }
    const slider = swatch.add.existing(
      new Slider({
        label: 'Blend',
        min: 0,
        max: 2,
        step: 0.1,
        value: 1,
        format: (v) => `${v.toFixed(1)} s`,
        width: 240,
      }),
    );
    slider.position.set(x + 14, 8);
    const toggleOn = swatch.add.existing(new Toggle({ label: 'Show path', value: true, width: 140 }));
    toggleOn.position.set(x + 274, 8);
    const toggleOff = swatch.add.existing(new Toggle({ label: 'Sound', value: false, width: 100 }));
    toggleOff.position.set(x + 434, 8);
    swatch.add.existing(new UsesChip('view.add.cameraRig')).position.set(x + 550, 19);
    focusables.push(slider, toggleOn, toggleOff);

    // The demo panel, as in D1-Demo.
    const panel = r.add.existing(
      new DemoPanel({ entry: entry('camera-rig'), spec: CAMERA_RIG, width: 440, height: 788 }),
    );
    panel.position.set(this.app.size.width - 440 - 20, 68);
    focusables.push(...panel.focusables);
  }

  private buildPhone(focusables: IFocusable[]) {
    const r = this.root;
    const w = this.app.size.width;
    const bar = r.add.existing(new TopBar({ mode: 'home', phone: true }));
    focusables.push(...bar.focusables);
    const special = this.card({ entry: entry('view-3d'), size: 'special', width: w - 32 }, 16, 76, focusables);
    const y = 76 + special.cardHeight + 20;
    const half = (w - 32 - 14) / 2;
    const a = this.card({ entry: entry('camera-rig'), size: 'phone', width: half }, 16, y, focusables);
    this.card({ entry: entry('crunch-physics'), size: 'phone', width: half }, 16 + half + 14, y, focusables);
    const code = r.add.existing(new CodeBlock({ code: CAMERA_RIG.code, liveLine: CAMERA_RIG.liveLine, width: w - 32 }));
    code.setCollapsed(true);
    code.position.set(16, y + a.cardHeight + 24);
    focusables.push(code.copyButton, code.showAll);
    const demoBar = r.add.existing(new TopBar({ mode: 'demo', phone: true }));
    demoBar.y = code.y + 140;
    focusables.push(...demoBar.focusables);
  }
}
