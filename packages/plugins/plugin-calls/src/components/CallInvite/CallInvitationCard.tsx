//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';

import { CallsNamespace } from '../../namespace.ts';

export type CallInvitationCardProps = {
  senderName: string;
  /** The name of the meeting or channel the call belongs to. */
  title: string;
  /** How many people are in the call now; none means the call is over. */
  participants: number;
  /** This device is already in the call, so there is nothing to join. */
  joined?: boolean;
  onJoin?: () => void;
  onOpen?: () => void;
};

/** A call invitation in the notifications panel: Join while the call is on, else open what it belonged to. */
export const CallInvitationCard = ({
  senderName,
  title,
  participants,
  joined,
  onJoin,
  onOpen,
}: CallInvitationCardProps) => {
  const { t } = Hooks.useTranslation(CallsNamespace.key);
  const live = participants > 0;
  const canJoin = live && !joined;
  return (
    <Card.Section data-testid='call-invitation-card'>
      <Card.Row
        icon={live ? 'ph--phone-call--regular' : 'ph--phone-x--regular'}
        trailing={
          <Button.Root
            size='sm'
            variant={canJoin ? 'primary' : undefined}
            label={t(canJoin ? 'join-call.button' : 'open-call.button')}
            onClick={canJoin ? onJoin : onOpen}
          />
        }
      >
        <Card.Text truncate>{title}</Card.Text>
      </Card.Row>
      <Card.Row span='end'>
        <Card.Text variant='muted'>
          {live
            ? t('call-invitation-live.message', { name: senderName, count: participants })
            : t('call-invitation-ended.message', { name: senderName })}
        </Card.Text>
      </Card.Row>
    </Card.Section>
  );
};

CallInvitationCard.displayName = 'CallInvitationCard';
