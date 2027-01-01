import Base from '@/scenes/Base';
import { COLOR_LABEL, COLOR_SAGE } from '@/utils/Constants';
import { FlexContainer } from '@caperjs/core';

export const id = 'start';
export const debug = {
  label: 'Start',
};

const DOCS_URL = 'https://github.com/anthonysapp/caper#readme';

export default class Start extends Base {
  private container: FlexContainer;

  initialize() {
    this.app.focus.addFocusLayer(this.id);

    // a layout container, centred on the screen
    this.container = this.add.flexContainer({
      label: 'Main Container',
      bindToAppSize: true,
      layout: {
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      },
    });

    // the Caper label, from assets/required/label.png
    this.container.add.sprite({ asset: 'label', label: 'Caper Label' });

    // some title text
    this.container.add.text({
      text: 'Your game is running.',
      style: { fontFamily: 'Caprasimo', fontSize: 29, fill: COLOR_LABEL },
      layout: { marginTop: 24 },
    });

    this.container.add.text({
      text: 'Edit src/scenes/Start.ts',
      style: { fontFamily: 'JetBrainsMono', fontSize: 13, fill: COLOR_SAGE },
      layout: { marginTop: 12 },
    });

    // a row for the two buttons
    const row = this.container.add.flexContainer({
      label: 'Buttons',
      layout: { flexDirection: 'row', gap: 12, marginTop: 22 },
    });

    // the textures come from assets/required/ui/btn
    const demos = row.add.button({
      label: 'Explore demos',
      cursor: 'pointer',
      textures: { default: 'btn/primary', hover: 'btn/primary-hover' },
      textLabel: {
        text: 'Explore demos',
        style: { fontFamily: 'FamiljenGrotesk', fontWeight: 'bold', fontSize: 16, fill: COLOR_LABEL },
      },
      layout: { transformOrigin: 'top left', width: 149, height: 48, applySizeDirectly: true, isLeaf: true },
      sounds: { click: 'click', hover: 'hover' },
    });

    const docs = row.add.button({
      label: 'Read the docs',
      cursor: 'pointer',
      textures: { default: 'btn/outline', hover: 'btn/outline-hover' },
      textLabel: {
        text: 'Read the docs',
        style: { fontFamily: 'FamiljenGrotesk', fontWeight: 'bold', fontSize: 16, fill: COLOR_LABEL },
      },
      layout: { transformOrigin: 'top left', width: 144, height: 48, applySizeDirectly: true, isLeaf: true },
      sounds: { click: 'click', hover: 'hover' },
    });

    // "Explore demos" opens the game scene, "Read the docs" opens the readme in a new tab
    demos.onClick.connectOnce(() => this.app.scenes.loadScene('game'));
    docs.onClick.connect(() => window.open(DOCS_URL, '_blank'));

    this.app.focus.add([demos, docs]);
  }

  destroy() {
    super.destroy();
    // clean up the scene when it gets removed
  }

  resize() {
    // the layout container binds to the app size,
    // but we still need to center it
    this.container.position.set(-this.app.size.width * 0.5, -this.app.size.height * 0.5);
  }

  start() {
    // start the scene's jobs here
  }
}
