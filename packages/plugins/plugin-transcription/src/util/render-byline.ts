//
// Copyright 2025 DXOS.org
//

import { generateName } from '@dxos/display-name';
import { type Message } from '@dxos/types';

/**
 * Minimal identity shape for byline rendering. Satisfied by the `@dxos/halo`
 * `Space.Member` / `Identity.Info` (flat `did` / `identityKey` / `displayName`).
 */
export type BylineIdentity = {
  did?: string;
  identityKey?: string;
  displayName?: string;
};

export const renderByline =
  (identities: readonly BylineIdentity[]) =>
  (message: Message.Message, index: number, debug = false): string[] => {
    if (message.sender.role === 'assistant') {
      // Start/stop block.
      return [message.blocks.find((block) => block._tag === 'transcript')?.text ?? '', ''];
    }

    // TODO(burdon): Use link/reference markup for users (with popover).
    // TODO(burdon): Color and avatar.
    const identity = message.sender.identityDid
      ? identities.find(({ did }) => did === message.sender.identityDid)
      : undefined;
    const name =
      identity?.displayName ??
      message.sender.contact?.target?.fullName ??
      message.sender.name ??
      message.sender.email ??
      // The name the rest of the app gives a member who chose none.
      (identity?.identityKey ? generateName(identity.identityKey) : undefined) ??
      message.sender.identityDid;
    const blocks = message.blocks.filter((block) => block._tag === 'transcript');
    return [
      // TODO(thure): Use an XML tag with the bits needed here.
      `###### ${name}` + (debug ? ` [${index}]:${message.id}` : ''),
      blocks.map((block) => block.text.trim()).join(' '),
      '',
    ];
  };
