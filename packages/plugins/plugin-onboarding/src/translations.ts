//
// Copyright 2024 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

import { OnboardingNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [OnboardingNamespace.key]: {
        'login.title': 'Request access or login',
        'existing-identity.title': 'Sign up to access your account',
        'beta.description': 'Enter your email to request early access to Composer.',

        'check-email.title': 'Please check your email',
        'check-email.description':
          "A login link has been sent to your inbox. If it doesn't arrive in the next three minutes please check your spam folder.",
        'request-access-email.description':
          "A confirmation link has been sent to your inbox. If it doesn't arrive in the next three minutes please check your spam folder.",
        'email-error.message': 'Failed to send verification email.',
        'account-exists-error.message': 'That email already has an account. Log in instead.',
        'account-exists-no-login-error.message': 'That email already has an account. Try a different address.',
        'email-check-unavailable-error.message': "Couldn't check that email just now. Please try again in a moment.",
        'signup-error.message': "Couldn't create your account just now. Please try again.",
        'invitation-invalid-error.message':
          'This invitation has already been used or is no longer valid. Ask the person who sent it for a new one.',
        'log-in-instead-link.label': 'Log in with this email',
        'oauth-error.message': 'Could not connect to that account. Please try again.',

        'email-input.label': 'Email',
        'email-input.placeholder': 'Your email',
        'signup-button.label': 'Continue',
        'continue-button.label': 'Continue',
        'send-link-button.label': 'Send link',
        'waitlist-submit-button.label': 'Join the list',

        'login-tab.label': 'Log In',
        'signup-tab.label': 'Sign Up',
        'welcome-back.title': 'Welcome back!',
        'sign-in-with-passkey-button.label': 'Log in with passkey',
        'passkey-pending.label': 'Waiting for passkey…',
        'oauth-pending.label': 'Authorizing…',
        'passkey-dismissed-error.message':
          'No passkey was used. The prompt was dismissed, or this device has no passkey for Composer.',
        'passkey-rejected-error.message':
          "That passkey isn't linked to an account. Try another passkey, or log in with email or another device.",
        'passkey-failed-error.message': 'Passkey login failed. Please try again or use another way to log in.',
        'passkey-rejected-passkey-only-error.message': "That passkey isn't linked to an account. Try another passkey.",
        'passkey-failed-passkey-only-error.message': 'Passkey login failed. Please try again.',
        'login-unavailable.message': "Passkey login isn't available on this device.",
        'more-ways-to-sign-in.label': 'More ways to log in',
        'login-passkey.label': 'Passkey',
        'login-passkey.description': 'The simplest way to access your data on new devices.',
        'login-email.label': 'Email',
        'login-email.description': "We'll send a login link.",
        'login-device.label': 'From another device',
        'login-device.description': 'Scan a QR code from a logged-in device.',
        'login-recovery.label': 'Recovery code',
        'login-recovery.description': 'Use a paper key to recover your identity.',
        'login-atmosphere.label': 'Atmosphere account',
        'login-atmosphere.description': 'Connect with your Atmosphere identity.',
        'sign-in-with-email.title': 'Log in with email',
        'sign-in-with-email.description': "We'll send you a login link.",
        'get-an-invite.label': 'New here? Get an invite',

        'signup-code.title': 'Enter your invitation code',
        'signup-code.description': "Enter the code you were given. We'll verify it before continuing.",
        'signup-auth.title': 'Set up your account',
        'signup-auth.description': "Enter your email so we can confirm it later. You'll be admitted right away.",
        'signup-invitation.title': "You're invited to a space",
        'signup-invitation.description': 'Confirm your email to create your account and join. You can change it first.',
        'skip-account-link.label': 'Continue without an account',
        'no-invitation-code-link.label': "Don't have a code? Join the waiting list",
        'have-invitation-code-link.label': 'Have an invitation code? Enter it here',
        'use-different-code-link.label': 'Use a different invitation code',
        'or-divider.label': 'or',
        'atmosphere-account-button.label': 'Or use your Atmosphere account.',
        'atmosphere-handle-input.placeholder': 'you.bsky.social',
        'invitation-code-format-error.message': 'Codes use A–Z, 0–9 and dashes (e.g. XK4F-9P2A or SF-MEETUP-7K2Q).',
        'invitation-code-invalid-error.message': "That code isn't valid. Check it for typos or request a new one.",

        'waitlist.title': 'Join the waiting list',
        'waitlist.description': "We'll let you know as soon as access opens up.",
        'waitlist-submitted.title': "You're on the list",
        'waitlist-submitted.description': "Thanks — we'll be in touch when an invitation is available.",

        'redeem-passkey-button.label': 'Continue with a passkey',
        'redeem-passkey-button.description': 'The simplest way to access your data on new devices.',
        'join-device-button.label': 'Continue with an existing device',
        'join-device-button.description': 'Authenticate using an existing device.',
        'recover-identity-button.label': 'Continue with a recovery code',
        'recover-identity-button.description': 'Recover your identity using a paper key.',

        'passkey-setup-toast.title': 'Setup a passkey',
        'passkey-setup-toast.description':
          'Setup a passkey to ensure you maintain access to your account and sign in on other devices.',
        'passkey-setup-toast-action.label': 'Setup',
        'passkey-setup-toast-action.alt': 'Navigate to the passkeys management page.',

        'authorizing-device.title': 'Authorizing this device',
        'login-link-expired-toast.title': 'Login link expired',
        'login-link-expired-toast.description':
          'This login link is no longer valid. Please request a new one to log in.',
        'login-failed-toast.title': 'Could not complete login',
        'login-failed-toast.description':
          'Something went wrong while authorizing this device. Please try logging in again.',

        'native-redirect.message': 'Opening in the Composer app...',
        'open-in-browser-button.label': 'Open here instead',

        'open-about.label': 'About Composer',
        'version.label': 'Version {{version}}',
        'published.label': 'Published {{timestamp}}',
        'environment.label': 'Environment: {{environment}}',
        'powered-by-dxos.message': 'Powered by <dxos>DXOS</dxos>',
        'close.label': 'Close',
      },
    },
  },
] as const satisfies Theme.Resource[];
