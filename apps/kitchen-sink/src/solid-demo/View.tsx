import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE, FONT_DISPLAY } from '@/utils/Constants';
import { Application } from '@caperjs/core';
import { animated, AnimatedShow, asComponent, useTick } from '@caperjs/solid';
import type { Graphics } from 'pixi.js';
import { type Accessor, createMemo, createSignal, For } from 'solid-js';
import { HealthBar } from './HealthBar';
import { Orbiter } from './Orbiter';

const body = (size: number, fill: number = Front.label) => ({
  fontFamily: FONT_BODY,
  fontSize: size,
  fill,
});

const pill = (w: number, h: number, hot: boolean) => (g: Graphics) => {
  const edge = hot ? 3 : 2;
  return g
    .roundRect(edge / 2, edge / 2, w - edge, h - edge, (h - edge) / 2)
    .stroke({ color: hot ? Front.caper : Front.label, width: edge });
};

const card = (w: number, h: number) => (g: Graphics) =>
  g.roundRect(6, 6, w, h, 10).fill({ color: Front.deepBrine }).roundRect(0, 0, w, h, 10).fill({ color: Front.label });

const dot = (radius: number, fill: number) => (g: Graphics) => g.circle(0, 0, radius).fill({ color: fill });

/**
 * Hoisted so the reference is stable. Inline `draw={dot(3, …)}` would allocate a
 * new function on every re-run of the element's effect, and the stress section
 * re-runs 2000 of those every frame.
 */
const STRESS_DOT = dot(3, Front.caper);

/** Existing display classes, lifted into JSX with no wrapper component of their own. */
const Orbiter$ = asComponent(Orbiter);
const HealthBar$ = asComponent(HealthBar);

/** The design box the view is laid out in; the scene scales it to fit the stage. */
const VIEW_SIZE_H = 780;
export const VIEW_SIZE = { width: 1000, height: VIEW_SIZE_H };

/**
 * Narrow (phone) layout: the sections stack in one column `width` wide, at full size, and the scene scrolls
 * them. These are the sections' tops in that column.
 */
const NARROW_Y = { signals: 200, list: 330, game: 720, stress: 1090 };

/** State the scene's panel controls write; the view only reads it. */
export interface ViewState {
  dots: Accessor<number>;
  showSecret: Accessor<boolean>;
  /** True on a narrow stage: one column, `width` wide. */
  narrow: Accessor<boolean>;
  width: Accessor<number>;
}

/** An outline pill (Label edge on Brine, Caper ring on hover). `x` / `y` are optional so it can be a flex child. */
function Button(props: { x?: number; y?: number; label: string; width?: number; onTap: () => void }) {
  const [hot, setHot] = createSignal(false);
  const width = () => props.width ?? 180;

  return (
    <container x={props.x ?? 0} y={props.y ?? 0} cursor="pointer">
      <graphics
        draw={pill(width(), 44, hot())}
        onPointerTap={() => props.onTap()}
        onPointerOver={() => setHot(true)}
        onPointerOut={() => setHot(false)}
      />
      {/* `eventMode="none"` matters: a hit-testable but non-interactive child sits
          on top of the graphics and would otherwise swallow the tap. Same gotcha
          as hand-written Pixi; JSX doesn't change it. */}
      <text
        text={props.label}
        style={{ ...body(16), fontWeight: '700' }}
        anchor={{ x: 0.5, y: 0.5 }}
        x={width() / 2}
        y={22}
        eventMode="none"
      />
    </container>
  );
}

