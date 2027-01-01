import { describe, expect, it, vi } from 'vitest';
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

  it('lets a game that waits for a shake go on', async () => {
    const view = new (Animated(Base))();
    const shake = view.shake({ duration: 1 });
    let finished = 0;
    shake.eventCallback('onComplete', () => finished++);
    const waiting = shake.then(() => 'done');
    shake.progress(0.5);
    view.app.motion.onChange.emit(true);
    expect(await Promise.race([waiting, new Promise((resolve) => setTimeout(resolve, 200))])).toBe('done');
    expect(finished).toBe(1);
    expect([view.x, view.y]).toEqual([10, 20]);
  });

  it('does not touch another object that was destroyed during its effect', () => {
    const view = new (Animated(Base))();
    const child = { x: 1, y: 2, scale: { x: 1, y: 1 }, destroyed: false };
    const pulse = view.pulse({ duration: 1 }, child);
    child.destroyed = true;
    child.scale = null as any;
    expect(() => view.app.motion.onChange.emit(true)).not.toThrow();
    expect(pulse.parent).toBeNull();
  });

  it('forgets an effect that was reversed back to its start', async () => {
    const view = new (Animated(Base))();
    view.shake({ duration: 0.02, times: 3 }).progress(0.5).reverse();
    await vi.waitFor(() => expect((view as any)._activeTweens).toHaveLength(0));
    expect((view as any)._motionConnection).toBeUndefined();
  });

  it('keeps what a game does once a settled effect is over', () => {
    const view = new (Animated(Base))();
    let bob: any;
    view.shake({ duration: 1 }).eventCallback('onComplete', () => {
      view.x = 500;
      view.app.motion.reduced = false;
      bob = view.bob();
    });
    view.app.motion.reduced = true;
    view.app.motion.onChange.emit(true);
    expect(view.x).toBe(500);
    view.app.motion.reduced = true;
    view.app.motion.onChange.emit(true);
    expect(bob.parent).toBeNull();
  });
});

describe('destroyAnimations', () => {
  it('lets waiting code go on, without moving the object or calling back', async () => {
    const view = new (Animated(Base))();
    const called: string[] = [];
    const slide = view.animate({ x: 50, duration: 5 });
    slide.eventCallback('onComplete', () => called.push('complete'));
    const sequence = view.animateSequence([{ y: 90, duration: 5 }]);
    const waiting = Promise.all([slide.then(() => {}), sequence.then(() => {})]).then(() => 'went on');
    slide.progress(0.5);
    const at = [view.x, view.y];
    view.destroyAnimations();
    expect(await Promise.race([waiting, new Promise((resolve) => setTimeout(resolve, 200))])).toBe('went on');
    expect([view.x, view.y]).toEqual(at);
    expect([slide.parent, sequence.parent]).toEqual([null, null]);
    expect(called).toEqual([]);
  });

  it('does the same for a tween with keyframes, which GSAP runs as a timeline of its own', async () => {
    const view = new (Animated(Base))();
    const called: string[] = [];
    const steps = view.animate({
      keyframes: [{ x: 50, duration: 1, onComplete: () => called.push('step') }, { x: 90, duration: 1 }],
      onInterrupt: () => called.push('interrupt'),
    });
    const waiting = steps.then(() => 'went on');
    steps.progress(0.25);
    const at = view.x;
    view.destroyAnimations();
    expect(await waiting).toBe('went on');
    expect(view.x).toBe(at);
    expect(called).toEqual(['interrupt']);
  });

  it('does not move an object whose animation has not drawn a frame yet', async () => {
    const view = new (Animated(Base))();
    const waiting = view.animate({ x: 50, duration: 5 }).then(() => 'went on');
    view.destroyAnimations();
    expect(await waiting).toBe('went on');
    expect(view.x).toBe(10);
  });
});
