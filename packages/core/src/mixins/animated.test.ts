import { describe, expect, it } from 'vitest';
import { Animated } from './animated';
import { Signal } from '../signals';

class Base {
  x = 10;
  y = 20;
  scale = { x: 2, y: 3 };
  app = { motion: { reduced: false, onChange: new Signal<(reduced: boolean) => void>() } };
}

describe('decorative animation and reduced motion', () => {
  it('returns finished, harmless tweens when reduced', async () => {
    const view = new (Animated(Base))();
    view.app.motion.reduced = true;
    for (const tween of [view.shake(), view.pulse(), view.bob()]) {
      await tween;
      tween.kill();
    }
    expect([view.x, view.y, view.scale.x, view.scale.y]).toEqual([10, 20, 2, 3]);
  });

  it('restores active motion and leaves always tweens running', () => {
    const view = new (Animated(Base))();
    const shake = view.shake({ duration: 1 });
    const pulse = view.pulse({ duration: 1 });
    const bob = view.bob({ duration: 1 });
    const always = view.bob({ duration: 1, always: true });
    shake.progress(0.5);
    pulse.progress(0.5);
    bob.progress(0.5);
    view.app.motion.reduced = true;
    view.app.motion.onChange.emit(true);
    expect([view.x, view.y, view.scale.x, view.scale.y]).toEqual([10, 20, 2, 3]);
    expect([shake.parent, pulse.parent, bob.parent]).toEqual([null, null, null]);
    expect((view as any)._activeTweens).toContain(always);
    expect((view as any)._activeTweens).toHaveLength(1);
    always.kill();
    expect((view as any)._activeTweens).toHaveLength(0);
    const early = view.bob({ always: true });
    early.kill();
    expect((view as any)._activeTweens).toHaveLength(0);
  });

  it('puts the object back where it was before overlapping shakes', () => {
    const view = new (Animated(Base))();
    view.shake({ duration: 1 }).progress(0.5);
    view.x = 25;
    view.shake({ duration: 1 }).progress(0.5);
    view.app.motion.onChange.emit(true);
    expect([view.x, view.y]).toEqual([10, 20]);
  });

  it('leaves an object alone whose shake is over, even when the game took the callback', () => {
    const view = new (Animated(Base))();
    const done = view.shake({ duration: 1 });
    done.eventCallback('onComplete', () => {});
    done.totalProgress(1);
    const stopped = view.bob({ duration: 1 });
    stopped.eventCallback('onInterrupt', () => {});
    stopped.kill();
    view.x = 300;
    view.y = 400;
    view.app.motion.onChange.emit(true);
    expect([view.x, view.y]).toEqual([300, 400]);
  });

  it('stops listening once nothing decorative is running', () => {
    const view = new (Animated(Base))();
    const listening = () => (view as any)._motionConnection !== undefined;
    view.shake({ duration: 1 });
    view.bob();
    expect(listening()).toBe(true);
    view.destroyAnimations();
    expect(listening()).toBe(false);
  });
});
