//
// Copyright 2026 DXOS.org
//

import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import type * as Theme from '@dxos/react-ui/Theme';

import { CallsNamespace } from './namespace.ts';

export const translations = [
  ...formTranslations,
  {
    'en-US': {
      [CallsNamespace.key]: {
        'plugin.name': 'Calls',

        'call-panel.label': 'Active Call',

        'display-name-dialog.title': 'Set your display name',
        'display-name-dialog.description': 'Other people in the call see this name.',
        'display-name-submit.button': 'Continue',
        'display-name-failed.title': 'Could not save your display name',

        'call-tab.label': 'Call',
        'meeting-status.title': 'Calls',
        'share-meeting-link.label': 'Share meeting',
        'show-webrtc-stats.title': 'WebRTC Stats',

        'join-failed.title': 'Could not join the call',
        'account-required.message': 'Calls need a DXOS account.',
        'open-account.button': 'Open account settings',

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
        'open-call.button': 'Open',
        'invite.button': 'Invite',
        'invite-count.button': 'Invite ({{count}})',
        'invite.title': 'Invite to call',
        'invite-empty.message': 'Nobody else is in this space.',
        'invitee-online.label': 'Online',
        'invitee-offline.label': 'Offline',
        'invitee-invited.label': 'Invited',
        'invitee-joined.label': 'In call',
        'invitee-failed.label': 'Not delivered',
        'incoming-call.title': '{{name}} is calling',
        'call-invitation-live.message': '{{name}} invited you · {{count}} in the call',
        'call-invitation-ended.message': '{{name}} invited you · Call ended',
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
