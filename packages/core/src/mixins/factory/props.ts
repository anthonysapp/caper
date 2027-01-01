import type { LayoutOptions, NumberValue } from '@pixi/layout';
import {
  AnimatedSpriteOptions,
  CanvasTextOptions,
  ContainerOptions,
  FillInput,
  GraphicsContext,
  GraphicsOptions,
  HTMLTextOptions,
  HTMLTextStyleOptions,
  Rectangle,
  SpriteOptions,
  StrokeStyle,
  TextOptions,
  TextStyleOptions,
  TilingSpriteOptions,
  ViewContainerOptions,
} from 'pixi.js';
import type { ContainerConfig } from '../../display/Container';
import type { ParticleContainerConfig } from '../../display/ParticleContainer';
import type { ButtonConfig } from '../../ui/Button';
import type { AlignItems, FlexContainerConfig, FlexDirection, FlexWrap, JustifyContent, SizeNumber } from '../../ui/FlexContainer';
import type { ScrollBoxConfig } from '../../ui/ScrollBox';
import type { UICanvasProps } from '../../ui/UICanvas';
import type {
  BitmapFontFamilyAsset,
  FontFamilyAsset,
  PointLike,
  SpineAsset,
  SpritesheetAsset,
  TextureAsset,
  WithRequiredProps,
} from '../../utils';

/**
 * What Pixi lets you set on any display object. `children` and `parent` are left out because the factory
 * parents for you, `setMask` and `cacheAsTexture` because they are methods: call them on the object.
 */
export interface AbstractProps
  extends Omit<
    ContainerOptions,
    'children' | 'parent' | 'setMask' | 'cacheAsTexture' | keyof PositionProps | keyof ScaleProps | keyof PivotProps | keyof VisibilityProps | keyof LayoutProps
  > {
  filterArea?: Rectangle;
}

export interface TextureProps {
  asset: TextureAsset;
  sheet: SpritesheetAsset;
}

export interface PositionProps {
  x: number;
  y: number;
  position: PointLike;
}

export interface ScaleProps {
  scaleX: number;
  scaleY: number;
  scale: PointLike;
}

export interface PivotProps {
  pivot: PointLike;
}

export interface VisibilityProps {
  alpha: number;
  visible: boolean;
}

export interface LayoutProps {
  layout?: Omit<LayoutOptions, 'target'> | null | boolean;
}

export interface ExistingProps extends AbstractProps, PositionProps, ScaleProps, PivotProps, VisibilityProps, LayoutProps {}

/**
 * Layout-ish props the `this.add.entity(id, props)` factory applies after
 * construction — intentionally narrow
 * so TypeScript can still narrow entity-specific props at the call site.
 */
export interface EntityFactoryProps
  extends Partial<PositionProps>,
    Partial<ScaleProps>,
    Partial<PivotProps>,
    Partial<VisibilityProps> {}

export interface GraphicsProps
  extends AbstractProps,
    Omit<GraphicsOptions, keyof ContainerOptions>,
    PositionProps,
    ScaleProps,
    PivotProps,
    VisibilityProps,
    LayoutProps {
  fillStyle: FillInput;
  strokeStyle: StrokeStyle;
}

export interface SvgProps extends GraphicsProps {
  ctx: string | GraphicsContext;
}

export interface SpriteProps
  extends AbstractProps,
    Omit<SpriteOptions, keyof ContainerOptions | 'anchor'>,
    TextureProps,
    ScaleProps,
    PositionProps,
    PivotProps,
    VisibilityProps,
    LayoutProps {
  anchor: PointLike;
}

export interface TilingSpriteProps
  extends SpriteProps,
    Omit<
      TilingSpriteOptions,
      | keyof SpriteOptions
      | 'anchor'
      | 'tilePosition'
      | 'tileScale'
      | 'tileRotation'
      | 'width'
      | 'height'
      | 'applyAnchorToTexture'
      | 'roundPixels'
    > {
  tilePosition?: PointLike;
  /**
   * Scaling of the image that is being tiled.
   * @default {x: 1, y: 1}
   */
  tileScale?: PointLike;
  /**
   * The rotation of the image that is being tiled.
   * @default 0
   */
  tileRotation?: number;
  /**
   * The texture to use for the sprite.
   * @default Texture.WHITE
   */
  /**
   * The width of the tiling sprite. #
   * @default 256
   */
  width?: number;
  /**
   * The height of the tiling sprite.
   * @default 256
   */
  height?: number;
  /**
   * @default false
   */
  applyAnchorToTexture?: boolean;
  /** Whether or not to round the x/y position. */
  roundPixels?: boolean;
}

export interface AnimatedSpriteAnimationProps {
  texturePrefix: string;
  sheet: SpritesheetAsset;
  startIndex: number;
  numFrames: number;
  zeroPad: number;
  autoUpdate: boolean;
  updateAnchor: boolean;
  loop: boolean;
  animationSpeed: number;
}

