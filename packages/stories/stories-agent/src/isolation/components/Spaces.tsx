//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import { type Client } from '@dxos/client';
import { type SpaceMember } from '@dxos/client/echo';
import { SpaceMember_Role } from '@dxos/protocols/buf/dxos/halo/credentials_pb';
import * as Layout from '@dxos/react-ui/Layout';

import { ANALYST, CLIENTS, OPERATOR } from '../fixtures/index.ts';
import { useDesk } from './DeskProvider.tsx';
import { ListPanel, type ListRow } from './ListPanel.tsx';

const ROLES: Partial<Record<SpaceMember_Role, string>> = {
  [SpaceMember_Role.OWNER]: 'Owner',
  [SpaceMember_Role.ADMIN]: 'Admin',
  [SpaceMember_Role.EDITOR]: 'Editor',
  [SpaceMember_Role.READER]: 'Reader',
};

/** The members of each space a client has opened, as that client itself sees them. */
const useMemberships = (client: Client): readonly ListRow[] => {
  const { desk } = useDesk();
  const spaces = useMemo(() => client.spaces.get(), [client]);
  const [members, setMembers] = useState<ReadonlyMap<string, readonly SpaceMember[]>>(new Map());
  useEffect(() => {
    const subscriptions = spaces.map((space) =>
      space.members.subscribe((members) => setMembers((current) => new Map(current).set(space.id, members))),
    );
    setMembers(new Map(spaces.map((space) => [space.id, space.members.get()])));
    return () => subscriptions.forEach((subscription) => subscription.unsubscribe());
  }, [spaces]);
  const did = client.halo.identity.get()?.did;
  return spaces.map((space) => {
    const all = members.get(space.id) ?? [];
    const own = all.find(({ identity }) => identity?.did === did);
    const shared = space.id === desk.deskSpace.id || space.id === desk.knowledgeSpace.id;
    return {
      id: space.id,
      label: space.properties.name ?? space.id,
      description: `${(own && ROLES[own.role]) ?? 'Joining'} · ${all.length === 1 ? '1 member' : `${all.length} members`}`,
      icon: shared ? 'ph--users-three--regular' : 'ph--lock-key--regular',
    };
  });
};

const Memberships = ({ client, name, testId }: { client: Client; name: string; testId: string }) => (
  <ListPanel
    title={name}
    rows={useMemberships(client)}
    empty={{ icon: 'ph--planet--regular', label: 'No spaces.' }}
    testId={testId}
  />
);

/** The wall between clients: each identity, and the spaces it is a member of, read from that identity's own client. */
export const Spaces = () => {
  const { desk } = useDesk();
  return (
    <Layout.Columns minColumnWidth={16} maxColumns={CLIENTS.length + 2} follow={false} classNames='dx-fill'>
      <Memberships client={desk.operator} name={OPERATOR} testId='desk.spaces.operator' />
      {CLIENTS.map(({ key, agent }) => (
        <Memberships key={key} client={desk.client(key).agent.client} name={agent} testId={`desk.spaces.${key}`} />
      ))}
      <Memberships client={desk.analyst.client} name={ANALYST.name} testId='desk.spaces.analyst' />
    </Layout.Columns>
  );
};
