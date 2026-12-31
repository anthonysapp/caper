import { gsap } from 'gsap';
import { Signal, type SignalConnection } from '../signals';
import type { Constructor } from '../utils';

/**
 * Extended GSAP animation configuration interface.
 */
export interface GSAPAnimationConfigExtended extends gsap.TweenVars {}

/**
 * Type for GSAP entity.
 */
type GSAPEntity = gsap.core.Tween | gsap.core.Timeline;
/** Stops an animation where it is. Code that waits for it goes on, but its callbacks are not called. */
function release(animation: GSAPEntity): void {
  animation.kill();
  for (const callback of ['onStart', 'onUpdate', 'onRepeat', 'onComplete'] as const) animation.eventCallback(callback, null);
  // Only this makes GSAP settle the promise. A killed animation moves nothing.
  animation.totalProgress(1);
}

/**
 * The part of `app.motion` used here. Importing the plugin's own type would close a circle,
 * and a game with typed entities would then see `Container` as `any`.
 */
type Motion = { reduced: boolean; onChange: Signal<(reduced: boolean) => void> };

interface ShakeConfig {
  always?: boolean;
  duration: number;
  intensity: number;
  times: number;
  x: boolean;
  y: boolean;
}

const defaultShakeConfig: ShakeConfig = {
  x: true,
  y: true,
  intensity: 3,
  duration: 0.05,
  times: 4,
};

/**
 * Interface for animated entities.
 */
export interface IAnimated {
  onAnimationStart: Signal<(entity: GSAPEntity) => void>;
  onAnimationUpdate: Signal<(entity: GSAPEntity) => void>;
  onAnimationComplete: Signal<(entity: GSAPEntity) => void>;

  animate(animationProps: GSAPAnimationConfigExtended, instance?: any): gsap.core.Tween;

  animateFrom(animationProps: GSAPAnimationConfigExtended, instance?: any): gsap.core.Tween;

  animateFromTo(
    fromProps: GSAPAnimationConfigExtended,
    toProps: GSAPAnimationConfigExtended,
    instance?: any,
  ): gsap.core.Tween;

  animateSequence(sequences: GSAPAnimationConfigExtended[], instance?: any): gsap.core.Timeline;

  pauseAnimations(): void;

  resumeAnimations(): void;

  destroyAnimations(): void;

  reverseAnimation(): void;

  isAnimationPlaying(): boolean;

  //utility
  shake(config?: Partial<ShakeConfig>, instance?: any): gsap.core.Tween;

  pulse(config?: { duration?: number; intensity?: number; times?: number; always?: boolean }, instance?: any): gsap.core.Tween;

  bob(config?: { duration?: number; intensity?: number; always?: boolean }, instance?: any): gsap.core.Tween;
}

/**
 * Animated mixin function.
 * @param Base - Base class to extend.
 * @returns Class that extends the base class and implements IAnimated.
 */
