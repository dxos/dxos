//
// Copyright 2025 DXOS.org
//

import React from 'react';

import { getEnvString } from '@dxos/config';
import { invariant } from '@dxos/invariant';
import { useClient } from '@dxos/react-client';

import { type WelcomeInvitation } from './Welcome/index.ts';
import { WelcomeScreen } from './WelcomeScreen.tsx';

export type WelcomeContainerProps = { invitation?: WelcomeInvitation };

/** Reads the hub URL from client config, which the surface's `props` mapper cannot do. */
export const WelcomeContainer = ({ invitation }: WelcomeContainerProps) => {
  const client = useClient();
  const hubUrl = getEnvString(client.config, 'DX_HUB_URL');
  invariant(hubUrl, 'Hub URL not found');

  // Keyed, since the form is filled in from the invitation once and a link can be opened while it is up.
  return <WelcomeScreen key={invitation?.code} hubUrl={hubUrl} invitation={invitation} />;
};
