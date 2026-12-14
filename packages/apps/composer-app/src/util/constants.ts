//
// Copyright 2023 DXOS.org
//

export const APP_KEY = 'composer.dxos.org';

/** OTEL `service.name`, which is also where the OTEL extension keeps its copy of the opt-out flag. */
export const OBSERVABILITY_SERVICE_NAME = 'composer';

/**
 * IndexedDB database name for the persistent log store.
 * Shared by the main thread and every Composer worker so all logs land in one
 * store and can be exported together.
 */
export const LOG_STORE_DB_NAME = 'composer-logs';

/**
 * Retention cap for the log store, and therefore the size of a feedback log upload: the client
 * trims its export to this, and the Cloudflare worker (`_worker.ts`) enforces the same ceiling.
 * One constant for both so a feedback report carries everything the store kept — a smaller upload
 * limit would discard logs the circular buffer deliberately retained. Passed explicitly to every
 * `IdbLogStore` rather than relying on the package default, so the two cannot drift.
 */
export const LOG_STORE_MAX_BYTES = 50 * 1024 * 1024;

/** Recovery mode entry point (minimal client, export, debug port). */
export const RECOVERY_PATH = '/recovery.html';

/** Domain the production web deployment is served from, distinct from the passkey relying-party id it coincides with. */
export const APP_DOMAIN = 'composer.space';

/** Worker route (`src/functions/_worker.ts`) that stores an uploaded feedback log bundle in R2. */
export const FEEDBACK_LOGS_PATH = '/api/feedback-logs';

/** Origins the bundled desktop app serves its webview from — one permanent port per channel, per `src-tauri/src/channel.rs`. */
export const DESKTOP_ORIGINS: ReadonlySet<string> = new Set(
  [26777, 26778, 26779, 26780].map((port) => `http://localhost:${port}`),
);

/** Origin `tauri dev` serves the app from; any local page can claim it, so production must not trust it. */
export const DEV_SERVER_ORIGIN = 'http://localhost:5173';

/** localStorage key for a boot asset that failed to load; the inline script in `index.html` writes the same literal. */
export const BOOT_ASSET_FAILURE_KEY = 'dxos.composer.boot-asset-failure';

/** sessionStorage key for that script's once-per-session retry guard. */
export const BOOT_ASSET_RETRY_KEY = 'dxos.composer.boot-asset-retry';

/** sessionStorage key guarding the once-per-session reload after a lazy chunk fails to load. */
export const PRELOAD_RETRY_KEY = 'dxos.composer.preload-retry';
