/**
 * Zod schema for `caper.config.ts`, strict by design: an unknown key is almost
 * always a typo or a stale option, and failing loudly beats silently ignoring it.
 */
import { z } from 'zod';

export const pluginConfigSchema = z.union([
  z.string(),
  z.tuple([
    z.string(),
    z
      .object({
        autoLoad: z.boolean().optional(),
        options: z.any().optional(),
      })
      .loose(),
  ]),
]);

const ORIENTATION_LOCK_MESSAGE = "orientation must be 'portrait', 'landscape', or { lock: 'portrait' | 'landscape', overlay? }";

const orientationLockSchema = z.enum(['portrait', 'landscape'], { error: ORIENTATION_LOCK_MESSAGE });

const orientationObjectSchema = z.strictObject(
  {
    lock: z.enum(['portrait', 'landscape'], {
      error: (issue) =>
        issue.input === undefined
          ? "orientation.lock is required: 'portrait' or 'landscape'"
          : "orientation.lock must be 'portrait' or 'landscape'",
    }),
    overlay: z
      .union(
        [
          z.literal(false),
          z.strictObject({
            text: z.string().optional(),
            background: z.string().optional(),
            color: z.string().optional(),
            fontFamily: z.string().optional(),
            className: z.string().optional(),
            element: z.function().optional(),
          }),
        ],
        {
          error:
            'orientation.overlay must be false or an object of text, background, color, fontFamily, className (strings) and element (a function)',
        },
      )
      .optional(),
  },
  { error: (issue) => (issue.code === 'unrecognized_keys' ? `orientation only takes lock and overlay (got ${issue.keys.join(', ')})` : undefined) },
);

/**
 * `orientation` is a string shorthand or `{ lock, overlay? }`. Validated by
 * picking the branch from the value's type rather than with a `z.union`, whose
 * single "Invalid input" would hide the object branch's precise messages.
 */
const orientationSchema = z.any().superRefine((value, ctx) => {
  const schema = value !== null && typeof value === 'object' ? orientationObjectSchema : orientationLockSchema;
  const result = schema.safeParse(value);
  if (result.success) return;
  for (const issue of result.error.issues) {
    ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path });
  }
});

export const caperConfigSchema = z
  .object({
    id: z.string().min(1).optional(),
    application: z.any().optional(),
    defaultScene: z.string().min(1).optional(),
    defaultSceneLoadMethod: z.string().optional(),
    plugins: z.array(pluginConfigSchema).optional(),
    scenes: z.any().optional(),
    assets: z
      .object({
        manifest: z.any().optional(),
        preload: z
          .object({
            bundles: z.array(z.string()).optional(),
          })
          .loose()
          .optional(),
        background: z
          .object({
            bundles: z.array(z.string()).optional(),
          })
          .loose()
          .optional(),
      })
      .loose()
      .optional(),
    useStore: z.boolean().optional(),
    useSpine: z.boolean().optional(),
    // Removed. Listed so an upgrading game is told what to do.
    useLayout: z.undefined({ error: 'Layout is always on now. Delete this line.' }).optional(),
    useVoiceover: z.boolean().optional(),
    useHash: z.boolean().optional(),
    // Build-time only — read by readCaperBuildFlags(), no runtime effect.
    useWasm: z.boolean().optional(),
    // `'portrait' | 'landscape' | { lock, overlay? }`. Read by the native CLI
    // (`caper native init|android`), the PWA manifest default, and at runtime by
    // the `orientation` plugin.
    orientation: orientationSchema.optional(),
    showStats: z.boolean().optional(),
    showSceneDebugMenu: z.boolean().optional(),
    resizeToContainer: z.boolean().optional(),
    logger: z.string().optional(),
    sceneGroupOrder: z.array(z.string()).optional(),
  })
  .loose();

/**
 * Evaluate the user's `caper.config.ts` through Vite's own module
 * graph and validate the default export. Dev-only — requires a live
 * `server` (i.e. `vite dev`). Returns `true` on success.
 */
