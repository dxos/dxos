//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useCallback, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import { withLayout } from '@dxos/react-ui/testing';
import * as Toast from '@dxos/react-ui/Toast';
import * as UiToolbar from '@dxos/react-ui/Toolbar';

import { translations } from '#translations';

import { CallsNamespace } from '../../namespace.ts';
import { makeCallState, makeUser, useSeedCallManager, withCallManager } from '../../testing/index.ts';
import { Toolbar } from '../Call/index.ts';
import { CallInvitationCard } from './CallInvitationCard.tsx';
import { type Invitee, InvitePopover } from './InvitePopover.tsx';

const TITLE = 'Design review';
const RING_MS = 45_000;
const BOB = 'did:halo:bob';

const PEOPLE: Invitee[] = [
  { did: BOB, name: 'Bob', online: true, status: 'idle' },
  { did: 'did:halo:carol', name: 'Carol', online: true, status: 'joined' },
  { did: 'did:halo:dan', name: 'Dan', online: false, status: 'idle' },
  { did: 'did:halo:erin', name: 'Erin', online: false, status: 'failed' },
];

const self = makeUser('self', 'Alice');
const state = makeCallState(self, [self, makeUser('carol', 'Carol')]);

type StoryArgs = {
  /** Whether Alice is in the call or still in its lobby. */
  inRoom: boolean;
};

/** Alice's toolbar beside what Bob sees. Delivery is faked in the story: no inbox and no call. */
const DefaultStory = ({ inRoom }: StoryArgs) => {
  useSeedCallManager(state);
  const { t } = Hooks.useTranslation(CallsNamespace.key);
  const [people, setPeople] = useState(PEOPLE);
  const [ringing, setRinging] = useState(false);
  const [invited, setInvited] = useState(false);
  const [callOn, setCallOn] = useState(true);
  const joined = people.filter(({ status }) => status === 'joined').length;
  const participants = callOn ? joined + (inRoom ? 1 : 0) : 0;

  const setStatus = useCallback(
    (dids: string[], status: Invitee['status']) =>
      setPeople((people) => people.map((person) => (dids.includes(person.did) ? { ...person, status } : person))),
    [],
  );

  const handleInvite = useCallback(
    (dids: string[]) => {
      setStatus(dids, 'invited');
      if (dids.includes(BOB)) {
        setInvited(true);
        setRinging(true);
      }
    },
    [setStatus],
  );

  const handleJoin = useCallback(() => {
    setRinging(false);
    setStatus([BOB], 'joined');
  }, [setStatus]);

  return (
    <Toast.Provider>
      <Layout.Grid cols={2} grow>
        <Panel.Root>
          <Panel.Header>
            <UiToolbar.Root>
              <UiToolbar.Text>Alice</UiToolbar.Text>
            </UiToolbar.Root>
          </Panel.Header>
          <Panel.Body>
            <Toolbar
              autoHideControls={false}
              isInRoom={inRoom}
              participants={participants}
              invite={<InvitePopover people={people} onInvite={handleInvite} />}
              onJoin={() => {}}
              onLeave={() => setCallOn(false)}
            />
          </Panel.Body>
        </Panel.Root>
        <Panel.Root>
          <Panel.Header>
            <UiToolbar.Root>
              <UiToolbar.Text>Bob: notifications</UiToolbar.Text>
            </UiToolbar.Root>
          </Panel.Header>
          <Panel.Body>
            {invited && (
              <Card.Root classNames='m-4' data-testid='bob.notification'>
                <CallInvitationCard
                  senderName='Alice'
                  title={TITLE}
                  participants={participants}
                  joined={people.some(({ did, status }) => did === BOB && status === 'joined')}
                  onJoin={handleJoin}
                  onOpen={() => {}}
                />
              </Card.Root>
            )}
          </Panel.Body>
        </Panel.Root>
      </Layout.Grid>
      <Toast.Root open={ringing} duration={RING_MS} onOpenChange={setRinging}>
        <Toast.Header icon='ph--phone-incoming--regular'>{t('incoming-call.title', { name: 'Alice' })}</Toast.Header>
        <Toast.Description>{TITLE}</Toast.Description>
        <Toast.Footer>
          <Toast.ActionTrigger data-testid='incoming-call.join' onClick={handleJoin}>
            {t('join-call.button')}
          </Toast.ActionTrigger>
        </Toast.Footer>
      </Toast.Root>
      <Toast.Toaster />
    </Toast.Provider>
  );
};

const meta = {
  title: 'plugins/plugin-calls/components/CallInvite',
  render: DefaultStory,
  decorators: [withCallManager(), withLayout({ layout: 'fullscreen' })],
  args: { inRoom: true },
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const FromLobby: Story = { args: { inRoom: false } };

/** Alice rings Bob, who joins from the toast; Alice's list then shows him in the call. */
export const Test: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByTestId('call.invite.trigger', undefined, { timeout: 20_000 }));
    const popover = within(await body.findByTestId('call.invite'));
    await expect(popover.getByTestId('call.invite.send')).toBeDisabled();
    await userEvent.click(popover.getByText('Bob'));
    await userEvent.click(popover.getByTestId('call.invite.send'));

    // The toast fades in, so it is in the page before it is visible.
    await waitFor(() => expect(body.getByText('Alice is calling')).toBeVisible());
    await expect(popover.getByText('Invited')).toBeVisible();

    await userEvent.click(body.getByTestId('incoming-call.join'));
    await waitFor(() => expect(body.queryByText('Alice is calling')).toBeNull());
    // Bob's click may have closed the popover, which is what a click outside it does.
    if (!body.queryByTestId('call.invite.send')) {
      await userEvent.click(body.getByTestId('call.invite.trigger'));
    }
    const people = await body.findAllByTestId('call.invite.person');
    await expect(people.find((person) => person.textContent?.includes('Bob'))).toHaveTextContent('In call');
  },
};
