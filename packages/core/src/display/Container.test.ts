import { gsap } from 'gsap';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Signal } from '../signals';

const { app } = vi.hoisted(() => ({ app: {} as any }));
vi.mock('../core/Application', () => ({ Application: { getInstance: () => app } }));

import '../mixins/factory/const';
import { GSAPPlugin } from '../plugins/GSAPPlugin';
import { Container } from './Container';

class Thing extends Container {
  slide(contextId?: string) {
    return this.addAnimation(gsap.to(this, { x: 50, duration: 5 }), contextId) as gsap.core.Tween;
  }
}

describe('Container.destroy', () => {
  beforeEach(() => {
    app.motion = { reduced: false, onChange: new Signal<(reduced: boolean) => void>() };
    app.animation = new GSAPPlugin();
    app.addAnimation = app.animation.addAnimation;
  });

  it('stops the effects of the object, so GSAP does not move it once it is gone', () => {
    const view = new Container();
    const bob = view.bob();
    const slide = view.animate({ x: 50, duration: 5 });
    view.destroy();
    expect([bob.parent, slide.parent]).toEqual([null, null]);
    expect((view as any)._motionConnection).toBeUndefined();
  });

  it('stops the animations this object registered, and no others', () => {
    const [view, other, inScene] = [new Thing(), new Thing(), new Thing()];
    const mine = view.slide();
    const theirs = other.slide();
    const scenes = inScene.slide('menu');
    new Container().destroy();
    expect([mine.parent, theirs.parent, scenes.parent]).not.toContain(null);
    view.destroy();
    expect(mine.parent).toBeNull();
    expect([theirs.parent, scenes.parent]).not.toContain(null);
    expect(app.animation.getContext(view.animationContext)).toBeNull();
    app.animation.killAll();
    expect([theirs.parent, scenes.parent]).toEqual([null, null]);
  });
});
