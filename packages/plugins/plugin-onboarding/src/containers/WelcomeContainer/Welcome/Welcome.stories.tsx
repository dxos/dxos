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
    onCreateAccount: fn(),
    onPasskey: () => console.log('passkey'),
  },
  play: async ({ args }) => {
    const email = await screen.findByDisplayValue('guest@example.com', undefined, { timeout: 10_000 });
    await userEvent.clear(email);
    await userEvent.type(email, 'mine@example.com{Enter}');
    await expect(args.onCreateAccount).toHaveBeenCalledWith({ email: 'mine@example.com', code: 'XK4F9P2A' });
  },
};

export const WithIdentity: Story = {
  decorators: [withClientProvider({ createIdentity: true })],
  // Mirrors what the screen passes once an identity exists: email login plus the waitlist.
  args: {
    onJoinWaitlist: () => console.log('join waitlist'),
  },
};
