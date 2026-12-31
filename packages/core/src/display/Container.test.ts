import { gsap } from 'gsap';
import { describe, expect, it, vi } from 'vitest';
import { Signal } from '../signals';

const { app } = vi.hoisted(() => ({ app: { animation: { killAll: () => {} } } as any }));
vi.mock('../core/Application', () => ({ Application: { getInstance: () => app } }));

import '../mixins/factory/const';
import { Container } from './Container';

describe('Container.destroy', () => {
  it('stops the effects of the object, so GSAP does not move it once it is gone', () => {
    app.motion = { reduced: false, onChange: new Signal<(reduced: boolean) => void>() };
    const view = new Container();
    const bob = view.bob();
    const slide = view.animate({ x: 50, duration: 5 });
    view.destroy();
    expect([bob.parent, slide.parent]).toEqual([null, null]);
    expect(() => app.motion.onChange.emit(true)).not.toThrow();
    expect(gsap.getTweensOf(view)).toEqual([]);
  });
});
