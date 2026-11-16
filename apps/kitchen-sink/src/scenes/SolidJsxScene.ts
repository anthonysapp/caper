// Plain TS on purpose: the caper vite preset parses `src/scenes/**` with
// `jsx: false`, so all JSX lives in `../solid-demo/`. `compose()` returning
// `SceneView(state)` is just a function call, which the parser is fine with:
// the JSX is on the other side of that call.

import { defineDemo } from '@/shell/demo';
import DemoScene from '@/shell/DemoScene';
import { SceneView, VIEW_SIZE, type ViewState } from '@/solid-demo/View';
import { defineScene, type Size } from '@caperjs/core';
import { ComposableContainer, type Composes } from '@caperjs/solid';
import { createSignal } from 'solid-js';

export const scene = defineScene({
  id: 'solid-jsx-prototype',
  debug: {
    group: 'UI',
    label: 'Solid JSX',
  },
});

const PAD = 32;

/** Hosts the JSX tree on the stage. `compose()` mounts once, when it is first added. */
class SolidStage extends ComposableContainer implements Composes {
  constructor(private readonly state: ViewState) {
    super();
  }

  compose() {
    return SceneView(this.state);
  }
}

export default class SolidJsxScene extends DemoScene {
  private view: SolidStage;
  // Signals the panel writes and the JSX reads. Created here, so plain TS can own them.
  private readonly dotCount = createSignal(100);
  private readonly cardShown = createSignal(true);
  private readonly dots = this.dotCount[0];
  private readonly setDots = this.dotCount[1];
  private readonly showSecret = this.cardShown[0];
  private readonly setShowSecret = this.cardShown[1];

  protected demo() {
    const dots = (n: number) => ({
      label: String(n),
      line: `this.setDots(${n});`,
      onPress: () => this.setDots(n),
    });
    return defineDemo({
      controls: [
        { type: 'buttons', sticky: true, items: [dots(100), dots(500), dots(2000)] },
        {
          type: 'toggle',
          label: 'Show the card',
          value: true,
          onChange: (on) => {
            this.setShowSecret(on);
            this.panel?.code.setLiveLine(`this.setShowSecret(${on});`);
          },
        },
      ],
      code: [
        'class SolidStage extends',
        '  ComposableContainer {',
        '  compose() {',
        '    return SceneView(this.state);',
        '  }',
        '}',
        'this.view = this.stage.add.existing(',
        '  new SolidStage({ dots, showSecret }),',
        ');',
      ].join('\n'),
      liveLine: 'this.setDots(100);',
      uses: ['@caperjs/solid', 'ComposableContainer', 'compose()'],
      source: 'apps/kitchen-sink/src/scenes/SolidJsxScene.ts',
    });
  }

  public async initialize() {
    await super.initialize();
    const { dots, showSecret } = this;
    this.view = this.stage.add.existing(new SolidStage({ dots, showSecret }));
    this.resizeStage(this.stageSize);
  }

  protected resizeStage({ width, height }: Size) {
    if (!this.view) return;
    const scale = Math.min(1, (width - PAD * 2) / VIEW_SIZE.width, (height - PAD * 2) / VIEW_SIZE.height);
    this.view.scale.set(scale);
    this.view.position.set((-VIEW_SIZE.width * scale) / 2, (-VIEW_SIZE.height * scale) / 2);
  }
}
