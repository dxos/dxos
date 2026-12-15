//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

import { CallsNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [CallsNamespace.key]: {
        'plugin.name': 'Calls',

        'call-panel.label': 'Active Call',

        'display-name.label': 'Display name',
        'display-name.description': 'Set your display name before joining a meeting.',
        'display-name-input.placeholder': 'Enter your name',
        'set-display-name.label': 'Continue',

        'call-tab.label': 'Call',
        'meeting-status.title': 'Calls',
        'share-meeting-link.label': 'Share meeting',
        'show-webrtc-stats.title': 'WebRTC Stats',

        'self-name.label': '{{name}} (You)',

        'icon-pin.label': 'Pin video',
        'go-to-participant.label': 'Go to',
        'follow-participant.label': 'Follow',
        'icon-unpin.label': 'Unpin video',
        'icon-wave.label': 'Waving',
        'icon-muted.label': 'Muted',
        'icon-silence.label': 'Mute for me',
        'icon-unsilence.label': 'Unmute for me',
        'agent-joining.label': 'Joining…',
        'agent-leaving.label': 'Leaving…',
        'join-call.button': 'Join',
        'leave-call.button': 'Leave',
        'mic-on.button': 'Unmute',
        'mic-off.button': 'Mute',
        'camera-on.button': 'Turn camera on',
        'camera-off.button': 'Turn camera off',
        'camera-off.label': 'Camera off',
        'raise-hand.button': 'Raise hand',
        'lower-hand.button': 'Lower hand',
        'screenshare-on.button': 'Share screen',
        'screenshare-off.button': 'Stop streaming',
      },
    },
  },
] as const satisfies Theme.Resource[];
