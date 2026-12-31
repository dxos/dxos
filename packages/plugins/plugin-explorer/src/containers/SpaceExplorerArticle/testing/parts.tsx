//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, type ReactNode } from 'react';

import * as Avatar from '@dxos/react-ui/Avatar';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';

import { type Actor, type ActorKind } from './access.ts';
import { type CredentialStatus } from './credentials.ts';
import * as Gateway from './Gateway.ts';
import { type Origin } from './mapping.ts';
import { MOUNTS } from './mounts.ts';

/** The colour each system is marked with wherever it is named. */
export const SYSTEM_HUES: Readonly<Record<string, Tag.TagHue>> = {
  directory: 'amber',
  github: 'violet',
  linear: 'indigo',
  slack: 'pink',
  crm: 'cyan',
  graph: 'emerald',
};

export const KIND_LABELS: Readonly<Record<ActorKind, string>> = {
  person: 'Person',
  agent: 'Agent',
  service: 'Service',
};

const KIND_ICONS: Readonly<Record<ActorKind, string | undefined>> = {
  person: undefined,
  agent: 'ph--robot--regular',
  service: 'ph--plugs-connected--regular',
};

const KIND_HUES: Readonly<Record<ActorKind, Avatar.RootProps['hue']>> = {
  person: 'sky',
  agent: 'violet',
  service: 'amber',
};

export type ActorAvatarProps = {
  actor: Actor;
  size?: Avatar.RootProps['size'];
  /** Drawn as an outline, for one who reads some of a thing and not all of it. */
  partial?: boolean;
};

/** An actor's face: initials for a person, a glyph for an agent or a service. */
export const ActorAvatar = ({ actor, size = 'sm', partial }: ActorAvatarProps) => (
  <Avatar.Root
    size={size}
    fallback={actor.name}
    icon={KIND_ICONS[actor.kind]}
    hue={KIND_HUES[actor.kind]}
    hueVariant={partial ? 'surface' : 'fill'}
    variant={actor.kind === 'person' ? 'circle' : 'square'}
    label={actor.name}
    classNames={partial ? 'shrink-0 outline-dashed outline-1 -outline-offset-1 outline-separator' : 'shrink-0'}
    data-actor={actor.id}
    data-partial={partial ? '' : undefined}
  />
);

const MOUNT_ICONS = new Map(MOUNTS.map(({ name, icon }) => [name, icon]));

/**
 * Where a value came from: the graph, or the mount's table and column. The mount is the tag's colour and glyph, so
 * that the table and column fit beside the value.
 */
export const OriginTag = ({ origin }: { origin: Origin }) =>
  origin.kind === 'first-party' ? (
    <Tag.Tag hue={SYSTEM_HUES.graph} classNames='shrink-0' data-origin='first-party' title='Written in the graph'>
      first-party
    </Tag.Tag>
  ) : (
    <Tag.Tag
      hue={SYSTEM_HUES[origin.mount] ?? 'neutral'}
      classNames='min-w-0 gap-1'
      data-origin={origin.mount}
      title={`Mount ${origin.mount} (${origin.source}), table ${origin.table}${origin.column ? `, column ${origin.column}` : ''}`}
    >
      <Icon.Icon icon={MOUNT_ICONS.get(origin.mount) ?? 'ph--database--regular'} size='xs' classNames='shrink-0' />
      <span className='truncate'>
        {origin.table}
        {origin.column ? `.${origin.column}` : ''}
      </span>
    </Tag.Tag>
  );

const STATUS_HUES: Readonly<Record<Gateway.MountStatus | CredentialStatus, Tag.TagHue>> = {
  connected: 'success',
  active: 'success',
  expiring: 'warning',
  disconnected: 'error',
  expired: 'error',
  revoked: 'error',
};

export const StatusTag = ({ status }: { status: Gateway.MountStatus | CredentialStatus }) => (
  <Tag.Tag hue={STATUS_HUES[status]} classNames='shrink-0' data-status={status}>
    {status}
  </Tag.Tag>
);

export type SectionProps = PropsWithChildren<{
  title: string;
  icon?: string;
  /** Shown after the title, muted. */
  note?: ReactNode;
  testId?: string;
}>;

/** A titled block of a column. */
export const Section = ({ title, icon, note, testId, children }: SectionProps) => (
  <section className='border-b border-separator px-3 py-2' data-testid={testId}>
    <Flex gap='sm' align='center' classNames='pb-1'>
      {icon && <Icon.Icon icon={icon} classNames='text-fg-subtle' />}
      <h3 className='text-sm font-medium'>{title}</h3>
      {note !== undefined && <span className='truncate text-xs text-fg-subtle'>{note}</span>}
    </Flex>
    {children}
  </section>
);

/** The last part of a dotted name, which is what a reader calls a type or a facet. */
export const shortName = (name: string): string => name.slice(name.lastIndexOf('.') + 1);
