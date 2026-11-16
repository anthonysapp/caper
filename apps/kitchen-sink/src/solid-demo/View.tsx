import { Front } from '@/theme';
import { FONT_BODY, FONT_CODE } from '@/utils/Constants';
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
const STRESS_DOT = dot(2.5, Front.caper);

/** Existing display classes, lifted into JSX with no wrapper component of their own. */
const Orbiter$ = asComponent(Orbiter);
const HealthBar$ = asComponent(HealthBar);

/** The design box the view is laid out in; the scene scales it to fit the stage. */
export const VIEW_SIZE = { width: 1000, height: 780 };

/** State the scene's panel controls write; the view only reads it. */
export interface ViewState {
  dots: Accessor<number>;
  showSecret: Accessor<boolean>;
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

const STRESS_COLS = 100;
const STRESS_STEP_X = 10;
const STRESS_STEP_Y = 13;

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
      <SignalsSection />
      <ListSection x={400} showSecret={state.showSecret} />
      <GameObjectSection x={700} />
      <StressSection y={470} time={time} dots={state.dots} app={app} />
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
function SignalsSection() {
  const [count, setCount] = createSignal(0);
  // The marker slides to each new stop instead of teleporting.
  const markerX = animated(() => 200 + (count() % 8) * 18);

  return (
    <container y={240}>
      <SectionLabel text="signals, no diffing" />
      <Button y={30} label="Tap to count" onTap={() => setCount(count() + 1)} />
      <text text={`count: ${count()}`} style={body(16, Front.caper)} x={200} y={42} />
      <graphics draw={dot(8, Front.caper)} x={markerX()} y={100} />
    </container>
  );
}

/** (b) Insert / remove with `<For>`, and enter / exit with `AnimatedShow` (toggled from the panel). */
function ListSection(props: { x: number; showSecret: Accessor<boolean> }) {
  const [items, setItems] = createSignal(['capers', 'olives', 'lemons']);

  return (
    <container x={props.x}>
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
function GameObjectSection(props: { x: number }) {
  let bar: HealthBar | undefined;

  return (
    <container x={props.x}>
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

/** (e) `count()` per-frame bindings, and the FPS they cost. The count comes from the panel. */
function StressSection(props: {
  y: number;
  time: () => number;
  dots: Accessor<number>;
  app: ReturnType<typeof Application.getInstance>;
}) {
  const [fps, setFps] = createSignal(0);
  const dots = createMemo(() => range(props.dots()));

  let sinceSample = 0;
  useTick((ticker) => {
    sinceSample += ticker.deltaMS;
    if (sinceSample < 500) return;
    sinceSample = 0;
    setFps(Math.round(props.app.ticker.FPS));
  });

  return (
    <container y={props.y}>
      <SectionLabel text="stress, one binding per dot, per frame" />
      <text text={`${props.dots()} dots, ${fps()} fps`} style={body(16, Front.caper)} x={480} y={-2} />

      <container y={40}>
        <For each={dots()}>
          {(i) => (
            <graphics
              draw={STRESS_DOT}
              x={(i % STRESS_COLS) * STRESS_STEP_X}
              y={Math.floor(i / STRESS_COLS) * STRESS_STEP_Y + Math.sin(props.time() * 2 + i * 0.7) * 5}
            />
          )}
        </For>
      </container>
    </container>
  );
}
