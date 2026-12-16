//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

// Standalone entrypoint, reached at `@dxos/observability/PostHogNode`: the `posthog-node` transport for a
// host that sends nothing else, such as an EDGE worker. `ObservabilityExtension.PostHog` also reaches
// posthog-js, which such a host would bundle without ever running. Resolved through the condition, so the
// root barrel's browser build gets the stub rather than posthog-node.

export { extensions } from '#posthog-transport';
export type { ExtensionsOptions, NodeOptions } from './extensions/posthog/extension.ts';
