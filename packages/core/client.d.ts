/**
 * Ambient types for caper app projects. Add "@caperjs/core/client" to the
 * "types" array of your tsconfig.
 */
/// <reference types="vite-plugin-pwa/client" />

declare module 'caper-runtime';
declare const __CAPER_APP_NAME: string;
declare const __CAPER_APP_VERSION: string;
