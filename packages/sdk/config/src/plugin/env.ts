//
// Copyright 2026 DXOS.org
//

/**
 * The `DX_*` variables that DXOS packages and apps read from `runtime.app.env`, and so the only ones a bundle carries
 * unless its {@link ConfigPluginOpts.env} names more. Everyone who loads the app can read them: the keys here are
 * ones a client is meant to hold.
 */
export const PUBLIC_ENV: readonly string[] = [
  'DX_ACCOUNT_URL',
  'DX_AUTH_URL',
  'DX_DEV',
  'DX_DISCORD_SERVICE_URL',
  'DX_ENVIRONMENT',
  'DX_FEEDBACK_LOGS_ENDPOINT',
  'DX_HOST',
  'DX_HUB_URL',
  'DX_IMAGE_SERVICE_URL',
  'DX_IPDATA_API_KEY',
  'DX_MOBILE',
  'DX_OTEL_ENDPOINT',
  'DX_POSTHOG_API_HOST',
  'DX_POSTHOG_API_KEY',
  'DX_PUBLICATIONS_URL',
  'DX_PWA',
  'DX_STRICT',
  'DX_TELEMETRY_TAG',
  'DX_VIEWER_URL',
];

/** The variables of `source` that `names` declares and that are set. */
export const pickEnv = (source: NodeJS.ProcessEnv, names: readonly string[]): Record<string, string> => {
  const picked: Record<string, string> = {};
  for (const name of names) {
    const value = source[name];
    if (value !== undefined) {
      picked[name] = value;
    }
  }
  return picked;
};

/** Names, never values, of the `DX_*` variables in `source` that `names` does not declare. */
export const undeclaredEnv = (source: NodeJS.ProcessEnv, names: readonly string[]): string[] =>
  Object.keys(source)
    .filter((name) => name.startsWith('DX_') && !names.includes(name))
    .sort();
