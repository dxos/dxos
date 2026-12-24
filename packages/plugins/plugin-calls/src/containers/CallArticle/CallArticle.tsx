//
// Copyright 2025 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo, useRef, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { log } from '@dxos/log';
import { useSoundEffect } from '@dxos/react-ui-audio';
import { MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import { type Label, toLocalizedString } from '@dxos/ui-types';

import { Call, Lobby } from '#components';
import { CallsCapabilities } from '#types';

import { CallsNamespace } from '../../namespace.ts';

const AVAILABLE = Atom.make<Label | undefined>(undefined);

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
export const CallArticle = ({ roomId }: CallArticleProps) => {
  const { t } = UiHooks.useTranslation(CallsNamespace.key);
  const callManager = Hooks.useCapability(CallsCapabilities.Manager);
  const provider = Hooks.useCapabilities(CallsCapabilities.CallTransportProvider)[0];
  const joined = useAtomValue(callManager.joinedAtom);
  const currentRoomId = useAtomValue(callManager.roomIdAtom);
  const inThisRoom = joined && currentRoomId === roomId;
  const unavailableAtom = useMemo(
    () => (inThisRoom ? undefined : provider?.makeUnavailable?.()) ?? AVAILABLE,
    [provider, inThisRoom],
  );
  const unavailable = useAtomValue(unavailableAtom);
  const leaveSound = useSoundEffect('LeaveCall');

  const handleJoin = useCallback(() => {
    // The provider shows the error.
    provider?.join(roomId).catch((err) => log.catch(err));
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
  // An item stays disabled until its run settles, since the menu action does not await it; the ref guards
  // a second click that lands before the disabled state renders.
  const running = useRef(new Set<string>());
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const runItem = useCallback((item: CallsCapabilities.CallMenuItem) => {
    if (running.current.has(item.id)) {
      return;
    }
    running.current.add(item.id);
    setPending(new Set(running.current));
    Promise.resolve()
      .then(() => item.run())
      .catch((error) => log.catch(error))
      .finally(() => {
        running.current.delete(item.id);
        setPending(new Set(running.current));
      });
  }, []);
  // The call's controls are large, so contributed items match them.
  const menu = useMenuBuilder(
    () =>
      items
        .reduce(
          (builder, item) =>
            builder.action(
              item.id,
              { ...item.properties, disabled: pending.has(item.id) || item.properties.disabled },
              () => runItem(item),
            ),
          MenuBuilder.make(),
        )
        .build(),
    [items, pending, runItem],
    { iconSize: 'lg' },
  );

  return (
    <Call.Root>
      <Panel.Root>
        <Panel.Body asChild>
          <Call.Viewport>
            {inThisRoom ? (
              <>
                <Call.Grid />
                <Call.Toolbar menu={menu} onLeave={handleLeave} />
              </>
            ) : (
              <>
                <Lobby.Preview />
                <Lobby.Toolbar
                  roomId={roomId}
                  onJoin={handleJoin}
                  joinDisabled={!provider || !!unavailable}
                  joinLabel={unavailable && toLocalizedString(unavailable, t)}
                />
              </>
            )}
          </Call.Viewport>
        </Panel.Body>
      </Panel.Root>
    </Call.Root>
  );
};

CallArticle.displayName = 'CallArticle';
