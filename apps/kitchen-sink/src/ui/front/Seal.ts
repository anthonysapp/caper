import { Front } from '@/theme';
import { FONT_BODY } from '@/utils/Constants';
import { Container } from '@caperjs/core';

export interface SealProps {
  /** Job number, 1-based; drawn with two digits. */
  job: number;
  /** Diameter: 58 special card, 46 shelf card, 38 phone card, 52 demo panel (boards). */
  size?: number;
  /** The "JOB" caps size: 11 (boards), 12 on phone (nothing under 12px there). */
  capsSize?: number;
}

/** Round Caper "JOB / 01" seal (`.seal` in the boards). Origin is the top-left of its square. */
export default class Seal extends Container {
  readonly size: number;

  constructor(props: SealProps) {
    super();
    const size = (this.size = props.size ?? 58);
    const r = size / 2;
    this.add.graphics().circle(r, r, r).fill(Front.caper);

    // `.seal span` is 11px caps; `.seal strong` is 24px at 58 and 20px at 46 (about 0.42 of the size).
    const caps = this.add.text({
      text: 'JOB',
      anchor: [0.5, 0],
      style: {
        fontFamily: FONT_BODY,
        fontWeight: '700',
        fontSize: props.capsSize ?? 11,
        letterSpacing: 0.88,
        fill: Front.ink,
      },
    });
    const number = this.add.text({
      text: String(props.job).padStart(2, '0'),
      anchor: [0.5, 0],
      style: { fontFamily: FONT_BODY, fontWeight: '700', fontSize: Math.round(size * 0.415), fill: Front.ink },
    });
    // Stack the two lines as one block centred in the circle (flex column, gap 1).
    const numberHeight = number.style.fontSize;
    const stack = caps.height + 1 + numberHeight;
    caps.position.set(r, r - stack / 2);
    number.position.set(r, caps.y + caps.height + 1 - (number.height - numberHeight) / 2);
  }
}
