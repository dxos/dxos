//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    'index': 'src/index.ts',
    // Kept off the root barrel, unlike the namespaces below: the parent branch's boot still
    // imports that barrel, and the boot set is the parse graph, so the AI sink would ride along.
    'ai/AiObservability': 'src/ai/AiObservability.ts',
    'Observability': 'src/Observability.ts',
    'ObservabilityExtension': 'src/ObservabilityExtension.ts',
    'PostHogNode': 'src/PostHogNode.ts',
    // Leaves the posthog-node transport shares with the extensions barrel. As entries they keep chunks of
    // their own; otherwise the bundler folds them into the barrel's chunk, and a worker importing
    // `PostHogNode` loads the barrel and every exporter it reaches.
    'cli-observability-secrets': 'src/cli-observability-secrets.json',
    'mcp-client': 'src/mcp-client.ts',
    'version': 'src/version.ts',
    'providers/ObservabilityClientProvider': 'src/providers/ObservabilityClientProvider.ts',
    'providers/ObservabilityProvider': 'src/providers/ObservabilityProvider.ts',
    'extensions/otel/OtelLogSink': 'src/extensions/otel/OtelLogSink.ts',
    'extensions/otel/OtelMetricsSink': 'src/extensions/otel/OtelMetricsSink.ts',
    'extensions/otel/OtelProxy': 'src/extensions/otel/OtelProxy.ts',
    'extensions/otel/OtelSpanSink': 'src/extensions/otel/OtelSpanSink.ts',
  },
  test: { node: true },
});
