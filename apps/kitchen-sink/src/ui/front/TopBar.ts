import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_TITLE } from '@/utils/Constants';
import { Container, Focusable, type IFocusable, Input, Interactive, Signal, type Size } from '@caperjs/core';
import { type Graphics, Rectangle } from 'pixi.js';
import { space } from '@/shell/layout';
import Link from './Link';

export interface TopBarProps {
  mode: 'home' | 'demo';
  phone: boolean;
}

const DOCS_URL = 'https://github.com/anthonysapp/caper#readme';
const GITHUB_URL = 'https://github.com/anthonysapp/caper';
/** `.bar` heights: 56 desktop, 60 phone. */
const DESKTOP_HEIGHT = 56;
const PHONE_HEIGHT = 60;
/** `.search`: 284 x 42 pill, 1px Sage, 16px sides, 20px icon, 12px gap. */
const SEARCH_W = 284;
const SEARCH_H = 42;
/** Phone: the field's row is a 44px tap target (pill and `Input` both). */
const PHONE_SEARCH_H = 44;
/** Side padding, matching the home's page margins. */
const padXFor = (phone: boolean) => (phone ? space.lg : space.page);

const _Hit = Focusable(Interactive(Container));

/** A focusable region (the wordmark, the phone search icon) with a 44px-high hit area. */
class HitRegion extends _Hit {
  /** Draws its own focus ring; the app outliner skips it (src/ui/ExampleOutliner.ts). */
  readonly ownFocusRing = true;
  onPress = new Signal<() => void>();
  private ring: Graphics;

  constructor(width: number, height: number, ringRadius: number, title: string) {
    super();
    this.cursor = 'pointer';
    this.accessibleTitle = title;
    this.hitArea = new Rectangle(0, 0, width, height);
    this.ring = this.add
      .graphics()
      .roundRect(-4, -4, width + 8, height + 8, ringRadius)
      .stroke({
        width: 3,
        color: Front.caper,
      });
    this.ring.visible = false;
    this.on('pointerover', () => (this.ring.visible = this.app.focus.active));
    this.on('pointerout', () => (this.ring.visible = false));
  }

  click() {
    this.onPress.emit();
  }
}

/**
 * The opaque Deep brine bar: brand tile + "Caper" (goes home), then kitchen-sink and the version,
 * search (home mode) and Docs / GitHub links on the right. Phone: wordmark only, a 44px search
 * icon on home (opens the field as a row under the bar), "Shelf" back link on demos.
 * Spans the app width; origin is its top-left.
 */
export default class TopBar extends Container {
  onHome = new Signal<() => void>();
  onSearch = new Signal<(query: string) => void>();
  readonly mode: 'home' | 'demo';
  readonly phone: boolean;
  readonly barHeight: number;
  /** The search field, home mode only. */
  readonly search?: Input;
  private bg: Graphics;
  private right: Container;
  private searchRow?: Container;
  private searchBox?: Container;
  private searchOpen = false;
  private _focusables: IFocusable[] = [];

