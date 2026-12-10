//
// Copyright 2025 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import React, { type PropsWithChildren, createContext, useContext } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Util from '@dxos/react-ui/Util';
import { hoverableControls, hoverableFocusedWithinControls, mx } from '@dxos/ui-theme';

import { useDebugMode } from '#hooks';
import { CallsCapabilities } from '#types';

import { type CallManager } from '../../calls/index.ts';
import { AudioStream } from '../Media/index.ts';
import { ParticipantGrid } from '../Participant/index.ts';
import { Toolbar, type ToolbarProps } from './Toolbar.tsx';

//
// Root
//

const CALL_ROOT_NAME = 'Call.Root';

type CallContextValue = {
  call: CallManager;
  debug: boolean;
  fullscreen?: boolean;
};

const CallContext = createContext<CallContextValue | undefined>(undefined);

const useCallContext = (consumer: string): CallContextValue => {
  const context = useContext(CallContext);
  if (!context) {
    throw new Error(`${consumer} must be used within ${CALL_ROOT_NAME}.`);
  }
  return context;
};

type CallRootProps = PropsWithChildren<{ fullscreen?: boolean }>;

/**
 * Headless context provider. Resolves the call session once and shares it (plus debug/fullscreen
 * flags) with the composable parts below; renders no DOM of its own.
 */
const CallRoot = ({ children, fullscreen }: CallRootProps) => {
  const call = Hooks.useCapability(CallsCapabilities.Manager);
  const debug = useDebugMode();
  return <CallContext.Provider value={{ call, debug, fullscreen }}>{children}</CallContext.Provider>;
};

CallRoot.displayName = CALL_ROOT_NAME;

//
// Viewport
//

const CALL_VIEWPORT_NAME = 'Call.Viewport';

/** Composable container for the call surface (participant grid + overlays). */
const CallViewport = Util.composable<HTMLDivElement>(({ children, ...props }, forwardedRef) => (
  // A controls container: the call and lobby toolbars show while the call is hovered or focused, and always on touch.
  <Layout.Flex
    column
    {...Util.composableProps(props, {
      classNames: mx('relative dx-expand', hoverableControls, hoverableFocusedWithinControls),
    })}
    ref={forwardedRef}
  >
    {children}
  </Layout.Flex>
));

CallViewport.displayName = CALL_VIEWPORT_NAME;

//
// Audio
//

// Resolves the manager directly (not via Call.Root): audio playback is global and is mounted at
// the app root (react-root) outside any Call.Root. The manager rides the client-initialized
// event and this root mounts eagerly, so read it optionally and render nothing until it exists
// (an empty audio sink is correct while there is no call).
const CallAudio = () => {
  const call = Hooks.useOptionalCapability(CallsCapabilities.Manager);
  return call ? <CallAudioStream call={call} /> : null;
};

const CallAudioStream = ({ call }: { call: CallManager }) => {
  const audioTracksToPlay = useAtomValue(call.audioTracksToPlayAtom);
  return <AudioStream tracks={audioTracksToPlay} />;
};

CallAudio.displayName = 'Call.Audio';

//
// Grid
//

const CallGrid = () => {
  const { call, debug, fullscreen } = useCallContext('Call.Grid');
  const self = useAtomValue(call.selfAtom);
  const users = useAtomValue(call.usersAtom);

  return (
    <Layout.Grid classNames='grow p-4 dark:bg-neutral-900'>
      <ParticipantGrid self={self} users={users} debug={debug} fullscreen={fullscreen} />
    </Layout.Grid>
  );
};

CallGrid.displayName = 'Call.Grid';

//
// Toolbar
//

type CallToolbarProps = Pick<ToolbarProps, 'channel' | 'items' | 'onJoin' | 'onLeave'>;

const CallToolbar = (props: CallToolbarProps) => (
  <Layout.Flex justify='center' classNames='absolute bottom-0 left-0 right-0'>
    <Toolbar isInRoom {...props} />
  </Layout.Flex>
);

CallToolbar.displayName = 'Call.Toolbar';

//
// Export
//

export const Call = {
  Root: CallRoot,
  Viewport: CallViewport,
  Audio: CallAudio,
  Grid: CallGrid,
  Toolbar: CallToolbar,
};

export type { CallRootProps, CallToolbarProps };
