//
// Copyright 2023 DXOS.org
//

import '@fontsource/poiret-one';

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useState } from 'react';
import { expect, fn, screen, userEvent } from 'storybook/test';

import { useIdentity } from '@dxos/react-client/halo';
import { withClientProvider } from '@dxos/react-client/testing';
import * as AlertDialog from '@dxos/react-ui/AlertDialog';
import { withTheme } from '@dxos/react-ui/testing';

import { translations } from '../../../translations.ts';
import { type WelcomeScreenProps, WelcomeState } from './types.ts';
import { Welcome } from './Welcome.tsx';

const DefaultStory = ({ state: initialState = WelcomeState.INIT, ...props }: Partial<WelcomeScreenProps>) => {
  const identity = useIdentity();
  const [state, setState] = useState(initialState);

  return (
    <AlertDialog.Root defaultOpen>
      <Welcome identity={identity} state={state} onEmailLogin={() => setState(WelcomeState.LOGIN_SENT)} {...props} />
    </AlertDialog.Root>
  );
};

const meta = {
  title: 'apps/composer-app/Welcome',
  component: Welcome as any,
  render: DefaultStory,
  decorators: [withTheme()],
  parameters: {
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Presence of these handlers is what renders the sign-up tab. */
const signupArgs: Partial<WelcomeScreenProps> = {
  onValidateInvitationCode: () => true,
  onCreateAccount: () => console.log('create account'),
  onJoinWaitlist: () => console.log('join waitlist'),
};

export const Default: Story = {
  decorators: [withClientProvider()],
  args: {
    ...signupArgs,
    onPasskey: () => console.log('passkey'),
    onJoinIdentity: () => console.log('join identity'),
    onRecoverIdentity: () => console.log('recover identity'),
  },
};

/** Passkey login failed because the credential isn't a recovery credential for any account. */
export const PasskeyRejected: Story = {
  decorators: [withClientProvider()],
  args: {
    ...signupArgs,
    error: 'passkey-rejected',
    onPasskey: () => console.log('passkey'),
    onJoinIdentity: () => console.log('join identity'),
    onRecoverIdentity: () => console.log('recover identity'),
  },
};

/** Email is the primary login method (no passkey handler). Used by welcome-focus.spec.ts. */
export const EmailPrimary: Story = {
  decorators: [withClientProvider()],
  args: {
    ...signupArgs,
    onJoinIdentity: () => console.log('join identity'),
    onRecoverIdentity: () => console.log('recover identity'),
    onRecoverWithOAuth: () => console.log('recover oauth'),
  },
};

/**
 * The iOS app's restricted screen: passkey login only — no sign-up tab and no alternative login
 * methods. `onEmailLogin` is explicitly cleared because the story wrapper supplies one by default.
 */
export const PasskeyOnly: Story = {
  decorators: [withClientProvider()],
  args: {
    onEmailLogin: undefined,
    onPasskey: () => console.log('passkey'),
  },
};

/** Opened from a space invitation that also carries an account invitation. */
export const Invitation: Story = {
  decorators: [withClientProvider()],
  args: {
    ...signupArgs,
    invitation: { email: 'guest@example.com', code: 'XK4F9P2A' },
    onCreateAccount: fn(() => new Promise(() => {})),
    onSkipAccount: fn(),
  },
  play: async ({ args }) => {
    const email = await screen.findByDisplayValue('guest@example.com', undefined, { timeout: 10_000 });
    await userEvent.clear(email);
    await userEvent.type(email, 'mine@example.com{Enter}{Enter}');
    await expect(args.onCreateAccount).toHaveBeenCalledTimes(1);
    await expect(args.onCreateAccount).toHaveBeenCalledWith({ email: 'mine@example.com', code: 'XK4F9P2A' });
    // The space would open empty before the account exists.
    await expect(screen.queryByText('Continue without an account')).toBeNull();
  },
};

/** The same link on iOS, where nobody can sign up, opened by someone who has an identity but no account. */
export const InvitationPasskeyOnly: Story = {
  decorators: [withClientProvider({ createIdentity: true })],
  args: {
    onEmailLogin: undefined,
    invitation: { email: 'guest@example.com', code: 'XK4F9P2A' },
    onSkipAccount: fn(() => new Promise(() => {})),
  },
  play: async ({ args }) => {
    await expect(await screen.findByText("You're invited to a space", undefined, { timeout: 10_000 })).toBeVisible();
    await expect(screen.queryByText(/Passkey login isn't available/)).toBeNull();
    await userEvent.click(screen.getByText('Continue without an account'));
    await expect(args.onSkipAccount).toHaveBeenCalled();
    await expect(screen.queryByText('Continue without an account')).toBeNull();
  },
};

/** Hub can take forever over anything but the sign-up itself, and that must not keep the user here. */
export const LeaveWhileWaiting: Story = {
  decorators: [withClientProvider({ createIdentity: true })],
  args: {
    ...signupArgs,
    onEmailLogin: undefined,
    onValidateInvitationCode: fn(() => new Promise<boolean>(() => {})),
    onSkipAccount: fn(),
  },
  play: async ({ args }) => {
    await userEvent.type(
      await screen.findByPlaceholderText('XXXX-XXXX', undefined, { timeout: 10_000 }),
      'XK4F9P2A{Enter}',
    );
    await expect(args.onValidateInvitationCode).toHaveBeenCalled();
    await userEvent.click(screen.getByText('Continue without an account'));
    await expect(args.onSkipAccount).toHaveBeenCalled();
  },
};

/** Someone who has an identity cannot log in to the account that has the address. */
export const InvitationAddressTaken: Story = {
  decorators: [withClientProvider({ createIdentity: true })],
  args: {
    onEmailLogin: undefined,
    onCreateAccount: fn(),
    error: 'account-exists',
    invitation: { email: 'guest@example.com', code: 'XK4F9P2A' },
    onSkipAccount: fn(),
  },
  play: async () => {
    await expect(await screen.findByText(/Try a different address/, undefined, { timeout: 10_000 })).toBeVisible();
    await expect(screen.queryByText('Log in with this email')).toBeNull();
  },
};

/** On desktop there is no email login, but the other ways to log in are a tab away. */
export const InvitationAddressTakenOnDesktop: Story = {
  decorators: [withClientProvider()],
  args: {
    onEmailLogin: undefined,
    onPasskey: () => console.log('passkey'),
    onCreateAccount: fn(),
    error: 'account-exists',
    invitation: { email: 'guest@example.com', code: 'XK4F9P2A' },
  },
  play: async () => {
    await expect(await screen.findByText(/Log in instead/, undefined, { timeout: 10_000 })).toBeVisible();
  },
};

export const WithIdentity: Story = {
  decorators: [withClientProvider({ createIdentity: true })],
  // Mirrors what the screen passes once an identity exists: the waitlist alone.
  args: {
    onEmailLogin: undefined,
    onJoinWaitlist: () => console.log('join waitlist'),
  },
};
