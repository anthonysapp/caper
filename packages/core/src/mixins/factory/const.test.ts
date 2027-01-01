import { Texture, TextureStyle } from 'pixi.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Signal } from '../../signals';

const { app } = vi.hoisted(() => ({ app: {} as any }));
vi.mock('../../core/Application', () => ({ Application: { getInstance: () => app } }));

import { defaultFactoryMethods as make } from './const';

describe('options that a factory has to hand to the constructor', () => {
  beforeEach(() => {
    app.size = { width: 100, height: 100 };
    app.onResize = new Signal<() => void>();
    app.renderer = { generateTexture: () => new Texture() };
    app.actions = () => new Signal();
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

  it.each(['sprite', 'tilingSprite'] as const)('%s takes a texture without looking for an asset', (method) => {
    const texture = new Texture();
    app.renderer.generateTexture = () => expect.unreachable('made the error texture');
    expect(make[method]({ texture }).texture).toBe(texture);
  });

  it('tilingSprite takes every shape of a point', () => {
    const { tilePosition, tileScale } = make.tilingSprite({ texture: new Texture(), tilePosition: [3, 4], tileScale: 2 });
    expect([tilePosition.x, tilePosition.y, tileScale.x, tileScale.y]).toEqual([3, 4, 2, 2]);
  });

  it('animatedSprite applies anchor', () => {
    const { anchor } = make.animatedSprite({ animations: { walk: {} }, anchor: [0.5, 1] });
    expect([anchor.x, anchor.y]).toEqual([0.5, 1]);
  });
});