function SectionLabel(props: { x?: number; y?: number; text: string }) {
  return (
    <text
      text={props.text.toUpperCase()}
      style={{ fontFamily: FONT_CODE, fontSize: 13, letterSpacing: 1.3, fill: Front.sage }}
      x={props.x ?? 0}
      y={props.y ?? 0}
    />
  );
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** The stress section is the hero: a Deep brine card across the bottom of the view. */
const HERO_Y = 400;
const HERO_PAD = 24;
const HERO_H = VIEW_SIZE_H - HERO_Y;
/** Where the dot field may sit inside the card, under its header. */
const FIELD_TOP = 96;
const STRESS_COLS = 96;
const STRESS_STEP_X = 10;
const STRESS_STEP_Y = 12;
/** Below this the fps read-out says more about the machine than about Solid, so it hides. */
const FPS_SHOWN = 30;

/**
 * The scene's whole display tree, in a `VIEW_SIZE` box with its origin at the top left. Called from
 * `SolidStage.compose()`, an ordinary function call, which is why the JSX-free scene file can reach it.
 */
export function SceneView(state: ViewState) {
  const app = Application.getInstance();
  const [time, setTime] = createSignal(0);

  // One signal write per frame feeds every per-frame binding below.
  useTick((ticker) => setTime((t) => t + ticker.deltaTime / 60));

  return (
    <container>
      <FlexSection />
      <SignalsSection y={state.narrow() ? NARROW_Y.signals : 240} narrow={state.narrow()} />
      <ListSection x={state.narrow() ? 0 : 400} y={state.narrow() ? NARROW_Y.list : 0} showSecret={state.showSecret} />
      <GameObjectSection x={state.narrow() ? 0 : 700} y={state.narrow() ? NARROW_Y.game : 0} />
      <StressSection
        y={state.narrow() ? NARROW_Y.stress : HERO_Y}
        width={state.narrow() ? state.width() : VIEW_SIZE.width}
        narrow={state.narrow()}
        time={time}
        dots={state.dots}
        app={app}
      />
    </container>
  );
}

/** (a) Caper UI primitive laying out JSX children. */
function FlexSection() {
  return (
    <container>
      <SectionLabel text="<flexContainer>, laid out by yoga" />
      <container y={30}>
        <flexContainer gap={10} flexDirection="column" alignItems="flex-start">
          <text text="a Caper UI primitive" style={body(16)} />
          <text text="children are JSX" style={body(16)} />
          <text text="positions come from layout" style={body(16, Front.caper)} />
          <Button label="A flex child" width={160} onTap={() => console.log('[solid-demo] flex child tapped')} />
        </flexContainer>
      </container>
    </container>
  );
}

/** (b) The original signal demo: a counter and a marker derived from it. */
function SignalsSection(props: { y: number; narrow: boolean }) {
  const [count, setCount] = createSignal(0);
  // The marker slides to each new stop instead of teleporting (from further left on a narrow stage).
  const markerX = animated(() => (props.narrow ? 150 : 200) + (count() % 8) * 18);

  return (
    <container y={props.y}>
      <SectionLabel text="signals, no diffing" />
      <Button y={30} label="Tap to count" onTap={() => setCount(count() + 1)} />
      <text text={`count: ${count()}`} style={body(16, Front.caper)} x={200} y={42} />
      <graphics draw={dot(8, Front.caper)} x={markerX()} y={100} />
    </container>
  );
}

/** (b) Insert / remove with `<For>`, and enter / exit with `AnimatedShow` (toggled from the panel). */
function ListSection(props: { x: number; y: number; showSecret: Accessor<boolean> }) {
  const [items, setItems] = createSignal(['capers', 'olives', 'lemons']);

  return (
    <container x={props.x} y={props.y}>
      <SectionLabel text="<For>, insert and remove" />
      <container y={30}>
        <For each={items().slice(-5)}>
          {(item, i) => (
            <container y={i() * 26}>
              <graphics draw={dot(5, Front.caper)} x={7} y={10} />
              <text text={item} style={body(16)} x={22} />
            </container>
          )}
        </For>
        <Button
          y={Math.min(items().length, 5) * 26 + 8}
          width={140}
          label="Add a jar"
          onTap={() => setItems([...items(), `jar ${items().length + 1}`])}
        />
      </container>

      <container y={260}>
        <SectionLabel text="AnimatedShow, enter and exit" />
        {/* The wrapper is positioned here rather than inside, so the card scales
            about its own top-left instead of the section's. */}
        <container y={30}>
          <AnimatedShow when={props.showSecret}>
            <container>
              <graphics draw={card(220, 76)} />
              <text text="On the shelf" style={{ ...body(18, Front.ink), fontWeight: '700' }} x={16} y={14} />
              <text text="stays until the exit ends" style={body(14, Front.ink)} x={16} y={44} />
            </container>
          </AnimatedShow>
        </container>
      </container>
    </container>
  );
}

/** (c) + (d) An imperative game object and a nested `compose()` widget. */
function GameObjectSection(props: { x: number; y: number }) {
  let bar: HealthBar | undefined;

  return (
    <container x={props.x} y={props.y}>
      <SectionLabel text="an existing display class" />
      <text text="imperative update(), mounted by JSX" style={body(14, Front.sage)} y={24} />
      <Orbiter$ x={60} y={120} />
      <graphics draw={dot(2, Front.sage)} x={60} y={120} />

      <container y={240}>
        <SectionLabel text="nested compose()" />
        <HealthBar$ ref={(el: HealthBar) => (bar = el)} y={30} />
        <Button y={70} width={130} label="Damage 15" onTap={() => bar?.damage(15)} />
        <Button x={140} y={70} width={100} label="Heal" onTap={() => bar?.heal(25)} />
      </container>
    </container>
  );
}

/**
 * (e) `count()` per-frame bindings, and the FPS they cost. The count comes from the panel. The hero of
 * the view: the panel's main control drives it. The fps read-out only shows at 30 or more.
 */
function StressSection(props: {
  y: number;
  /** The card's width: the view's, or the narrow column's. */
  width: number;
  narrow: boolean;
  time: () => number;
  dots: Accessor<number>;
  app: ReturnType<typeof Application.getInstance>;
}) {
  const [fps, setFps] = createSignal(0);
  const dots = createMemo(() => range(props.dots()));
  // As many columns as the card has room for: 96 on the wide view.
  const cols = createMemo(() =>
    props.narrow ? Math.floor((props.width - HERO_PAD * 2) / STRESS_STEP_X) + 1 : STRESS_COLS,
  );
  const rows = createMemo(() => Math.ceil(props.dots() / cols()));
  // A narrow card grows to hold every row; the wide one keeps its height.
  const height = createMemo(() =>
    props.narrow ? Math.max(HERO_H, FIELD_TOP + rows() * STRESS_STEP_Y + HERO_PAD) : HERO_H,
  );
  // The field sits in the middle of the space under the header, one row or twenty.
  const fieldY = createMemo(() => FIELD_TOP + Math.max(0, (height() - FIELD_TOP - HERO_PAD - rows() * STRESS_STEP_Y) / 2));

  let sinceSample = 0;
  useTick((ticker) => {
    sinceSample += ticker.deltaMS;
    if (sinceSample < 500) return;
    sinceSample = 0;
    setFps(Math.round(props.app.ticker.FPS));
  });

  return (
    <container y={props.y}>
      <graphics draw={(g: Graphics) => g.clear().roundRect(0, 0, props.width, height(), 10).fill({ color: Front.deepBrine })} />
      {/* Narrow: a transparent block keeps 16px under the card inside the scene's scroll range. */}
      <graphics
        draw={(g: Graphics) => (props.narrow ? g.clear().rect(0, height(), 1, 16).fill({ color: 0, alpha: 0 }) : g.clear())}
      />
      <SectionLabel
        x={HERO_PAD}
        y={HERO_PAD}
        text={props.narrow ? 'one binding per dot' : 'stress, one binding per dot, per frame'}
      />
      <text
        text={`${props.dots()} dots`}
        style={{ fontFamily: FONT_DISPLAY, fontSize: 48, fill: Front.label }}
        x={HERO_PAD}
        y={HERO_PAD + 18}
      />
      <text
        text={`${fps()} fps`}
        visible={fps() >= FPS_SHOWN}
        style={{ fontFamily: FONT_CODE, fontSize: 16, fill: Front.caper }}
        anchor={{ x: 1, y: 0 }}
        x={props.width - HERO_PAD}
        y={HERO_PAD - 2}
      />

      <container x={(props.width - (cols() - 1) * STRESS_STEP_X) / 2} y={fieldY()}>
        <For each={dots()}>
          {(i) => (
            <graphics
              draw={STRESS_DOT}
              x={(i % cols()) * STRESS_STEP_X}
              y={Math.floor(i / cols()) * STRESS_STEP_Y + Math.sin(props.time() * 2 + i * 0.7) * 5}
            />
          )}
        </For>
      </container>
    </container>
  );
}
