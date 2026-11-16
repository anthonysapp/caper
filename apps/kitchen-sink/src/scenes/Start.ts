import { catalog, type CatalogEntry, type DemoGroup, groups } from '@/shell/catalog';
import { type CardRow, type HomeLayout, layoutHome, space, wrapCards } from '@/shell/layout';
import { go } from '@/shell/nav';
import { Front } from '@/theme';
import Card from '@/ui/front/Card';
import { Chip } from '@/ui/front/Chip';
import { PillButton } from '@/ui/front/PillButton';
import TopBar from '@/ui/front/TopBar';
import { FONT_BODY, FONT_TITLE } from '@/utils/Constants';
import { type Button, Container, defineScene, type IFocusable, Scene, type ScrollBox, type Size } from '@caperjs/core';
import { EventsTicker, type Graphics, type Text } from 'pixi.js';

export const scene = defineScene({
  id: 'start',
  debug: {
    label: 'Start',
    group: 'Start',
  },
  assets: { preload: { bundles: ['thumbs'] } },
});

type Filter = DemoGroup | 'All';

const EMPTY = 'Nothing on the shelf by that name.';
/** D1-Home `.home-hero`: label and copy 40 apart, centred on each other; 12 between the copy's lines. */
const HERO_GAP = space.xxxl;
const HERO_LINE_GAP = space.sm;
/** Between the page's sections (hero, specials, shelf): 40 desktop, 28 phone. */
const SECTION_GAP = space.xxxl;
const PHONE_SECTION_GAP = space.xxl;
/** `.categories`: chips start 28px past "The shelf", 12 apart, 20 under. */
const CHIP_GAP = space.sm;
/** D1-Phone `.special-title` (24px title, 16 under) and `.shelf-head` (3px Caper rule, 12 above it, 16 under). */
const PHONE_SPECIALS_HEAD = 25;
const PHONE_RULE = 3;

/**
 * The home: hero, "Today's specials" (the first row of cards: jobs 01 to 03, or 01 and 02 when
 * the grid is two across) and the shelf grid with category chips, in one `ScrollBox` under the
 * opaque `TopBar`. Every card is the same size. A chip or a search query hides the specials row
 * and filters the whole catalog into the grid. Cards open their demo through `nav.go`.
 * Phone (D1-Phone): compact label, two specials, then "More to try" two across, no chips
 * (the bar's search icon filters).
 */
export default class Start extends Scene {
  private root: Container;
  private bg: Graphics;
  private box: ScrollBox;
  private bar: TopBar;
  private page: Container;
  private layoutInfo: HomeLayout;

  // Page sections, rebuilt when the width changes.
  private hero: Container;
  private heroHeight = 0;
  private specialsHeight = 0;
  private specialsHead: Container;
  private specials: Container;
  private shelfHead: Text;
  /** Phone only: the 3px Caper rule under "More to try". */
  private shelfRule: Graphics;
  private chipRow: Container;
  private grid: Container;
  /** The empty state: one line and a "Clear search" pill. */
  private empty: Container;
  private clearButton: Button;
  private chips: Chip[] = [];
  private specialCards: Card[] = [];
  private gridCards: Card[] = [];
  private headFocus: IFocusable[] = [];
  private cardFocus: IFocusable[] = [];
  private bottom?: Graphics;
  /** The copy block height every card shares at the current width. */
  private copyHeight = 0;

  private filter: Filter = 'All';
  private query = '';

  initialize() {
    this.app.focus.addFocusLayer(this.id);
    this.layoutInfo = layoutHome(this.app.size);
    this.root = this.add.container();
    this.bg = this.root.add.graphics();
    this.box = this.root.add.scrollBox({
      width: this.layoutInfo.width,
      height: this.layoutInfo.height - this.layoutInfo.barHeight,
      clip: false,
    });
    this.page = this.box.content.add.container();
    // Pixi re-tests hover only when the pointer moves; after a wheel or drag scroll, ask for one
    // re-test so a card that slid away from under the pointer drops its ring.
    this.addSignalConnection(this.box.onScroll.connect(() => (EventsTicker.pauseUpdate = false)));
    this.buildBar();
    this.buildPage();
    this.place();

    // `/` jumps to search, unless a text field already has the keys.
    this.addSignalConnection(
      // KeyboardKey has no '/' (only the unused code name 'Slash'), so listen to every key.
      this.app.keyboard.onKeyDown().connect(({ event, key }) => {
        if (key !== '/' || document.activeElement instanceof HTMLInputElement) {
          return;
        }
        event.preventDefault();
        this.bar.focusSearch();
      }),
    );
  }

