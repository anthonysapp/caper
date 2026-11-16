import { CaperColors } from '@/theme';
import { FONT_BODY } from '@/utils/Constants';
import { FlexContainer, defineScene } from '@caperjs/core';
import { gsap } from 'gsap';
import Base from './BaseScene';

export const scene = defineScene({
  id: 'start',
  debug: {
    label: 'Start',
    group: 'Start',
  },
});

export default class Start extends Base {
  title = 'Caper';
  private container: FlexContainer;

  async initialize() {
    await super.initialize();
    this.app.focus.addFocusLayer(this.id);

    this.container = this.add.flexContainer({
      label: 'Start Container',
      bindToAppSize: true,
      layout: {
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
      },
    });

    // The label in its three sizes (temporary; T10 rewrites this scene)
    this.container.add.ui('label', { size: 'full' });
    this.container.add.ui('label', { size: 'compact' }).layout = { marginTop: 24 };
    this.container.add.ui('label', { size: 'tile' }).layout = { marginTop: 24 };

    // Tagline
    this.container.add.text({
      text: 'HTML game framework',
      style: {
        fontFamily: FONT_BODY,
        fontSize: 16,
        fill: CaperColors.textDim,
      },
    });

    // CTA
    const cta = this.container.add.text({
      text: 'Pick a scene from the reel below.',
      style: {
        fontFamily: FONT_BODY,
        fontSize: 14,
        fill: CaperColors.olive,
      },
      layout: {
        marginTop: 10,
      },
    });

    // Gentle pulse on the CTA
    gsap.to(cta, {
      alpha: 0.75,
      duration: 1.5,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
    });
  }

  start() {}

  resize() {
    super.resize();
    this.container.position.set(-this.app.size.width * 0.5, -this.app.size.height * 0.5 + 50);
  }
}