export interface AnimatedSpriteProps
  extends AbstractProps,
    Omit<
      AnimatedSpriteOptions,
      | keyof ContainerOptions
      | 'anchor'
      | 'autoUpdate'
      | 'autoPlay'
      | 'animationSpeed'
      // Caper sets these itself: frames come from `animations`, and each callback has a signal (`onAnimationLoop`, ...).
      | 'textures'
      | 'onComplete'
      | 'onLoop'
      | 'onFrameChange'
    >,
    ScaleProps,
    PositionProps,
    PivotProps,
    VisibilityProps,
    LayoutProps {
  sheet: SpritesheetAsset;
  texturePrefix: string;
  zeroPad: number;
  animations: { [animationName: string]: Partial<AnimatedSpriteAnimationProps> };
  autoPlay: boolean;
  autoUpdate: boolean;
  reversible: boolean;
  animationSpeed: number;
  startIndex: number;
  animation: string;
  loop: boolean;
  updateAnchor: boolean;
  anchor: PointLike;
  paused: boolean;
  speed: number;
  currentFrame: number;
}

export type TextStyle = Partial<Omit<TextStyleOptions, 'fontFamily'> & { fontFamily: FontFamilyAsset }>;

export interface TextProps
  extends AbstractProps,
    Omit<CanvasTextOptions, keyof ContainerOptions | 'text' | 'anchor' | 'resolution' | 'roundPixels' | 'style'>,
    PositionProps,
    ScaleProps,
    VisibilityProps,
    LayoutProps,
    PivotProps {
  text: string;
  anchor: PointLike;
  resolution: number;
  roundPixels: boolean;
  style: TextStyle;
}

/** No `resolution` or texture options: a bitmap font brings its own. */
export interface BitmapTextProps extends Omit<TextProps, 'resolution' | 'textureStyle' | 'autoGenerateMipmaps'> {
  text: string;
  anchor: PointLike;
  roundPixels: boolean;
  style: Partial<Omit<TextStyleOptions, 'fontFamily'> & { fontFamily: BitmapFontFamilyAsset }>;
}

export interface HTMLTextProps extends TextProps, Omit<HTMLTextOptions, keyof TextOptions | 'style'> {
  text: string;
  anchor: PointLike;
  resolution: number;
  roundPixels: boolean;
  style: Partial<Omit<HTMLTextStyleOptions, 'fontFamily'> & { fontFamily: FontFamilyAsset }>;
}

export interface OmittedTextProps extends AbstractProps, PositionProps, ScaleProps, VisibilityProps, PivotProps {}

export const TextPropsKeys: (keyof TextProps)[] = ['text', 'anchor', 'roundPixels', 'style', 'pivot'];

export interface ContainerProps
  extends AbstractProps,
    PositionProps,
    ScaleProps,
    PivotProps,
    VisibilityProps,
    LayoutProps,
    ContainerConfig {
  animationContext: string;
}

export interface ParticleContainerProps
  extends AbstractProps,
    Omit<ParticleContainerConfig, keyof ContainerOptions>,
    PositionProps,
    ScaleProps,
    PivotProps,
    VisibilityProps,
    LayoutProps {}

/** Every option of `container` except the ones only Caper's own `Container` reads. */
type PlainContainerProps = Omit<ContainerProps, keyof ContainerConfig | 'animationContext'>;

export interface FlexContainerProps extends PlainContainerProps, FlexContainerConfig {
  gap: number;
  flexWrap: FlexWrap;
  flexDirection: FlexDirection;
  alignItems: AlignItems;
  justifyContent: JustifyContent;
  size: { width: SizeNumber; height: SizeNumber } | [SizeNumber, SizeNumber] | SizeNumber;
  layoutWidth: SizeNumber;
  layoutHeight: SizeNumber;
  padding: NumberValue;
  paddingTop: NumberValue;
  paddingRight: NumberValue;
  paddingBottom: NumberValue;
  paddingLeft: NumberValue;
  margin: NumberValue;
  marginTop: NumberValue;
  marginRight: NumberValue;
  marginBottom: NumberValue;
  marginLeft: NumberValue;
}

export type ScrollBoxProps = Partial<PlainContainerProps> & ScrollBoxConfig;

export interface UICanvasFactoryProps extends PlainContainerProps, UICanvasProps {}

// spine
interface _SpineProps extends AbstractProps, ScaleProps, PositionProps, PivotProps, VisibilityProps, LayoutProps {
  data: SpineAsset;
  autoUpdate: boolean;
  animationName: string;
  trackIndex: number;
  loop: boolean;
}

export interface SpineProps extends _SpineProps, Omit<ViewContainerOptions, keyof ContainerOptions> {
  roundPixels: boolean;
}

export interface SpineAnimationProps extends _SpineProps {
  paused: boolean;
}

interface _ButtonProps
  extends Omit<AbstractProps, 'cursor'>,
    ScaleProps,
    PositionProps,
    PivotProps,
    VisibilityProps,
    ButtonConfig,
    LayoutProps {}

export type ButtonProps = WithRequiredProps<_ButtonProps, 'textures'>;