  resize(size?: Size) {
    if (!this.root) {
      return;
    }
    const next = layoutHome(size ?? this.app.size);
    const modeChanged = next.mode !== this.layoutInfo.mode;
    const widthChanged = next.width !== this.layoutInfo.width;
    this.layoutInfo = next;
    if (modeChanged) {
      this.buildBar();
    }
    if (widthChanged) {
      this.buildPage();
    }
    this.place();
  }

  /** Position the root, background and viewport for the current size. */
  private place() {
    const { width, height, barHeight } = this.layoutInfo;
    this.root.position.set(-width / 2, -height / 2);
    this.bg.clear().rect(0, 0, width, height).fill(Front.brine);
    this.box.y = barHeight;
    this.box.setSize(width, height - barHeight);
    this.box.refresh();
  }

  private buildBar() {
    if (this.bar) {
      this.clearFocus();
      this.bar.destroy({ children: true });
    }
    this.bar = this.root.add.existing(new TopBar({ mode: 'home', phone: this.layoutInfo.mode === 'phone' }));
    if (this.bar.search && this.query) {
      this.bar.search.value = this.query;
    }
    this.bar.onHome.connect(() => this.box.scrollTo(0, true));
    this.bar.onSearch.connect((value) => {
      this.query = value.trim();
      this.applyFilter();
    });
    this.registerFocus(true);
  }

  /** Builds every section for the current width, then lays them out for the current filter. */
  private buildPage() {
    const L = this.layoutInfo;
    this.clearFocus();
    this.page.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.gridCards = [];
    this.page.x = L.padX;
    const phone = L.mode === 'phone';
    if (phone) {
      // No chips on phone; a filter picked on desktop does not carry over.
      this.filter = 'All';
    }

    this.hero = this.buildHero();
    this.specialsHead = this.buildSpecialsHead();
    this.specials = this.page.add.container();
    this.copyHeight = Card.copyHeight(phone ? 'phone' : 'shelf', L.cards.cardWidth);
    this.specialCards = catalog.slice(0, L.cards.columns).map((entry) => this.makeCard(this.specials, entry));
    this.specialsHeight = this.wrap(this.specialCards, L.cards);

    this.shelfHead = this.page.add.text({
      text: phone ? 'More to try' : 'The shelf',
      style: { fontFamily: FONT_TITLE, fontSize: 26, lineHeight: 27, fill: Front.label },
    });
    this.shelfRule = this.page.add.graphics();
    if (phone) {
      this.shelfRule.rect(0, 0, L.contentWidth, PHONE_RULE).fill(Front.caper);
    }
    this.chipRow = this.page.add.container({ visible: !phone });
    this.chips = ['All', ...groups].map((label) => {
      const chip = this.chipRow.add.existing(new Chip({ label, active: label === this.filter }));
      chip.onPress.connect(() => this.setFilter(label as Filter));
      return chip;
    });
    this.grid = this.page.add.container();
    this.empty = this.page.add.container();
    const emptyText = this.empty.add.text({
      text: EMPTY,
      style: {
        fontFamily: FONT_BODY,
        fontSize: 20,
        lineHeight: 24,
        fill: Front.label,
        wordWrap: true,
        wordWrapWidth: L.contentWidth,
      },
    });
    this.clearButton = this.empty.add.existing(PillButton.make(this.empty, 'outline', 'Clear search'));
    this.clearButton.y = Math.ceil(emptyText.height) + space.md;
    this.clearButton.onClick.connect(() => this.clearSearch());
    this.applyFilter();
    this.registerFocus(true);
  }

