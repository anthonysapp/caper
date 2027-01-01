export type DemoControl =
  | { type: 'buttons'; sticky?: boolean; items: { label: string; line?: string; onPress: () => void }[] }
  | {
      type: 'slider';
      label: string;
      min: number;
      max: number;
      step: number;
      value: number;
      format?: (v: number) => string;
      onChange: (v: number) => void;
    }
  | { type: 'toggle'; label: string; value: boolean; onChange: (v: boolean) => void };

export interface DemoSpec {
  controls: DemoControl[];
  code: string; // hand-broken lines, 2-space hanging indent, 40 columns max
  liveLine?: string; // shown marked under the code; a pressed button's `line` replaces it
  uses: string[]; // '@caperjs/plugin-3d', 'view.add.cameraRig'
  source: string; // 'apps/kitchen-sink/src/scenes/display/CameraRigScene.ts'
}

export const defineDemo = (spec: DemoSpec) => spec; // typed identity, like the core define* helpers
