//
// Copyright 2026 DXOS.org
//

import { type Client } from '@dxos/client';
import { type AuthenticatingInvitationObservable, Invitation_State, InvitationEncoder } from '@dxos/client/invitations';

import { INVITATION_PARAM } from '../../shared/index.ts';

/** The invitation code in a pasted link, or the pasted text itself when it is not a link (spec F-3.4). */
export const parseInvitationCode = (text: string): string | undefined => {
  const trimmed = text.trim();
  if (!trimmed) {
    return undefined;
  }
  try {
    return new URL(trimmed).searchParams.get(INVITATION_PARAM) ?? undefined;
  } catch {
    return trimmed;
  }
};

export const invitationUrl = (code: string, origin: string = window.location.origin): string => {
  const url = new URL(origin);
  url.searchParams.set(INVITATION_PARAM, code);
  return url.toString();
};

/** Starts redeeming an invitation code; throws when the code does not decode. */
export const joinSpace = (client: Client, code: string): AuthenticatingInvitationObservable =>
  client.spaces.join(InvitationEncoder.decode(code));

export { Invitation_State };
