import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, test } from 'vitest';

const core = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

test('factory props accept real names and reject typo names', () => {
  const config = ts.readConfigFile(join(core, 'tsconfig.json'), ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, core);
  const virtual = join(core, 'src/__factoryProps__.ts');
  const source = `import type { Container } from './display/Container';
import type { Container as PixiContainer } from 'pixi.js';

declare const host: Container;
declare const existing: PixiContainer;

const existingFields: { label: string; eventMode: 'static'; x: number; y: number; alpha: number } = {
  label: 'existing',
  eventMode: 'static',
  x: 1,
  y: 2,
  alpha: 0.5,
};
host.add.existing(existing, { ...existingFields, visible: true });
// @ts-expect-error
host.add.existing(existing, { labell: 'existing' });

const containerFields: { label: string; eventMode: 'static'; tint: number; angle: number; accessibleTitle: string } = {
  label: 'box',
  eventMode: 'static',
  tint: 0xffffff,
  angle: 10,
  accessibleTitle: 'box',
};
host.make.container({ ...containerFields, label: 'box', eventMode: 'static', tint: 0xffffff, angle: 10, accessibleTitle: 'box', x: 4, y: 8, autoResize: true });
// @ts-expect-error
host.make.container({ evntMode: 'static' });
// @ts-expect-error
host.add.container({ parent: existing });
// @ts-expect-error
host.add.container({ children: [existing] });
// @ts-expect-error A method: call it on the object.
host.add.container({ cacheAsTexture: true });
host.add.container({ filterArea: existing.getBounds().rectangle, animationContext: 'menu' });

const particleFields: { autoResize: boolean; autoUpdate: boolean; priority: number } = {
  autoResize: true,
  autoUpdate: false,
  priority: 0,
};
host.add.particleContainer({ ...particleFields, roundPixels: true });
// @ts-expect-error
host.add.particleContainer({ autoResiz: true });

const spriteFields: { label: string; eventMode: 'static'; tint: number; angle: number; accessibleTitle: string } = {
  label: 'hero',
  eventMode: 'static',
  tint: 0xff00ff,
  angle: 5,
  accessibleTitle: 'hero',
};
host.add.sprite({ ...spriteFields, label: 'hero', eventMode: 'static', tint: 0xff00ff, angle: 5, accessibleTitle: 'hero', asset: 'hero', x: 10, y: 20 });
// @ts-expect-error
host.add.sprite({ assset: 'hero' });

const tilingFields: { asset: string; width: number; height: number; tileRotation: number } = {
  asset: 'tile',
  width: 128,
  height: 64,
  tileRotation: 0.2,
};
host.add.tilingSprite({ ...tilingFields, tileScale: { x: 1, y: 1 } });
// @ts-expect-error
host.add.tilingSprite({ widht: 128 });

const animatedFields: { sheet: string; texturePrefix: string; autoPlay: boolean; loop: boolean } = {
  sheet: 'walk',
  texturePrefix: 'walk',
  autoPlay: true,
  loop: true,
};
host.add.animatedSprite({ ...animatedFields, animationSpeed: 0.2, label: 'walker' });
// @ts-expect-error
host.add.animatedSprite({ autoPly: true });
host.add.animatedSprite({ pivot: 0.5, anchor: 0.5, paused: true, speed: 2 });
// @ts-expect-error Use the onAnimationLoop signal.
host.add.animatedSprite({ onLoop: () => {} });
// @ts-expect-error The frames come from \`animations\`.
host.add.animatedSprite({ textures: [] });

const graphicsFields: { label: string; eventMode: 'static'; tint: number; angle: number; accessibleTitle: string } = {
  label: 'shape',
  eventMode: 'static',
  tint: 0x00ff00,
  angle: 0,
  accessibleTitle: 'shape',
};
host.add.graphics({ ...graphicsFields, label: 'shape', eventMode: 'static', tint: 0x00ff00, angle: 0, accessibleTitle: 'shape', x: 3, y: 6 });
// @ts-expect-error
host.add.graphics({ tnt: 0x00ff00 });

const svgFields: { ctx: string; label: string; x: number; y: number } = {
  ctx: '<svg/>',
  label: 'icon',
  x: 2,
  y: 4,
};
host.add.svg({ ...svgFields, visible: true });
// @ts-expect-error
host.add.svg({ ctx: '<svg/>', labell: 'icon' });

const textFields: { label: string; eventMode: 'static'; tint: number; angle: number; accessibleTitle: string } = {
  label: 'title',
  eventMode: 'static',
  tint: 0xffffff,
  angle: 0,
  accessibleTitle: 'title',
};
host.add.text({ ...textFields, label: 'title', eventMode: 'static', tint: 0xffffff, angle: 0, accessibleTitle: 'title', text: 'Hello', x: 8 });
// @ts-expect-error
host.add.text({ txt: 'Hello' });

const htmlFields: { text: string; label: string; x: number; y: number } = {
  text: '<b>Hi</b>',
  label: 'html',
  x: 1,
  y: 1,
};
host.add.htmlText({ ...htmlFields, visible: true });
// @ts-expect-error
host.add.htmlText({ txtt: '<b>Hi</b>' });

const bitmapFields: { text: string; label: string; roundPixels: boolean } = {
  text: 'Score',
  label: 'score',
  roundPixels: true,
};
host.add.bitmapText({ ...bitmapFields, x: 12 });
// @ts-expect-error
host.add.bitmapText({ texxt: 'Score' });

const buttonFields: {
  label: string;
  eventMode: 'static';
  tint: number;
  angle: number;
  accessibleTitle: string;
  textures: { default: string };
} = {
  label: 'play',
  eventMode: 'static',
  tint: 0xffffff,
  angle: 0,
  accessibleTitle: 'play',
  textures: { default: 'btn' },
};
host.add.button({ ...buttonFields, label: 'play', eventMode: 'static', tint: 0xffffff, angle: 0, accessibleTitle: 'play', text: 'Play', x: 20 });
// @ts-expect-error
host.add.button({ texturres: { default: 'btn' } });
// @ts-expect-error
host.add.button({ onClick: () => {} });

const flexFields: {
  label: string;
  eventMode: 'static';
  tint: number;
  angle: number;
  accessibleTitle: string;
  gap: number;
  flexDirection: 'row';
} = {
  label: 'row',
  eventMode: 'static',
  tint: 0xffffff,
  angle: 0,
  accessibleTitle: 'row',
  gap: 8,
  flexDirection: 'row',
};
host.add.flexContainer({ ...flexFields, label: 'row', eventMode: 'static', tint: 0xffffff, angle: 0, accessibleTitle: 'row', padding: 4 });
// @ts-expect-error
host.add.flexContainer({ gapp: 8 });
// @ts-expect-error A FlexContainer never read this option of Container.
host.add.flexContainer({ autoUpdate: true });

const canvasFields: { debug: boolean; padding: number; label: string } = {
  debug: false,
  padding: 8,
  label: 'ui',
};
host.add.uiCanvas({ ...canvasFields, useAppSize: true });
// @ts-expect-error
host.add.uiCanvas({ debugs: true });

const spineFields: { data: string; animationName: string; loop: boolean; x: number } = {
  data: 'hero',
  animationName: 'idle',
  loop: true,
  x: 0,
};
host.add.spine({ ...spineFields, autoUpdate: true });
// @ts-expect-error
host.add.spine({ animatonName: 'idle' });

const spineAnimationFields: { data: string; animationName: string; paused: boolean } = {
  data: 'hero',
  animationName: 'walk',
  paused: false,
};
host.add.spineAnimation({ ...spineAnimationFields, loop: true, label: 'spine' });
// @ts-expect-error
host.add.spineAnimation({ datta: 'hero' });
host.add.spine({ data: 'hero', roundPixels: true });
// @ts-expect-error Only a SpineAnimation can be paused.
host.add.spine({ paused: true });
// @ts-expect-error A spine has no anchor.
host.add.spine({ anchor: 0.5 });
// @ts-expect-error A spine has no anchor.
host.add.spineAnimation({ anchor: 0.5 });
`;
  const host = ts.createCompilerHost(parsed.options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, languageVersion, onError, shouldCreateNewSourceFile) =>
    name === virtual ? ts.createSourceFile(name, source, languageVersion) : getSourceFile(name, languageVersion, onError, shouldCreateNewSourceFile);
  const program = ts.createProgram([...parsed.fileNames, virtual], { ...parsed.options, noEmit: true }, host);
  const diagnostics = ts.getPreEmitDiagnostics(program).filter((diagnostic) => diagnostic.file?.fileName === virtual);
  const messages = diagnostics.map((diagnostic) => {
    const line = diagnostic.file!.getLineAndCharacterOfPosition(diagnostic.start ?? 0).line + 1;
    return `${line}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`;
  });
  expect(messages, messages.join('\n')).toEqual([]);
}, 30_000);
