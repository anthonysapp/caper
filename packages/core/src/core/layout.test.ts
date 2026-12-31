import '@pixi/layout';
import { LayoutSystem } from '@pixi/layout';
import { Container, Rectangle } from 'pixi.js';
import { describe, expect, it } from 'vitest';

import './config';
import { LAYOUT_OPTIONS } from './create';

function makeRow() {
  const row = new Container();
  const child = new Container();
  child.boundsArea = new Rectangle(0, 0, 20, 10);
  row.layout = { width: 'auto', height: 'auto' };
  child.layout = { isLeaf: true, width: 'intrinsic', height: 'intrinsic' };
  row.addChild(child);
  return { row, child };
}

describe('layout options', () => {
  it('refreshing two rows at once measures both', async () => {
    const system = new LayoutSystem();
    await system.init({ layout: LAYOUT_OPTIONS } as never);
    const rows = [makeRow(), makeRow()];
    rows.forEach(({ row }) => system.update(row));

    rows.forEach(({ child }) => (child.scale.x = 10)); // now 200 wide
    rows.forEach(({ row }) => system.update(row));

    expect(rows.map(({ child }) => child.layout?.computedLayout.width)).toEqual([200, 200]);
  });
});