  private buildHero(): Container {
    const L = this.layoutInfo;
    const phone = L.mode === 'phone';
    const hero = this.page.add.container();
    // The board draws a 360px full lockup; Label's full size starts at 420.
    const label = hero.add.ui(
      'label',
      phone ? { size: 'compact', width: Math.min(L.contentWidth, 360) } : { size: 'full', width: 420 },
    );
    const copyX = phone ? 0 : label.labelWidth + HERO_GAP;
    const copyWidth = L.contentWidth - copyX;
    const copy = hero.add.container({ x: copyX });
    const title = copy.add.text({
      text: 'Small. Sharp.\nGets away with it.',
      style: {
        fontFamily: FONT_TITLE,
        fontSize: phone ? 32 : 46,
        lineHeight: phone ? 33 : Math.round(46 * 1.02),
        letterSpacing: -0.7,
        fill: Front.label,
        wordWrap: true,
        wordWrapWidth: copyWidth,
      },
    });
    const description = copy.add.text({
      text: phone
        ? 'An HTML game framework for PixiJS v8.'
        : 'An opinionated HTML game framework for PixiJS v8:\nscenes, plugins, assets and UI.',
      style: {
        fontFamily: FONT_BODY,
        fontSize: phone ? 16 : 20,
        lineHeight: phone ? 20 : 24,
        fill: Front.label,
        wordWrap: true,
        wordWrapWidth: copyWidth,
      },
    });
    description.y = title.height + (phone ? space.xs : HERO_LINE_GAP);
    if (phone) {
      // D1-Phone `.compact-label`: 16 under the label; the demo count moves to the specials head.
      copy.y = label.labelHeight + space.md;
      return hero;
    }
    const meta = copy.add.text({
      text: `${catalog.length} demos on the shelf`,
      style: { fontFamily: FONT_BODY, fontSize: 16, lineHeight: 20, fill: Front.label },
    });
    meta.y = description.y + description.height + HERO_LINE_GAP;

    // The label and the copy centred on each other; the band is as tall as the taller one.
    const copyHeight = Math.ceil(meta.y + meta.height);
    this.heroHeight = Math.max(label.labelHeight, copyHeight);
    label.y = Math.round((this.heroHeight - label.labelHeight) / 2);
    copy.y = Math.round((this.heroHeight - copyHeight) / 2);
    return hero;
  }

  private buildSpecialsHead(): Container {
    const head = this.page.add.container();
    if (this.layoutInfo.mode === 'phone') {
      // D1-Phone `.special-title`: "Today's specials" left, "25 DEMOS" caps right.
      const title = head.add.text({
        text: "Today's specials",
        style: { fontFamily: FONT_TITLE, fontSize: 24, lineHeight: PHONE_SPECIALS_HEAD, fill: Front.label },
      });
      const count = head.add.text({
        text: `${catalog.length} demos`.toUpperCase(),
        style: { fontFamily: FONT_BODY, fontSize: 12, fontWeight: '600', letterSpacing: 0.96, fill: Front.sage },
      });
      count.position.set(this.layoutInfo.contentWidth - count.width, (title.height - count.height) / 2);
      return head;
    }
    const title = head.add.text({
      text: "Today's specials",
      style: { fontFamily: FONT_TITLE, fontSize: 27, lineHeight: 28, fill: Front.label },
    });
    // The note sits on its own line under the heading.
    const note = head.add.text({
      text: 'Fresh batch. Experimental in 0.8.',
      style: { fontFamily: FONT_BODY, fontSize: 16, lineHeight: 20, fill: Front.sage },
    });
    note.y = Math.ceil(title.height) + space.xxs;
    return head;
  }

  private makeCard(parent: Container, entry: CatalogEntry): Card {
    const L = this.layoutInfo;
    const size = L.mode === 'phone' ? 'phone' : 'shelf';
    const card = parent.add.existing(new Card({ entry, size, width: L.cards.cardWidth, copyHeight: this.copyHeight }));
    card.onSelect.connect(() => go(entry.id));
    return card;
  }

  /** Places `cards` in wrapped lines (positions only); returns the block's height. */
  private wrap(cards: Card[], row: CardRow): number {
    const { positions, height } = wrapCards(
      row,
      cards.map((c) => c.cardHeight),
    );
    cards.forEach((card, i) => card.position.set(positions[i].x, positions[i].y));
    return height;
  }

  /** Empties the search field, shows the shelf again and puts focus on its first card. */
  private clearSearch() {
    this.bar.search?.focusOut();
    if (this.bar.search) {
      this.bar.search.value = '';
    }
    this.query = '';
    this.applyFilter();
    const first = this.gridCards[0];
    if (first) {
      this.app.focus.focus(first);
    }
  }

  private setFilter(filter: Filter) {
    this.filter = filter;
    this.chips.forEach((chip) => (chip.active = chip.label === filter));
    this.applyFilter();
  }

