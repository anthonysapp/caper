import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { Front } from '@/theme';
import Link from '@/ui/front/Link';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { type ActionDetail, type Container, defineScene, Input, type InputProps, type Size } from '@caperjs/core';
import { collection as collectionRef, limit, onSnapshot, orderBy, where } from 'firebase/firestore';
import { type Graphics, Rectangle, type Text } from 'pixi.js';

export const scene = defineScene({
  id: 'firebase',
  debug: {
    group: 'Store',
    label: 'Firebase',
  },
});

type Score = {
  id: string;
  username: string;
  score: number;
};

type Status = 'checking' | 'online' | 'offline';

const COLLECTION = 'users';
/** Firestore never rejects without a backend; it retries quietly. So every call races this. */
const ANSWER_MS = 8000;
const CARD_W = 360;
const CARD_PAD = 24;
const FIELD_H = 50;
const ROW_H = 40;
const GAP = 28;
const MARGIN = 48;
/** `.stage-label`: 16px in from the stage corner, 9 / 12 padding, radius 4, JetBrains Mono 12. */
const LABEL_INSET = 16;
/**
 * Below this stage width (phone) the headline and copy drop out (the stage label keeps the status), the two
 * fields sit side by side with no captions, and the board shows the top three in 44px rows.
 */
const NARROW = 600;
const NARROW_TOP = 56;
const NARROW_PAD = 12;
const NARROW_FIELD_GAP = 10;
const NARROW_ROW_H = 44;
const NARROW_ROWS = 3;

/** The UI Input demo's look: a Label pill with an Ink edge, Ink text, Caper selection. */
const field: Partial<InputProps> = {
  minWidth: CARD_W - CARD_PAD * 2,
  padding: [12, 18],
  style: { fontFamily: FONT_BODY, fontSize: 18, fontWeight: '600', fill: Front.ink, align: 'left' },
  bg: { radius: FIELD_H / 2, fill: { color: Front.label }, stroke: { width: 2, color: Front.ink } },
  placeholder: { alpha: 0.55, color: Front.ink },
  selection: { color: Front.caper },
  caret: { color: Front.ink, alpha: 1 },
};

const answer = <T>(promise: Promise<T>) =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Firebase did not answer in 8 seconds.')), ANSWER_MS),
    ),
  ]);

/**
 * Save, load and clear a high-score table through the Firebase plugin. The kitchen-sink ships without a
 * Firebase project (the keys in .env are placeholders), so the scene first asks Firestore for the table,
 * and if nothing answers it says so on the stage instead of hanging.
 */
export default class FirebasePluginScene extends DemoScene {
  private status: Status = 'checking';
  private block: Container;
  private headline: Text;
  private sub: Text;
  private form: Container;
  private formCard: Graphics;
  private usernameInput: Input;
  private scoreInput: Input;
  private board: Container;
  private boardCard: Graphics;
  private boardMessage: Text;
  private rows: Container;
  private deleteLinks: Link[] = [];
  private scores: Score[] = [];
  private unsubscribe?: () => void;
  private stageLabel: Container;
  private stageLabelBg: Graphics;
  private stageLabelText: Text;
  private formCaptions: Text[] = [];
  private boardCaption: Text;
  /** Card width: CARD_W, or the stage's inner width on a narrow stage. */
  private cardW = CARD_W;

