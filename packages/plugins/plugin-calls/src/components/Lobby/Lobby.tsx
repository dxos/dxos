//
// Copyright 2024 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { type PropsWithChildren, useEffect, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { log } from '@dxos/log';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import type * as Util from '@dxos/react-ui/Util';
import { hoverableControls, hoverableFocusedWithinControls, mx } from '@dxos/ui-theme';

import { CallsCapabilities } from '#types';

import { type CallManager } from '../../calls/index.ts';
import { CallsNamespace } from '../../namespace.ts';
import { Toolbar, type ToolbarProps } from '../Call/index.ts';
import { VideoObject } from '../Media/index.ts';
import { ResponsivePanel } from '../ResponsiveGrid/index.ts';

// TODO(wittjosiah): Repurpose lobby for preview.

/**
 * How often the lobby counts the room's meeting. Each count is two RealtimeKit REST calls through calls-service, and
 * that API is rate-limited per account, joins included, so open lobbies must stay well inside it.
 */
const PEEK_INTERVAL = 15_000;

/**
 * The room's live participant count while `enabled`: counted while the page is visible and at once when it becomes
 * visible again, one count at a time, and a count that resolves after the room changed is dropped.
 */
const useRoomParticipantCount = (call: CallManager, roomId: string, enabled: boolean): number | undefined => {
  const [count, setCount] = useState<number>();
  useEffect(() => {
    setCount(undefined);
    if (!enabled) {
      return;
    }
    let current = true;
    let counting = false;
    const peek = () => {
      if (counting || document.hidden) {
        return;
      }
      counting = true;
      void call
        .peek(roomId)
        .then((value) => current && setCount(value))
        .catch((error) => log.catch(error))
        .finally(() => {
          counting = false;
        });
    };
    peek();
    const interval = setInterval(peek, PEEK_INTERVAL);
    document.addEventListener('visibilitychange', peek);
    return () => {
      current = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', peek);
    };
  }, [call, roomId, enabled]);
  return count;
};

//
// Root
//

type LobbyRootProps = PropsWithChildren<Util.ThemedClassName>;

// TODO(burdon): Make headless?
const LobbyRoot = ({ children }: LobbyRootProps) => {
  return (
    <Layout.Flex
      column
      classNames={mx('relative grow overflow-hidden', hoverableControls, hoverableFocusedWithinControls)}
    >
      {children}
    </Layout.Flex>
  );
};

LobbyRoot.displayName = 'LobbyRoot';

//
// Preview
//

type LobbyPreviewProps = {};

const LobbyPreview = (_props: LobbyPreviewProps) => {
  const { t } = UiHooks.useTranslation(CallsNamespace.key);
  const call = Hooks.useCapability(CallsCapabilities.Manager);
  const videoEnabled = useAtomValue(call.videoEnabledAtom);
  const videoStream = useAtomValue(call.localVideoStreamAtom);
  const [classNames, setClassNames] = useState('');
  useEffect(() => {
    if (!videoEnabled) {
      setClassNames('');
      return;
    }

    // Video element will expand once the stream is available.
    const timeout = setTimeout(() => {
      setClassNames('outline-neutral-900 opacity-100');
    }, 500);

    return () => clearTimeout(timeout);
  }, [videoEnabled]);

  return (
    <Layout.Grid classNames='grow p-4'>
      <ResponsivePanel>
        {(videoEnabled && (
          <VideoObject
            videoStream={videoStream}
            flip
            muted
            classNames={mx(
              'rounded-md outline outline-2 outline-transparent opacity-0 transition-all duration-500',
              classNames,
            )}
          />
        )) || <div className='p-4 outline outline-separator rounded-md'>{t('camera-off.label')}</div>}
      </ResponsivePanel>
    </Layout.Grid>
  );
};

LobbyPreview.displayName = 'LobbyPreview';

//
// Toolbar
//

type LobbyToolbarProps = Util.ThemedClassName<
  {
    roomId: string;
  } & Pick<ToolbarProps, 'onJoin' | 'joinDisabled' | 'participants'>
>;

const LobbyToolbar = ({ roomId, participants, ...props }: LobbyToolbarProps) => {
  const call = Hooks.useCapability(CallsCapabilities.Manager);
  // A known count (a simulated call has no meeting to ask) needs no polling.
  const count = useRoomParticipantCount(call, roomId, participants === undefined);

  return (
    <Layout.Flex justify='center' classNames='absolute bottom-0 left-0 right-0'>
      <Toolbar participants={participants ?? count} isInRoom={false} {...props} />
    </Layout.Flex>
  );
};

LobbyToolbar.displayName = 'LobbyToolbar';

//
// Export
//

export const Lobby = {
  Root: LobbyRoot,
  Preview: LobbyPreview,
  Toolbar: LobbyToolbar,
};
