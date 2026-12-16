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
    translations: 'src/translations.ts',
    ExtractionRoutine: 'src/extraction/ExtractionRoutine.ts',
    Meeting: 'src/types/Meeting.ts',
    MeetingActivity: 'src/types/MeetingActivity.ts',
    MeetingCapabilities: 'src/types/MeetingCapabilities.ts',
    MeetingEvents: 'src/types/MeetingEvents.ts',
    MeetingOperation: 'src/types/MeetingOperation.ts',
    MeetingSession: 'src/process/MeetingSession.ts',
    MeetingParticipantProcess: 'src/process/MeetingParticipantProcess.ts',
    MeetingView: 'src/types/MeetingView.ts',
    ParticipantControl: 'src/process/ParticipantControl.ts',
    Settings: 'src/types/Settings.ts',
    types: 'src/types/index.ts',
  },
  jsx: 'react',
  test: { node: true, storybook: true },
});
