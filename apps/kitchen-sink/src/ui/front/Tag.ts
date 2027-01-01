import { Front } from '@/theme';
import { FONT_BODY } from '@/utils/Constants';
import { Container } from '@caperjs/core';

export interface TagProps {
  text?: string;
  /** `compact` is the phone two-up card's tag: 20 high, 6px sides. */
  compact?: boolean;
  fontSize?: number;
}

/** Lemon EXPERIMENTAL tag (`.tag`): 24 high, radius 4, 11px bold caps in Ink. Lemon is used nowhere else. */
export default class Tag extends Container {
  readonly tagWidth: number;
  readonly tagHeight: number;

  constructor(props: TagProps = {}) {
    super();
    const padX = props.compact ? 6 : 8;
    const minHeight = props.compact ? 20 : 24;
    const fontSize = props.fontSize ?? 11;
    const bg = this.add.graphics();
    const label = this.add.text({
      text: (props.text ?? 'Experimental').toUpperCase(),
      style: { fontFamily: FONT_BODY, fontWeight: '700', fontSize, letterSpacing: fontSize * 0.08, fill: Front.ink },
    });
    this.tagWidth = Math.ceil(label.width) + padX * 2;
    this.tagHeight = Math.max(minHeight, Math.ceil(label.height) + 8);
    label.position.set(padX, (this.tagHeight - label.height) / 2);
    bg.roundRect(0, 0, this.tagWidth, this.tagHeight, 4).fill(Front.lemon);
  }
}
