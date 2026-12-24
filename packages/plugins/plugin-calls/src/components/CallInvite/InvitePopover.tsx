//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useState } from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import * as Popover from '@dxos/react-ui/Popover';

import { CallsNamespace } from '../../namespace.ts';

/** Where a person stands with this call: not asked yet, asked, on its roster, or not reachable. */
export type InviteeStatus = 'idle' | 'invited' | 'joined' | 'failed';

export type Invitee = {
  did: string;
  name: string;
  online: boolean;
  status: InviteeStatus;
};

export type InvitePopoverProps = {
  /** The members who can be invited; the caller leaves out the local user and agents. */
  people: readonly Invitee[];
  onInvite: (dids: string[]) => void;
};

const STATUS_LABEL = {
  invited: 'invitee-invited.label',
  joined: 'invitee-joined.label',
  failed: 'invitee-failed.label',
} as const satisfies Record<Exclude<InviteeStatus, 'idle'>, string>;

/** The call toolbar's invite button, and the popover that picks which members to ring. */
export const InvitePopover = ({ people, onInvite }: InvitePopoverProps) => {
  const { t } = Hooks.useTranslation(CallsNamespace.key);
  const [selected, setSelected] = useState<string[]>([]);

  const rows = useMemo(
    () =>
      people
        // Someone already in the call sorts by presence like anyone else, but cannot be picked.
        .toSorted((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))
        .map((person) => ({
          person,
          item: { value: person.did, label: person.name, disabled: person.status === 'joined' },
        })),
    [people],
  );
  const items = useMemo(() => rows.map(({ item }) => item), [rows]);
  // A person who joins while ticked is no longer someone to ring.
  const chosen = selected.filter((did) => items.some((item) => item.value === did && !item.disabled));

  const handleInvite = useCallback(() => {
    onInvite(chosen);
    setSelected([]);
  }, [onInvite, chosen]);

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button.Root
          iconOnly
          iconSize='lg'
          icon='ph--user-plus--regular'
          label={t('invite.button')}
          data-testid='call.invite.trigger'
        />
      </Popover.Trigger>
      <Popover.Content data-testid='call.invite'>
        <Popover.Header>
          <Popover.Title>{t('invite.title')}</Popover.Title>
          <Popover.CloseTrigger />
        </Popover.Header>
        <Listbox.Root items={items} selectionMode='multiple' value={chosen} onValueChange={setSelected}>
          <Listbox.Content aria-label={t('invite.title')} classNames='min-w-64'>
            {rows.map(({ person, item }) => (
              <Listbox.Item key={person.did} item={item} data-testid='call.invite.person'>
                <Listbox.ItemText />
                <Listbox.ItemDescription>
                  {person.status === 'idle'
                    ? t(person.online ? 'invitee-online.label' : 'invitee-offline.label')
                    : t(STATUS_LABEL[person.status])}
                </Listbox.ItemDescription>
                <Listbox.ItemIndicator />
              </Listbox.Item>
            ))}
          </Listbox.Content>
          <Listbox.Empty>{t('invite-empty.message')}</Listbox.Empty>
        </Listbox.Root>
        <Layout.Flex justify='end' classNames='p-2'>
          <Button.Root
            variant='primary'
            label={chosen.length > 0 ? t('invite-count.button', { count: chosen.length }) : t('invite.button')}
            disabled={chosen.length === 0}
            onClick={handleInvite}
            data-testid='call.invite.send'
          />
        </Layout.Flex>
      </Popover.Content>
    </Popover.Root>
  );
};

InvitePopover.displayName = 'InvitePopover';
