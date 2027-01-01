import { Signal } from '../signals';
import { Plugin, type IPlugin } from './Plugin';

export type MotionMode = boolean | 'system';

export interface IMotionPlugin extends IPlugin {
  get reduced(): boolean;
  set reduced(mode: MotionMode);
  readonly onChange: Signal<(reduced: boolean) => void>;
}

/** Application-wide preference for decorative motion. Never persisted by Caper. */
export class MotionPlugin extends Plugin<{ reduced?: MotionMode }> implements IMotionPlugin {
  public readonly id = 'motion';
  public readonly onChange = new Signal<(reduced: boolean) => void>();
  private mode: MotionMode = false;
  private value = false;
  private media?: MediaQueryList;

  public initialize(options: { reduced?: MotionMode } = {}): void {
    this.reduced = options.reduced ?? false;
  }

  public get reduced(): boolean {
    return this.value;
  }

  public set reduced(mode: MotionMode) {
    this.media?.removeEventListener('change', this.handleMediaChange);
    this.media = undefined;
    this.mode = mode;
    if (mode === 'system') {
      if (typeof matchMedia === 'function') {
        this.media = matchMedia('(prefers-reduced-motion: reduce)');
        this.media.addEventListener('change', this.handleMediaChange);
      }
      this.setValue(this.media?.matches ?? false);
    } else {
      this.setValue(mode);
    }
  }

  private handleMediaChange(event: MediaQueryListEvent): void {
    if (this.mode === 'system') this.setValue(event.matches);
  }

  private setValue(value: boolean): void {
    if (this.value === value) return;
    this.value = value;
    this.onChange.emit(value);
  }

  public destroy(): void {
    this.media?.removeEventListener('change', this.handleMediaChange);
    this.media = undefined;
    super.destroy();
  }
}