export function Animated<TBase extends Constructor>(Base: TBase): TBase & Constructor<IAnimated> {
  return class extends Base implements IAnimated {
    // signals for animation events
    onAnimationStart = new Signal<(entity: GSAPEntity) => void>();
    onAnimationUpdate = new Signal<(entity: GSAPEntity) => void>();
    onAnimationComplete = new Signal<(entity: GSAPEntity) => void>();

    // store active tweens / timelines
    _activeTweens: gsap.core.Tween[] = [];
    _activeTimeline?: gsap.core.Timeline;

    /**
     * Animate method.
     * @param animationProps - Animation properties.
     * @param instance - Instance to animate.
     * @returns GSAP Tween instance.
     */
    public animate(animationProps: GSAPAnimationConfigExtended, instance: any = this) {
      const tween = gsap.to(instance, {
        ...animationProps,
        onStart: () => {
          this._onAnimationStart(tween);
        },
        onUpdate: () => {
          this._onAnimationUpdate(tween);
        },
        onComplete: () => {
          this._onAnimationComplete(tween);
          this._activeTweens = this._activeTweens.filter((t) => t !== tween);
        },
      });
      this._activeTweens.push(tween);
      return tween;
    }

    /**
     * Animate from method.
     * @param animationProps - Animation properties.
     * @param instance - Instance to animate.
     * @returns GSAP Tween instance.
     */
    public animateFrom(animationProps: GSAPAnimationConfigExtended, instance: any = this) {
      const tween = gsap.from(instance, {
        ...animationProps,
        onStart: () => {
          this._onAnimationStart(tween);
        },
        onUpdate: () => {
          this._onAnimationUpdate(tween);
        },
        onComplete: () => {
          this._onAnimationComplete(tween);
          this._activeTweens = this._activeTweens.filter((t) => t !== tween);
        },
      });
      this._activeTweens.push(tween);
      return tween;
    }

    /**
     * Animate sequence method.
     * @param sequences - Array of animation sequences.
     * @param instance - Instance to animate.
     * @returns GSAP Timeline instance.
     */
    public animateSequence(sequences: GSAPAnimationConfigExtended[], instance: any = this): gsap.core.Timeline {
      if (!this._activeTimeline) {
        this._activeTimeline = gsap.timeline({
          onStart: () => this._onAnimationStart(this._activeTimeline),
          onUpdate: () => this._onAnimationUpdate(this._activeTimeline),
          onComplete: () => {
            this._onAnimationComplete(this._activeTimeline);
            this._activeTimeline = undefined;
          },
        });
      }

      sequences.forEach((sequence) => {
        this._activeTimeline?.to(instance, sequence);
      });

      return this._activeTimeline;
    }

    /**
     * Clear animations method.
     */
    public destroyAnimations() {
      const tweens = this._activeTweens;
      const timeline = this._activeTimeline?.clear();
      this._activeTweens = [];
      this._activeTimeline = undefined;
      this._stopFollowingMotion();
      tweens.forEach(release);
      if (timeline) release(timeline);
    }

    /**
     * Pause animations method.
     */
    public pauseAnimations() {
      this._activeTweens.forEach((tween) => tween.pause());
      this._activeTimeline?.pause();
    }

    /**
     * Resume animations method.
     */
    public resumeAnimations() {
      this._activeTweens.forEach((tween) => tween.play());
      this._activeTimeline?.play();
    }

    /**
     * Animate from-to method.
     * @param fromProps - Animation properties for the start state.
     * @param toProps - Animation properties for the end state.
     * @param instance - Instance to animate.
     * @returns GSAP Tween instance.
     */
    public animateFromTo(
      fromProps: GSAPAnimationConfigExtended,
      toProps: GSAPAnimationConfigExtended,
      instance: any = this,
    ) {
      const tween = gsap.fromTo(
        instance,
        {
          ...fromProps,
        },
        {
          ...toProps,
        },
      );
      tween.eventCallback('onStart', () => {
        this._onAnimationStart(tween);
      });
      tween.eventCallback('onUpdate', () => {
        this._onAnimationUpdate(tween);
      });
      tween.eventCallback('onComplete', () => {
        this._onAnimationComplete(tween);
        this._activeTweens = this._activeTweens.filter((t) => t !== tween);
      });

      this._activeTweens.push(tween);
      return tween;
    }

    /**
     * Reverses animations.
     */
    public reverseAnimation(): void {
      this._activeTweens.forEach((tween) => tween.reverse());
      this._activeTimeline?.reverse();
    }

    public isAnimationPlaying(): boolean {
      return (
        this._activeTweens?.some((tween) => !tween.paused()) ||
        (this._activeTimeline && !this._activeTimeline.paused()) ||
        false
      );
    }

    // utility animations
    /** Shakes, pulses and bobs that stop when reduced motion turns on, oldest first. */
    private _decorative: { tween: gsap.core.Tween; instance: any; restore: () => void }[] = [];
    private _motionConnection?: SignalConnection;

    private _utilityTween(
      instance: any,
      vars: gsap.TweenVars,
      restore: () => void,
      always = false,
      target = instance,
    ): gsap.core.Tween {
      const motion = (this as { app?: { motion?: Motion } }).app?.motion;
      if (motion?.reduced && !always) return gsap.to({}, { duration: 0 });
      const forget = () => {
        this._activeTweens = this._activeTweens.filter((item) => item !== tween);
        this._decorative = this._decorative.filter((item) => item.tween !== tween);
        if (this._decorative.length === 0) this._stopFollowingMotion();
      };
      const tween = gsap.to(target, { ...vars, onComplete: forget, onInterrupt: forget, onReverseComplete: forget });
      this._activeTweens.push(tween);
      if (motion && !always) {
        // A game can replace the callbacks above, so also let go of whatever is over by now.
        this._decorative = this._decorative.filter((item) => item.tween.parent);
        this._decorative.push({ tween, instance, restore });
        this._motionConnection ??= motion.onChange.connect((reduced) => {
          if (reduced) this._settleDecorative();
        });
      }
      return tween;
    }

    private _settleDecorative(): void {
      // GSAP lets go of a tween that finished or was killed. Its object may have moved on since.
      // Newest first: a shake that began during another one started from a place that was already off.
      const running = this._decorative.filter(({ tween }) => tween.parent).reverse();
      this._stopFollowingMotion();
      for (const { tween, instance, restore } of running) {
        tween.kill();
        if (!instance.destroyed) restore();
      }
      // A game may be waiting for the end. A killed tween moves nothing when it is finished. A bob has no end.
      for (const { tween } of running) if (tween.repeat() !== -1) tween.totalProgress(1);
    }

    private _stopFollowingMotion(): void {
      this._decorative = [];
      this._motionConnection?.disconnect();
      this._motionConnection = undefined;
    }

    /**
     * Shake animation.
     * @param config - Configuration object.
     * @param instance
     * @returns GSAP Tween instance.
     */
    public shake(config: Partial<ShakeConfig> = {}, instance: any = this): gsap.core.Tween {
      const resolvedConfig = { ...defaultShakeConfig, ...config };
      const obj = { x: instance.x, y: instance.y };
      const origX = obj.x;
      const origY = obj.y;
      const repeat = resolvedConfig.times % 2 === 0 ? resolvedConfig.times + 1 : resolvedConfig.times;

      return this._utilityTween(instance, {
        x: resolvedConfig.x
          ? origX + gsap.utils.random(-Math.max(resolvedConfig.intensity, 2), Math.max(resolvedConfig.intensity, 2))
          : origX,
        y: resolvedConfig.y
          ? origY + gsap.utils.random(-Math.max(resolvedConfig.intensity, 2), Math.max(resolvedConfig.intensity, 2))
          : origY,
        repeat,
        yoyo: true,
        duration: resolvedConfig.duration,
      }, () => { instance.x = origX; instance.y = origY; }, resolvedConfig.always);
    }

    /**
     * Pulse animation.
     * @param config - Configuration object.
     * @param instance
     * @returns GSAP Tween instance.
     */
    public pulse(
      config: {
        duration?: number;
        intensity?: number;
        times?: number;
        always?: boolean;
      } = {},
      instance: any = this,
    ): gsap.core.Tween {
      const { duration = 0.5, intensity = 1.2, times = 1 } = config;
      const repeat = times * 2 - 1;
      const x = instance?.scale.x;
      const y = instance?.scale.y;
      return this._utilityTween(instance, {
        x: intensity,
        y: intensity,
        repeat,
        yoyo: true,
        duration: duration,
      }, () => { instance.scale.x = x; instance.scale.y = y; }, config.always, instance?.scale);
    }

    /**
     * Bob animation.
     * @param config - Configuration object.
     * @param instance
     * @returns GSAP Tween instance.
     */
    public bob(
      config: {
        duration?: number;
        intensity?: number;
        always?: boolean;
      } = {},
      instance: any = this,
    ): gsap.core.Tween {
      const { duration = 0.5, intensity = 10 } = config;
      const y = instance.y;
      return this._utilityTween(instance, {
        y: `-=${intensity}`,
        repeat: -1,
        yoyo: true,
        duration: duration,
      }, () => { instance.y = y; }, config.always);
    }

    /**
     * Private method for handling animation start event.
     * @param animationEntity - Animation entity.
     */
    private _onAnimationStart(animationEntity: GSAPEntity | undefined) {
      this.onAnimationStart.emit(animationEntity as GSAPEntity);
    }

    /**
     * Private method for handling animation update event.
     * @param animationEntity - Animation entity.
     */
    private _onAnimationUpdate(animationEntity: GSAPEntity | undefined) {
      this.onAnimationUpdate.emit(animationEntity as GSAPEntity);
    }

    /**
     * Private method for handling animation complete event.
     * @param animationEntity - Animation entity.
     */
    private _onAnimationComplete(animationEntity: GSAPEntity | undefined) {
      this.onAnimationComplete.emit(animationEntity as GSAPEntity);
    }
  } as unknown as TBase & Constructor<IAnimated>;
}