  /** "All" and no query: as drawn. Otherwise the specials row hides and the grid holds every match. */
  private applyFilter() {
    const L = this.layoutInfo;
    const phone = L.mode === 'phone';
    const filtering = this.filter !== 'All' || this.query !== '';
    const q = this.query.toLowerCase();
    const matches = catalog.filter(
      (entry, i) =>
        (filtering || i >= L.cards.columns) &&
        (this.filter === 'All' || entry.group === this.filter) &&
        (q === '' || entry.name.toLowerCase().includes(q) || entry.group.toLowerCase().includes(q)),
    );

    this.clearCardFocus();
    this.grid.removeChildren().forEach((child) => child.destroy({ children: true }));
    this.gridCards = matches.map((entry) => this.makeCard(this.grid, entry));
    const gridHeight = this.wrap(this.gridCards, L.cards);

    // Vertical flow.
    let y = L.padTop;
    this.hero.y = y;
    const section = phone ? PHONE_SECTION_GAP : SECTION_GAP;
    y += (phone ? this.hero.height : this.heroHeight) + section;
    this.specialsHead.visible = this.specials.visible = !filtering;
    if (!filtering) {
      this.specialsHead.y = y;
      y += (phone ? PHONE_SPECIALS_HEAD : Math.ceil(this.specialsHead.height)) + space.md;
      this.specials.y = y;
      y += this.specialsHeight + section;
    }
    if (phone) {
      this.shelfHead.text = filtering ? 'The shelf' : 'More to try';
    }
    y = this.layoutChips(y);
    this.grid.y = y;
    this.empty.visible = matches.length === 0;
    this.empty.y = y + space.xs;
    y += matches.length ? gridHeight : this.empty.height + space.xs;
    this.setBottom(y + L.padBottom);

    this.registerFocus(false);
    this.box.refresh();
  }

  /** "The shelf" beside the chips; chips wrap onto more lines when the row is too narrow. Phone: the head and its rule. */
  private layoutChips(top: number): number {
    const L = this.layoutInfo;
    if (L.mode === 'phone') {
      this.shelfHead.position.set(0, top);
      this.shelfRule.y = top + this.shelfHead.height + space.sm;
      return this.shelfRule.y + PHONE_RULE + space.md;
    }
    const indent = Math.ceil(this.shelfHead.width) + space.xxl;
    const chipTop = top;
    let x = 0;
    let line = 0;
    for (const chip of this.chips) {
      if (x > 0 && indent + x + chip.chipWidth > L.contentWidth) {
        x = 0;
        line++;
      }
      chip.position.set(x, line * (chip.chipHeight + CHIP_GAP));
      x += chip.chipWidth + CHIP_GAP;
    }
    this.chipRow.position.set(indent, chipTop);
    this.shelfHead.position.set(0, top + (36 - this.shelfHead.height) / 2);
    return chipTop + (line + 1) * 36 + line * CHIP_GAP + space.lg;
  }

  /** A transparent 1px mark keeps the bottom gutter inside the scroll range. */
  private setBottom(y: number) {
    this.bottom ??= this.box.content.add.graphics();
    this.bottom
      .clear()
      .rect(0, y - 1, 1, 1)
      .fill({ color: 0, alpha: 0 });
  }

  /**
   * Reading order: bar (wordmark, search, Docs, GitHub), chips, specials, grid. With `all` false
   * only the cards are re-registered, so a chip that was just pressed keeps its focus.
   */
  private registerFocus(all: boolean) {
    if (all) {
      this.clearFocus();
      this.headFocus = [...(this.bar?.focusables ?? []), ...(this.chipRow?.visible === false ? [] : this.chips)];
      this.app.focus.add(this.headFocus, this.id);
    }
    this.clearCardFocus();
    this.cardFocus = [
      ...(this.specials?.visible ? this.specialCards : []),
      ...this.gridCards,
      ...(this.empty?.visible ? [this.clearButton] : []),
    ];
    this.app.focus.add(this.cardFocus, this.id);
  }

  private clearCardFocus() {
    if (this.cardFocus.length) {
      this.app.focus.remove(this.cardFocus);
      this.cardFocus = [];
    }
  }

  private clearFocus() {
    this.clearCardFocus();
    if (this.headFocus.length) {
      this.app.focus.remove(this.headFocus);
      this.headFocus = [];
    }
  }
}
