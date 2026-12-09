//
// Copyright 2025 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { log } from '@dxos/log';
import { useSoundEffect } from '@dxos/react-ui-audio';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as Panel from '@dxos/react-ui/Panel';

import { Call, Lobby } from '#components';
import { CallsCapabilities } from '#types';

import { CallsNamespace } from '../../namespace.ts';

export type CallArticleProps = {
  role?: string;
  /** Room to join — the call anchor's URI (e.g. the meeting's). */
  roomId: string;
  attendableId?: string;
};

/**
 * Video/participant grid for a call room. Shows the live grid only when joined to *this* `roomId`;
 * otherwise the lobby (join), even while another call is in progress.
 */
export const CallArticle = ({ roomId, attendableId }: CallArticleProps) => {
  const callManager = Hooks.useCapability(CallsCapabilities.Manager);
  const provider = Hooks.useCapabilities(CallsCapabilities.CallTransportProvider)[0];
  const joined = useAtomValue(callManager.joinedAtom);
  const currentRoomId = useAtomValue(callManager.roomIdAtom);
  const inThisRoom = joined && currentRoomId === roomId;
  const leaveSound = useSoundEffect('LeaveCall');

  const handleJoin = useCallback(() => {
    void provider?.join(roomId);
  }, [provider, roomId]);

  const handleLeave = useCallback(() => {
    leaveSound.play().catch((err) => log.catch(err));
    void callManager.turnAudioOff();
    void callManager.turnVideoOff();
    void callManager.turnScreenshareOff();
    void provider?.leave();
  }, [provider, callManager, leaveSound]);

  // Other plugins' items for this room (e.g. transcription), so the call knows nothing about them.
  const menus = Hooks.useCapabilities(CallsCapabilities.CallMenu);
  const itemsAtom = useMemo(
    () => Atom.make((get) => menus.flatMap((menu) => get(menu.items(roomId)))),
    [menus, roomId],
  );
  const items = useAtomValue(itemsAtom);
  const menuActions = useMenuBuilder(
    () =>
      MenuBuilder.make()
        .root({ label: ['call-toolbar.menu', { ns: CallsNamespace.key }] })
        .subgraph((builder) => {
          for (const item of items) {
            builder.action(
              item.id,
              item.properties,
              () => void Promise.resolve(item.run()).catch((error) => log.catch(error)),
            );
          }
          return builder;
        })
        .build(),
    [items],
  );

  return (
    <Call.Root>
      <Panel.Root>
        <Panel.Header>
          <ActionToolbar {...menuActions} attendableId={attendableId} />
        </Panel.Header>
        <Panel.Body asChild>
          <Call.Viewport>
            {inThisRoom ? (
              <>
                <Call.Grid />
                <Call.Toolbar onLeave={handleLeave} />
              </>
            ) : (
              <>
                <Lobby.Preview />
                <Lobby.Toolbar roomId={roomId} onJoin={handleJoin} joinDisabled={!provider} />
              </>
            )}
          </Call.Viewport>
        </Panel.Body>
      </Panel.Root>
    </Call.Root>
  );
};

CallArticle.displayName = 'CallArticle';
