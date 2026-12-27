//
// Copyright 2026 DXOS.org
//

import { defineConfig } from '../../../vite.base.config.ts';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    components: 'src/components/index.ts',
    containers: 'src/containers/index.ts',
    operations: 'src/operations/index.ts',
    skills: 'src/skills/index.ts',
    ArchitectureSpace: 'src/samples/architecture/ArchitectureSpace.ts',
    AvailabilityPollSpace: 'src/samples/availability-poll/AvailabilityPollSpace.ts',
    DemoSpace: 'src/samples/demo/DemoSpace.ts',
    FollowUpsSpace: 'src/samples/follow-ups/FollowUpsSpace.ts',
    FieldstoneSpace: 'src/samples/fieldstone/FieldstoneSpace.ts',
    IncidentSpace: 'src/samples/incident/IncidentSpace.ts',
    PresenterSpace: 'src/samples/presenter/PresenterSpace.ts',
    PipelineSpace: 'src/samples/crm/PipelineSpace.ts',
    ReviewSpace: 'src/samples/review/ReviewSpace.ts',
    RideCheckSpace: 'src/samples/ride-check/RideCheckSpace.ts',
    StockfishSpace: 'src/samples/stockfish/StockfishSpace.ts',
    TidepoolSpace: 'src/samples/tidepool/TidepoolSpace.ts',
    TimelineSpace: 'src/samples/timeline/TimelineSpace.ts',
    TriageSpace: 'src/samples/triage/TriageSpace.ts',
    WeatherSpace: 'src/samples/weather/WeatherSpace.ts',
    WorkerSpace: 'src/samples/worker/WorkerSpace.ts',
    translations: 'src/translations.ts',
    Debug: 'src/types/Debug.ts',
    DebugEvents: 'src/types/DebugEvents.ts',
    DebugNodes: 'src/types/DebugNodes.ts',
    DebugOperation: 'src/types/DebugOperation.ts',
    DebugSurface: 'src/types/DebugSurface.ts',
    Settings: 'src/types/Settings.ts',
    types: 'src/types/index.ts',
  },
  jsx: 'react',
  test: {
    node: true,
    // The space-template stories boot the plugin stack, a client, an identity and a space, then write
    // a whole themed world into it — past the 15s storybook default, which caps the story's own
    // `waitFor` budgets and fails the test before they can resolve.
    storybook: { timeout: 120_000 },
  },
});
