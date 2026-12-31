import { TextureStyle } from 'pixi.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Signal } from '../../signals';

const { app } = vi.hoisted(() => ({ app: {} as any }));
vi.mock('../../core/Application', () => ({ Application: { getInstance: () => app } }));

import { defaultFactoryMethods as make } from './const';

describe('options that a factory has to hand to the constructor', () => {
  beforeEach(() => {
    app.size = { width: 100, height: 100 };
    app.onResize = new Signal<() => void>();
    app.renderer = {};
    app.ticker = { add() {}, addOnce() {}, remove() {} };
  });

  it('uiCanvas passes on autoLayoutChildren', () => {
    expect(make.uiCanvas({ autoLayoutChildren: false }).config.autoLayoutChildren).toBe(false);
    expect(make.uiCanvas({}).config.autoLayoutChildren).toBe(true);
  });

  it.each(['text', 'htmlText'] as const)('%s turns textureStyle into a TextureStyle', (method) => {
    const { textureStyle } = make[method]({ text: 'Hi', textureStyle: { scaleMode: 'nearest' } });
    expect(textureStyle).toBeInstanceOf(TextureStyle);
    expect(textureStyle!.scaleMode).toBe('nearest');
  });
});