  constructor(props: TopBarProps) {
    super();
    this.mode = props.mode;
    this.phone = props.phone;
    this.barHeight = props.phone ? PHONE_HEIGHT : DESKTOP_HEIGHT;
    const h = this.barHeight;
    const padX = padXFor(props.phone);
    this.bg = this.add.graphics();

    // Left: (phone demo) back link, then the brand tile + wordmark, which goes home.
    let x = padX;
    if (props.phone && props.mode === 'demo') {
      const back = this.add.existing(new Link({ text: 'Shelf', arrow: 'left' }));
      back.position.set(x, (h - back.linkHeight) / 2);
      back.onPress.connect(() => this.onHome.emit());
      this._focusables.push(back);
      x += back.linkWidth + space.xl;
    }
    const brand = this.add.container({ x, y: 0 });
    brand.add.ui('label', { size: 'tile', width: 40 }).position.set(0, (h - 40) / 2);
    const word = brand.add.text({
      text: 'Caper',
      style: { fontFamily: FONT_TITLE, fontSize: props.phone ? 30 : 32, fill: Front.label },
    });
    word.position.set(49, (h - word.height) / 2);
    const brandWidth = 49 + Math.ceil(word.width);
    const home = brand.add.existing(new HitRegion(brandWidth, 44, 6, 'Caper, back to the shelf'));
    home.y = (h - 44) / 2;
    home.onPress.connect(() => this.onHome.emit());
    this._focusables.push(home);
    x += brandWidth;

    if (!props.phone) {
      x += 24;
      this.add
        .graphics()
        .rect(x, (h - 24) / 2, 1, 24)
        .fill(Front.sage);
      x += 25;
      const ks = this.add.text({
        text: 'kitchen-sink',
        style: { fontFamily: FONT_BODY, fontSize: 16, fill: Front.label },
      });
      ks.position.set(x, (h - ks.height) / 2);
      x += ks.width + 24;
      const version = this.add.text({
        text: __CAPER_APP_VERSION,
        style: { fontFamily: FONT_BODY, fontSize: 13, fill: Front.sage },
      });
      version.position.set(x, (h - version.height) / 2);
    }

    // Right: search, Docs, GitHub (desktop); search icon (phone home).
    this.right = this.add.container();
    if (props.mode === 'home') {
      this.search = new Input({
        value: '',
        minWidth: props.phone ? this.app.size.width - padX * 2 - 16 - 20 - 12 - 16 : SEARCH_W - 16 - 20 - 12 - 12 - 24,
        fixed: true,
        padding: [props.phone ? 14 : 11, 0],
        style: { fontFamily: FONT_BODY, fontSize: 16, fontWeight: '400', fill: Front.label, align: 'left' },
        placeholder: { text: 'Find a scene', color: Front.sage },
        bg: { radius: 0, fill: { color: Front.deepBrine, alpha: 0 }, stroke: { width: 0 } },
        caret: { color: Front.label, alpha: 1 },
        selection: { color: Front.brine },
      });
      this.search.onChange.connect(({ value }) => this.onSearch.emit(value));
      this.searchBox = this.buildSearchBox(props.phone ? 0 : SEARCH_W);
    }
    if (props.phone) {
      if (props.mode === 'home') {
        const icon = this.right.add.existing(new HitRegion(44, 44, 26, 'Find a scene'));
        icon.add.graphics().circle(22, 22, 21.5).stroke({ width: 1, color: Front.sage });
        this.drawSearchIcon(icon.add.graphics(), 12, 12, Front.label);
        icon.y = (h - 44) / 2;
        icon.onPress.connect(() => this.toggleSearchRow());
        this._focusables.push(icon);
        this.searchRow = this.add.container({ visible: false, y: h });
        this.searchRow.add.graphics().rect(0, 0, 1, 60).fill(Front.deepBrine);
        this.searchRow.add.existing(this.searchBox!).position.set(padX, (60 - PHONE_SEARCH_H) / 2);
      }
    } else {
      let rx = 0;
      if (this.searchBox) {
        this.right.add.existing(this.searchBox).position.set(rx, (h - SEARCH_H) / 2);
        rx += SEARCH_W + 28;
      }
      const docs = this.right.add.existing(new Link({ text: 'Docs' }));
      docs.position.set(rx, (h - docs.linkHeight) / 2);
      docs.onPress.connect(() => window.open(DOCS_URL, '_blank', 'noopener'));
      rx += docs.linkWidth + 28;
      const gh = this.right.add.existing(new Link({ text: 'GitHub', arrow: 'ne' }));
      gh.position.set(rx, (h - gh.linkHeight) / 2);
      gh.onPress.connect(() => window.open(GITHUB_URL, '_blank', 'noopener'));
      this._focusables.push(docs, gh);
    }
    if (this.search) {
      this._focusables.splice(1, 0, this.search);
    }
    this.resize();
  }

  /** Bar, then search, Docs, GitHub, in reading order, for the scene's focus layer. */
  get focusables(): IFocusable[] {
    return this._focusables;
  }

  /** Focus the search field (the home binds `/` to this). On phone it opens the search row first. */
  focusSearch() {
    if (this.searchRow && !this.searchOpen) {
      this.toggleSearchRow();
    }
    this.search?.focusIn();
  }

  resize(_size?: Size) {
    const width = this.app.size.width;
    const padX = padXFor(this.phone);
    this.bg.clear().rect(0, 0, width, this.barHeight).fill(Front.deepBrine);
    this.right.x = width - padX - this.right.width;
    if (this.searchRow) {
      const row = this.searchRow.children[0] as Graphics;
      row.width = width;
    }
  }

  private toggleSearchRow() {
    if (!this.searchRow) {
      return;
    }
    this.searchOpen = !this.searchOpen;
    this.searchRow.visible = this.searchOpen;
    if (this.searchOpen) {
      this.search?.focusIn();
    } else {
      this.search?.focusOut();
    }
  }

  /** Sage pill outline, magnifier, the `Input`, and the "/" key hint (desktop). */
  private buildSearchBox(width: number): Container {
    const w = width || this.app.size.width - padXFor(this.phone) * 2;
    const h = this.phone ? PHONE_SEARCH_H : SEARCH_H;
    const box = this.make.container();
    box.add
      .graphics()
      .roundRect(0.5, 0.5, w - 1, h - 1, h / 2)
      .stroke({ width: 1, color: Front.sage });
    this.drawSearchIcon(box.add.graphics(), 16, (h - 20) / 2, Front.label);
    const input = box.add.existing(this.search!);
    // Input's box is fontSize + vertical padding high (Input.update); centre that, not its bounds.
    input.position.set(16 + 20 + 12, (h - (16 + (this.phone ? 28 : 22))) / 2);
    if (!this.phone) {
      const kbd = box.add.text({ text: '/', style: { fontFamily: FONT_CODE, fontSize: 13, fill: Front.sage } });
      kbd.position.set(w - 16 - kbd.width, (h - kbd.height) / 2);
    }
    return box;
  }

  /** 20px magnifier as strokes (`.icon`). */
  private drawSearchIcon(g: Graphics, x: number, y: number, color: number) {
    g.circle(x + 8.5, y + 8.5, 6)
      .moveTo(x + 13, y + 13)
      .lineTo(x + 18, y + 18)
      .stroke({ width: 2, color, cap: 'round' });
  }
}