  protected demo() {
    return defineDemo({
      controls: [
        {
          type: 'buttons',
          items: [
            { label: 'Save', line: 'this.app.firebase.save(collection, data);', onPress: () => this.sendSave() },
            {
              label: 'Reload',
              line: "this.app.action('load_from_firebase');",
              onPress: () => this.app.action('load_from_firebase'),
            },
            {
              label: 'Clear',
              line: 'this.app.firebase.deleteCollection(collection);',
              onPress: () => this.app.action('clear_firebase', { collection: COLLECTION }),
            },
          ],
        },
      ],
      code: [
        "this.app.action('save_to_firebase', {",
        '  collection: COLLECTION,',
        '  data: { username, score },',
        '});',
        'this.app.firebase.queryCollection(',
        '  COLLECTION,',
        "  orderBy('score', 'desc'),",
        '  limit(5),',
        "  where('score', '>', 0),",
        ');',
      ].join('\n'),
      liveLine: 'this.app.firebase.save(collection, data);',
      uses: ['@caperjs/plugin-firebase', 'app.firebase', 'app.action'],
      source: 'apps/kitchen-sink/src/scenes/store/FirebaseAdapterScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();

    this.block = this.stage.add.container();
    this.headline = this.block.add.text({
      text: 'High scores.',
      style: { fontFamily: FONT_DISPLAY, fontSize: 72, lineHeight: 76, fill: Front.label },
    });
    this.sub = this.block.add.text({
      text: '',
      style: { fontFamily: FONT_BODY, fontSize: 20, lineHeight: 28, fill: Front.sage, wordWrap: true },
    });

    // New score: two fields on a Label card.
    this.form = this.block.add.container();
    this.formCard = this.form.add.graphics();
    this.formCaption('NAME', CARD_PAD);
    this.usernameInput = this.form.add.existing(
      new Input({ ...field, placeholder: { ...field.placeholder, text: 'Who played' } }),
    );
    this.formCaption('SCORE', CARD_PAD + 22 + FIELD_H + 20);
    this.scoreInput = this.form.add.existing(
      new Input({ ...field, type: 'number', placeholder: { ...field.placeholder, text: 'How many points' } }),
    );
    this.usernameInput.position.set(CARD_PAD, CARD_PAD + 22);
    this.scoreInput.position.set(CARD_PAD, CARD_PAD + 22 + FIELD_H + 20 + 22);
    this.drawCard(this.formCard, CARD_PAD * 2 + (22 + FIELD_H) * 2 + 20);

    // Top five: a second Label card.
    this.board = this.block.add.container();
    this.boardCard = this.board.add.graphics();
    this.boardCaption = this.board.add.text({
      text: 'TOP FIVE',
      x: CARD_PAD,
      y: CARD_PAD,
      style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.ink },
    });
    this.boardMessage = this.board.add.text({
      text: '',
      x: CARD_PAD,
      y: CARD_PAD + 28,
      style: {
        fontFamily: FONT_BODY,
        fontSize: 16,
        lineHeight: 22,
        fill: Front.ink,
        wordWrap: true,
        wordWrapWidth: CARD_W - CARD_PAD * 2,
      },
    });
    this.rows = this.board.add.container({ x: CARD_PAD, y: CARD_PAD + 28 });
    this.drawCard(this.boardCard, CARD_PAD * 2 + 28 + ROW_H * 5);

    this.stageLabel = this.stage.add.container();
    this.stageLabelBg = this.stageLabel.add.graphics();
    this.stageLabelText = this.stageLabel.add.text({
      text: '',
      x: 12,
      y: 9,
      style: { fontFamily: FONT_CODE, fontSize: 12, fill: Front.ink },
    });

    this.app.focus.add([this.usernameInput, this.scoreInput], this.id);
    this.addSignalConnection(
      this.scoreInput.onEnter.connect(() => this.sendSave()),
      this.app.actions('save_to_firebase').connect((action) => void this.handleSave(action)),
      this.app.actions('load_from_firebase').connect(() => void this.refresh()),
      this.app.actions('clear_firebase').connect((action) => void this.handleClear(action)),
    );

    this.setStatus('checking');
    this.resizeStage(this.stageSize);
    void this.connect();
  }

  /** Ask for the table once; if Firestore answers, also listen for changes to it. */
  private async connect() {
    if (!(await this.refresh())) return;
    this.unsubscribe = onSnapshot(collectionRef(this.app.firebase.db, COLLECTION), (snapshot) => {
      if (snapshot.docChanges().length) {
        void this.refresh();
      }
    });
  }

  private sendSave() {
    const username = this.usernameInput.value || 'Caper';
    const score = parseInt(this.scoreInput.value, 10) || Math.ceil(Math.random() * 900) + 100;
    this.app.action('save_to_firebase', {
      collection: COLLECTION,
      data: { username, score },
    });
  }

  private async handleSave(action: ActionDetail) {
    const { collection, data } = action.data;
    this.setMessage('Saving...');
    try {
      await answer(this.app.firebase.save(collection, data));
      if (this.destroyed) return;
      this.usernameInput.value = '';
      this.scoreInput.value = '';
      this.setStatus('online');
      await this.refresh();
    } catch (error) {
      this.failed(error);
    }
  }

  private async handleClear(action: ActionDetail) {
    const { collection } = action.data;
    this.setMessage('Clearing...');
    try {
      await answer(this.app.firebase.deleteCollection(collection));
      await this.refresh();
    } catch (error) {
      this.failed(error);
    }
  }

  private async deleteScore(score: Score) {
    try {
      await answer(this.app.firebase.deleteDocumentWhere(COLLECTION, 'username', score.username));
      await this.refresh();
    } catch (error) {
      this.failed(error);
    }
  }

  /** Loads the top five. Resolves false (and says why) when Firestore does not answer. */
  private async refresh(): Promise<boolean> {
    if (this.status !== 'online') {
      this.setMessage('Asking Firestore...');
    }
    try {
      const data = await answer(
        this.app.firebase.queryCollection(COLLECTION, orderBy('score', 'desc'), limit(5), where('score', '>', 0)),
      );
      if (this.destroyed) return false;
      this.setStatus('online');
      this.scores = data.map(({ id, username, score }) => ({ id, username: String(username), score: Number(score) }));
      this.showScores();
      return true;
    } catch (error) {
      this.failed(error);
      return false;
    }
  }

  private failed(error: unknown) {
    if (this.destroyed) return;
    this.setStatus('offline');
    this.clearRows();
    const reason = error instanceof Error ? error.message : 'Firebase did not answer.';
    this.setMessage(`${reason} Nothing was saved or loaded.`);
  }

  private showScores() {
    this.clearRows();
    if (!this.scores.length) {
      this.setMessage('No scores yet. Save one.');
      return;
    }
    this.setMessage('');
    this.scores.forEach((score, i) => {
      if (this.narrow && i >= NARROW_ROWS) return;
      const row = this.rows.add.container({ y: i * (this.narrow ? NARROW_ROW_H : ROW_H) });
      row.add.text({
        text: `${i + 1}. ${score.username}`,
        style: { fontFamily: FONT_BODY, fontWeight: '700', fontSize: 18, fill: Front.ink },
      });
      row.add.text({
        text: String(score.score),
        x: 200,
        style: { fontFamily: FONT_CODE, fontSize: 16, fill: Front.ink },
      });
      const remove = row.add.existing(
        new Link({ text: 'Delete', fontSize: 14, color: Front.ink, underline: true, ring: Front.ink }),
      );
      remove.x = this.cardW - (this.narrow ? NARROW_PAD : CARD_PAD) * 2 - remove.linkWidth;
      if (this.narrow) {
        // A 44px tall tap target around the link, centred on its line.
        remove.hitArea = new Rectangle(-8, (remove.linkHeight - NARROW_ROW_H) / 2, remove.linkWidth + 16, NARROW_ROW_H);
      }
      remove.onPress.connect(() => void this.deleteScore(score));
      this.deleteLinks.push(remove);
    });
    this.app.focus.add(this.deleteLinks, this.id);
  }

  private clearRows() {
    if (this.deleteLinks.length) {
      this.app.focus.remove(this.deleteLinks);
      this.deleteLinks = [];
    }
    this.rows.removeChildren().forEach((row) => row.destroy({ children: true }));
  }

  private setMessage(text: string) {
    if (this.destroyed || !this.boardMessage) return;
    this.boardMessage.text = text;
  }

  private setStatus(status: Status) {
    if (this.destroyed || !this.stageLabelText) return;
    this.status = status;
    this.stageLabelText.text = {
      checking: 'FIREBASE: CHECKING',
      online: 'FIREBASE: CONNECTED',
      offline: 'FIREBASE: NO BACKEND',
    }[status];
    this.stageLabelBg
      .clear()
      .roundRect(0, 0, Math.ceil(this.stageLabelText.width) + 24, Math.ceil(this.stageLabelText.height) + 18, 4)
      .fill(Front.label);
    this.sub.text =
      status === 'offline'
        ? 'This kitchen-sink has no Firebase project, so nothing is saved. Put your project keys in ' +
          'apps/kitchen-sink/.env and Save, Reload and Clear go to Firestore.'
        : 'Save a name and a score. The table below is the top five, read back from Firestore.';
    this.resizeStage(this.stageSize);
  }

  private formCaption(text: string, y: number) {
    this.formCaptions.push(this.form.add.text({
      text,
      x: CARD_PAD,
      y,
      style: { fontFamily: FONT_CODE, fontSize: 12, letterSpacing: 1.2, fill: Front.ink },
    }));
  }

  private get narrow() {
    return this.cardW !== CARD_W;
  }

  /** Wide: captioned fields stacked, the top five. Narrow: the fields side by side, the top three. */
  private layoutCards() {
    const narrow = this.narrow;
    const w = this.cardW;
    const pad = narrow ? NARROW_PAD : CARD_PAD;
    this.formCaptions.forEach((caption) => (caption.visible = !narrow));
    const fieldW = narrow ? (w - pad * 2 - NARROW_FIELD_GAP) / 2 : CARD_W - CARD_PAD * 2;
    const fields: [Input, string, string][] = [
      [this.usernameInput, 'Who played', 'Name'],
      [this.scoreInput, 'How many points', 'Score'],
    ];
    fields.forEach(([input, wide, short], i) => {
      input.placeholder.text = narrow ? short : wide;
      input.options.minWidth = fieldW;
      input.resetBg();
      if (narrow) {
        input.position.set(pad + i * (fieldW + NARROW_FIELD_GAP), pad);
      } else {
        input.position.set(CARD_PAD, CARD_PAD + 22 + i * (FIELD_H + 20 + 22));
      }
    });
    this.drawCard(this.formCard, narrow ? pad * 2 + FIELD_H : CARD_PAD * 2 + (22 + FIELD_H) * 2 + 20);
    const top = pad + (narrow ? 22 : 28);
    this.boardCaption.text = narrow ? 'TOP THREE' : 'TOP FIVE';
    this.boardCaption.position.set(pad, pad);
    this.boardMessage.position.set(pad, top);
    this.boardMessage.style.wordWrapWidth = w - pad * 2;
    this.rows.position.set(pad, top);
    this.drawCard(this.boardCard, narrow ? top + NARROW_ROW_H * NARROW_ROWS + 4 : CARD_PAD * 2 + 28 + ROW_H * 5);
    if (this.scores.length && this.status === 'online') {
      this.showScores();
    }
  }

  /** A Label card with a hard Deep brine shadow. */
  private drawCard(g: Graphics, height: number) {
    g.clear()
      .roundRect(6, 6, this.cardW, height, 10)
      .fill(Front.deepBrine)
      .roundRect(0, 0, this.cardW, height, 10)
      .fill(Front.label);
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.block || !this.board) return;
    const narrow = width < NARROW;
    const margin = narrow ? 16 : Math.min(MARGIN, width * 0.06);
    const inner = width - margin * 2;
    const cardW = narrow ? Math.floor(inner - 6) : CARD_W;
    if (cardW !== this.cardW) {
      this.cardW = cardW;
      this.layoutCards();
    }
    this.stageLabel.position.set(-width / 2 + LABEL_INSET, -height / 2 + LABEL_INSET);
    this.headline.visible = this.sub.visible = !narrow;
    if (narrow) {
      this.block.scale.set(1);
      this.form.position.set(0, 0);
      this.board.position.set(0, this.formCard.height + 12);
      this.block.position.set(-width / 2 + margin, -height / 2 + NARROW_TOP);
      return;
    }
    this.headline.scale.set(1);
    this.headline.scale.set(Math.min(1, inner / this.headline.width));
    this.sub.style.wordWrapWidth = Math.min(600, inner);
    this.sub.position.set(2, this.headline.height + 16);
    const top = this.sub.y + this.sub.height + 36;
    // Side by side when they fit, stacked otherwise; scaled down on narrow stages.
    const side = inner >= CARD_W * 2 + GAP;
    this.form.position.set(0, top);
    this.board.position.set(side ? CARD_W + GAP : 0, side ? top : top + this.formCard.height + GAP);
    const scale = Math.min(1, inner / (side ? CARD_W * 2 + GAP + 6 : CARD_W + 6));
    this.block.scale.set(scale);
    this.block.position.set(-width / 2 + margin, -this.block.height / 2);
  }


  public destroy() {
    this.unsubscribe?.();
    // Blur first: Input.destroy leaves a focused field's touch overlay behind (KNOWN_BUGS.md); a blur removes it.
    if (document.activeElement instanceof HTMLInputElement) {
      document.activeElement.blur();
    }
    super.destroy();
  }
}
