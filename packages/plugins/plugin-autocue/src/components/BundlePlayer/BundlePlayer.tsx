//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { Player } from '@dxos/autocue/player';
import { type Autocue } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import { useTranslation } from '@dxos/react-ui/Theme';

import { AutocueNamespace } from '../../namespace.ts';
import { type BundleState, useBundleSession } from '../BundleSession/index.ts';

export type BundlePlayerProps = {
  /** The session the bundle is shared through (the Flow object's id); companions with the same id follow the player. */
  id?: string;
  /** The bundle folder, its `index.html`, or its `autocue.json`. */
  url?: string;
  /** The host plank's attendable id, so the player's tabs read as current with it (see `Player`). */
  attendableId?: string;
  /** Whether the player shows its own side panel; off when its views are companions (see `BundleView`). */
  panel?: boolean;
};

/** Fetches the autocue bundle at `url` and plays it, filling its container. */
export const BundlePlayer = ({ id, url, attendableId, panel = true }: BundlePlayerProps) => {
  const session = useBundleSession(id ?? url ?? '', url);
  return (
    <BundleStatus url={url} bundle={session.bundle}>
      {(manifest) => (
        <Player
          manifest={manifest}
          layout='embedded'
          attendableId={attendableId}
          panel={panel}
          onStateChange={session.setPlayer}
          controllerRef={session.setController}
        />
      )}
    </BundleStatus>
  );
};

/** The bundle once it is loaded; until then (or without a url, or on failure) a message in its place. */
export const BundleStatus = ({
  url,
  bundle,
  children,
}: {
  url?: string;
  bundle: BundleState;
  children: (manifest: Autocue.Manifest) => React.ReactNode;
}) => {
  const { t } = useTranslation(AutocueNamespace.key);
  if (!url) {
    return <Message>{t('no-url.message')}</Message>;
  }

  switch (bundle.status) {
    case 'loading':
      return <Message>{t('loading.message')}</Message>;
    case 'error':
      return <Message>{t('load-error.message', { error: bundle.error })}</Message>;
    case 'ready':
      return <>{children(bundle.manifest)}</>;
  }
};

const Message = ({ children }: { children: string }) => (
  <Layout.Flex center classNames='h-full p-4 text-center text-fg-muted' role='status'>
    {children}
  </Layout.Flex>
);
