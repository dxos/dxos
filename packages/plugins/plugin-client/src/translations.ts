//
// Copyright 2023 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';
import { translations as shellTranslations } from '@dxos/shell/translations';

import { ClientNamespace } from './namespace.ts';

// TODO(burdon): Disambiguate with sdk/shell
const pluginTranslations = [
  {
    'en-US': {
      [ClientNamespace.key]: {
        'account.label': 'User profile',
        'profile.label': 'Profile',
        'profile.description': 'User profile and account settings.',
        'devices.label': 'Devices',
        'add-device.label': 'Add device',
        'devices-verbose.label': 'Manage devices',
        'add-device.description':
          'Authenticating another device is a two-step process. To get started, create a code using the button below.',
        'devices.description': 'Devices, cloud agents, and account access for this identity.',
        'create-device-invitation.label': 'Create code',
        'qr-code.description':
          'Scan this QR code using the device you want to log in to, or copy the URL and share it with the new device.',
        'contacts.label': 'Contacts',
        'contacts.description': 'People you share at least one space with.',
        'contacts-search.placeholder': 'Search contacts…',
        'contact-picker-add.label': 'Add member',
        'contact-picker-empty.message':
          'You have no contacts yet — people appear here once you share a space with them.',
        'email-invitation.label': 'Invite by email',
        'email-invitation.description':
          'Create a link for one person to join this space as an editor. If they are new to Composer, the link also lets them create an account and uses one of your account invitations.',
        'email-invitation.placeholder': 'Their email address',
        'email-invitation-create.label': 'Create link',
        'email-invitation-remaining.message_zero':
          'You have no account invitations left, so only people who already have an account can use a link.',
        'email-invitation-remaining.message_one': 'You have {{count}} account invitation left.',
        'email-invitation-remaining.message_other': 'You have {{count}} account invitations left.',
        'email-invitation-new.message':
          'Send this link to {{email}}. It lets them create an account and join this space.',
        'email-invitation-existing.message':
          '{{email}} already has an account. Send them this link to join this space.',
        'email-invitation-exhausted.message':
          '{{email}} does not have an account, and you have no account invitations left.',
        'email-invitation-failed.message': 'The link could not be created. Try again in a minute.',
        'email-invitation-leftover.message':
          'The space invitation made for it is still active. You can remove it under Invitations.',
        'role-editor.label': 'Editor',
        'role-viewer.label': 'Viewer',
        'role-admin.label': 'Admin',
        'security.label': 'Security',
        'account-panel.label': 'Account',
        'invitations-panel.label': 'Account invitations',
        'usage-panel.label': 'Usage',
        'usage-section.title': 'Usage',
        'usage-section.description':
          'Rolling-window consumption against your plan limits for edge services such as AI inference.',
        'usage-unavailable.title': 'Usage unavailable',
        'usage-unavailable.description': 'Hub service is not configured, so usage data cannot be loaded.',
        'usage-offline.title': 'Couldn’t load usage',
        'usage-offline.description': 'Reconnect and reopen this panel to refresh usage and limits.',
        'usage-empty.title': 'No usage recorded',
        'usage-empty.description': 'Usage will appear here once you start using metered edge services.',
        'usage-limit.description': '{{used}} of {{limit}} in the last {{window}}',
        'usage-window-hours.label_one': '{{count}} hour',
        'usage-window-hours.label_other': '{{count}} hours',
        'usage-window-days.label_one': '{{count}} day',
        'usage-window-days.label_other': '{{count}} days',
        'usage-window-months.label_one': '{{count}} month',
        'usage-window-months.label_other': '{{count}} months',
        'usage-percent-used.label': '{{percent}}% used',
        'usage-all-models.label': 'All models',
        'usage-unlimited.label': 'Unlimited',
        'usage-unlimited.description': '{{used}} used in the last {{window}}',
        'usage-last-updated.label': 'Last updated {{time}}',
        'usage-refresh.label': 'Refresh',
        'usage-raw-json.label': 'Raw JSON',
        'account-section.title': 'Account',
        'account-section.description':
          'Your identity on this device is bound to a DXOS account that gates access to edge services like sync, agents, and AI.',
        'invitations-section.title': 'Account invitations',
        'invitations-section.description':
          'Share an invitation with someone you’d like to bring onto DXOS. Each code grants one-time access to create an account.',
        'no-edge-access.title': 'No edge access',
        'no-edge-access.description':
          'This identity is not bound to a DXOS account, so features that depend on edge services will not work. Request access below to be notified when an invitation is available.',
        'access-request-email.placeholder': 'you@example.com',
        'access-request-submitted.message': 'Thanks — we’ll be in touch.',
        'request-access.label': 'Request access',
        'request-access.description': 'Enter your email and we’ll add you to the waiting list.',
        'account-offline.title': 'Couldn’t reach the server',
        'account-offline.description':
          'Account information could not be refreshed. Reconnect to update; cached values are shown until then.',
        'email.label': 'Email',
        'resend-verification.label': 'Resend verification email',
        'verification-sent.message': 'Verification email sent.',
        'verification-cooldown.message': 'Please wait {{seconds}}s before resending.',
        'verification-failed.message': 'Could not send verification email.',
        'account-page-section.title': 'Account page',
        'account-page-section.description':
          'Operations that need proof you are present, rather than just a signed-in device: revoking a passkey, changing the registered email, and deleting the account. You will be asked for a passkey to sign in.',
        'open-account-page.label': 'Open account page',
        'open-account-page.description': 'Opens in a new tab.',
        'delete-account.label': 'Delete account',
        'delete-account.description':
          'Permanently delete your account and all associated data. This will sign you out of this device.',
        'generate-invitation.label': 'Generate invitation',
        'generate-invitation.description_zero': 'You have no invitations left to generate.',
        'generate-invitation.description_one': 'You have {{count}} invitation left to generate.',
        'generate-invitation.description_other': 'You have {{count}} invitations left to generate.',
        'available-invitations.title': 'Available invitations',
        'redeemed-invitations.title': 'Redeemed invitations',
        'logout.description':
          'Logging out erases all data on this device. Anything that has not synced to another device or to the cloud will be lost.',
        'join-new-identity.description': 'Erase this device and join an existing identity with a QR code or URL.',
        'recover-identity.description': 'Erase this device and log in with a passkey or recovery code.',
        'logout-section.title': 'Danger Zone',
        'identity-test-section.title': 'Testing',
        'identity-test-section.description':
          'Enabled for testing. These switch this device to a different identity, erasing all data on it first.',
        'display-name.label': 'Display name',
        'display-name.description': 'Your name as it appears in the app.',
        'display-name-input.placeholder': 'Enter a name',
        'icon.label': 'Avatar',
        'icon.description': 'The emoji used to represent the user.',
        'hue.label': 'Color',
        'hue.description':
          'The color used to represent you in the app, including as your avatar’s background, your cursor as it appears to others, and the messages you send in group threads.',
        'did.label': 'DID',
        'did.description': 'Your unique ID.',
        'identity-controls.label': 'Identity controls',
        'migrate-identity-root.title': 'Credential storage',
        'migrate-identity-root.description':
          'Move your identity’s device credentials off the legacy hypercore feed onto an Automerge document. EDGE performs the migration; your other devices adopt it when they next open.',
        'migrate-identity-root.label': 'Migrate',
        'migrate-identity-root.pending.label': 'Migrating…',
        'migrate-identity-root.migrated.label': 'Migrated',
        'migrate-identity-root-failed.message': 'Identity migration failed.',
        'open-user-account.label': 'Open user account',
        'manage-credentials-dialog.title': 'Manage Account Recovery',
        'credentials-list.label': 'Recovery credentials',
        'recovery-kind-passkey.label': 'Passkey',
        'recovery-kind-recovery-code.label': 'Recovery code',
        'recovery-kind-oauth.label': 'Linked account',
        'recovery-kind-unknown.label': 'Recovery credential',
        'revoke-credential.label': 'Revoke',
        'revoke-failed.message': 'Could not revoke that credential. Reconnect and try again.',
        'revoke-credential-confirm.message':
          'Revoke this credential?\n\nIt will no longer be accepted for recovering your account, and this cannot be undone.\n\nThe passkey itself is not deleted — it stays in your password manager or on your device until you remove it there too.',
        'last-credential.message':
          'This is your only way back into your account, so it cannot be revoked. Add another passkey first, then revoke this one.',
        'manage-passkeys.label': 'Manage passkeys',
        'manage-passkeys.description':
          'Opens your account page, which shows when each passkey was last used and asks for a passkey to confirm before revoking. Revoking here or there only stops the server accepting the passkey — it stays in your password manager or on your device until you delete it there too.',
        'no-credentials.title': 'WARNING: There is currently no way to recover your account.',
        'no-credentials.message': 'Create a recovery credential above to secure your account.',
        'recovery-setup-dialog.title': 'Account Security',
        'recovery-setup-dialog.description':
          'In order to maintain access to your account you need to register a recovery credential. Passkeys are the recommended way to do this, they can be stored in your browser or in a password manager.',
        'create-passkey.label': 'Create Passkey',
        // TODO(wittjosiah): At link to user-focused passkey information.
        //   Something like https://www.tomsguide.com/news/what-are-passkeys.
        'create-passkey.description':
          'A passkey is a secure and easy to use credential that can be used to recover your account.',
        'create-passkey-failed.message':
          'The passkey could not be created. Try again, or create a recovery code instead.',
        'create-recovery-code.label': 'Create Recovery Code',
        'create-recovery-code.description': 'A recovery code is 12 word phrase representing a private key.',
        'recovery-code-dialog.title': 'Recovery Code',
        'recovery-code-dialog.description':
          'This is your identity recovery code, store it in a safe place. You can use it to recover your identity if you ever lose access to your devices.',
        'recovery-code-dialog-warning-1.message': 'NOTE: This code will not be displayed again.',
        'recovery-code-dialog-warning-2.message':
          'It is your private key for recovering DXOS data. Anyone with this key will be able to gain access to your account.',
        'recovery-code-confirmation.label': 'Please confirm you have saved the code.',
        'continue.label': 'Continue',
        'auth-code.message': 'Authorization code',
        'auth-other-device-emoji.message': 'Authorization icon',
        'cancel.label': 'Cancel',
        'join-new-identity.label': 'Join an existing identity',
        'qr.label': 'QR Code',
        'recover-identity.label': 'Use a recovery code',
        'logout.label': 'Log out',
        'cli-login-dialog.title': 'Connect the dx CLI',
        'cli-login-dialog.description':
          'A dx command-line client on this computer is asking to join your identity as a new device, with full access to your spaces. Approve only if you just ran `dx account login` yourself.',
        'cli-login-no-identity.message': 'Create or sign in to an identity first, then run the dx login command again.',
        'cli-login-code.label': 'Approve only if your terminal shows this code:',
        'cli-login-authorize.label': 'Authorize',
        'cli-login-deny.label': 'Deny',
        'cli-login-done.label': 'Done',
        'cli-login-cancel.label': 'Cancel',
        'cli-login-sending.message': 'Creating a device invitation…',
        'cli-login-waiting.message': 'Invitation sent. Waiting for the CLI to join — keep this tab open.',
        'cli-login-success.message': 'The CLI joined your identity. You can return to your terminal.',
        'cli-login-cancelled.message': 'The invitation was cancelled.',
        'cli-login-error.message': 'Could not connect the CLI: {{error}}',
        'navigation-failed-toast.title': 'Link could not be processed',
        'navigation-failed-toast.description': 'Something went wrong while handling this link. Please try again.',
      },
    },
  },
] as const satisfies Theme.Resource[];

export const translations: Theme.Resource[] = [...pluginTranslations, ...shellTranslations];
