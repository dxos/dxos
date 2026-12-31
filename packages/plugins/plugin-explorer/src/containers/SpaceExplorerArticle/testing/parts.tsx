//
// Copyright 2026 DXOS.org
//

import React, { Fragment, type PropsWithChildren, type ReactNode } from 'react';

import * as Avatar from '@dxos/react-ui/Avatar';
import * as Card from '@dxos/react-ui/Card';
import * as HoverCard from '@dxos/react-ui/HoverCard';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';

import {
  type AccessModel,
  type Actor,
  type ActorKind,
  type Held,
  type Holding,
  type Scope,
  type SystemName,
  findActor,
  findGroup,
  findResource,
  isDataPermission,
  isReadPermission,
} from './access.ts';
import { type CredentialStatus } from './credentials.ts';
import * as Gateway from './Gateway.ts';
import { type Mount, type Origin } from './mapping.ts';
import { MOUNTS } from './mounts.ts';
import { type Goto, gotoOf, nameOf } from './view.ts';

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

/** What each service is called; the graph is none. */
export const SYSTEM_LABELS: ReadonlyMap<string, string> = new Map(MOUNTS.map(({ name, label }) => [name, label]));

export const SystemGlyph = ({ system }: { system: SystemName }) => (
  <Icon.Icon
    icon={MOUNT_ICONS.get(system) ?? 'ph--graph--regular'}
    hue={SYSTEM_HUES[system]}
    size='xs'
    classNames='shrink-0'
  />
);

/** A service by its glyph and name. */
export const ServiceTag = ({ name, title }: { name: string; title?: string }) => (
  <Tag.Tag hue={SYSTEM_HUES[name] ?? 'neutral'} classNames='shrink-0 gap-1' data-origin={name} title={title}>
    <Icon.Icon icon={MOUNT_ICONS.get(name) ?? 'ph--database--regular'} size='xs' classNames='shrink-0' />
    <span>{SYSTEM_LABELS.get(name) ?? name}</span>
  </Tag.Tag>
);

/** Where a value came from: the graph, or a service, whose table and column the tag gives on hover. */
export const OriginTag = ({ origin }: { origin: Origin }) =>
  origin.kind === 'first-party' ? (
    <Tag.Tag hue={SYSTEM_HUES.graph} classNames='shrink-0' data-origin='first-party' title='Written in the graph'>
      first-party
    </Tag.Tag>
  ) : (
    <ServiceTag
      name={origin.mount}
      title={`${origin.source}: table ${origin.table}${origin.column ? `, column ${origin.column}` : ''}`}
    />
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

export type ServiceCardProps = PropsWithChildren<{
  mount: Mount;
  /** Shows whether the mount can be read, which is no matter of who may read it. */
  status?: boolean;
  selected?: boolean;
  /** Makes the whole card a control. */
  onSelect?: () => void;
  testId?: string;
}>;

/** A service as it looks wherever the story shows one: its glyph and name, its address, then what is said of it. */
export const ServiceCard = ({ mount, status = false, selected, onSelect, testId, children }: ServiceCardProps) => (
  <div
    className={`flex flex-col gap-1 rounded-md border bg-card-surface p-2 text-start ${
      selected ? 'border-accent-bg' : 'border-separator'
    } ${onSelect ? 'cursor-pointer hover:bg-hover-surface' : ''}`}
    role={onSelect ? 'button' : undefined}
    tabIndex={onSelect ? 0 : undefined}
    aria-pressed={onSelect ? !!selected : undefined}
    data-testid={testId}
    data-mount={mount.name}
    data-service={mount.name}
    onClick={onSelect}
    onKeyDown={(event) => {
      if (onSelect && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        onSelect();
      }
    }}
  >
    <div className='flex items-center gap-2'>
      <Icon.Icon icon={mount.icon} hue={SYSTEM_HUES[mount.name]} />
      <span className='grow truncate text-sm font-medium'>{mount.label}</span>
      {status && <StatusTag status={Gateway.status(mount)} />}
    </div>
    <div className='truncate text-xs text-fg-subtle'>{mount.source}</div>
    {children}
  </div>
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

export const groupName = (id: string): string => findGroup(id)?.name ?? id;

export const resourceName = (id: string): string => findResource(id)?.name ?? id;

/** How a grant is held, in words; there are groups and delegation, and nothing else. */
const describeHeld = (held: Held): string => {
  switch (held.kind) {
    case 'direct':
      return 'Directly';
    case 'group':
      return `Through group ${held.path.map(groupName).join(', in group ')}`;
    case 'delegation':
      return `Lent by ${findActor(held.by)?.name ?? held.by}${held.through ? `, out of group ${groupName(held.through)}` : ''}`;
  }
};

const describeScope = (model: AccessModel, scope: Scope): string => {
  switch (scope.kind) {
    case 'resource':
      return `Everything in ${resourceName(scope.resource)}`;
    case 'type':
      return `${shortName(scope.typename)} objects in ${resourceName(scope.resource)}`;
    case 'facet':
      return `The ${shortName(scope.facet)} facet in ${resourceName(scope.resource)}`;
    case 'object':
      return `${scope.facet ? `The ${shortName(scope.facet)} facet of ` : ''}${nameOf(model, scope.object)}`;
  }
};

/** A scope in as few words as tell it from the others of an actor. */
const scopeLabel = (model: AccessModel, scope: Scope): string => {
  switch (scope.kind) {
    case 'resource':
      return resourceName(scope.resource);
    case 'type':
      return shortName(scope.typename);
    case 'facet':
      return shortName(scope.facet);
    case 'object':
      return `${scope.facet ? `${shortName(scope.facet)} of ` : ''}${nameOf(model, scope.object)}`;
  }
};

/** The one glyph that stands for a permission, whatever it covers. */
const PERMISSION_ICON = 'ph--key--regular';

type GrantCardProps = { model: AccessModel; holding: Holding };

/** All there is to say of one grant: its commands, what they are on, how it is held and until when. */
export const GrantCard = ({ model, holding: { grant, scope, definitions, held } }: GrantCardProps) => {
  const system = findResource(scope.resource)?.system;
  const facts: [string, ReactNode][] = [
    [
      'Allows',
      definitions.map(({ command }) => (
        <div key={command} className='font-mono'>
          {command}
        </div>
      )),
    ],
    ['Held', describeHeld(held)],
    ...(grant.expiresAt !== undefined
      ? [['Until', new Date(grant.expiresAt).toISOString().slice(0, 10)] satisfies [string, ReactNode]]
      : []),
  ];
  return (
    <Card.Root border={false} data-testid='company.access.grant'>
      <Card.Header>
        <Card.Title lines={2} classNames='grow text-sm'>
          {describeScope(model, scope)}
        </Card.Title>
        {system && system !== 'graph' && <ServiceTag name={system} />}
      </Card.Header>
      <Card.Body>
        <dl className='grid grid-cols-[3rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-xs'>
          {facts.map(([name, value]) => (
            <Fragment key={name}>
              <dt className='text-fg-subtle'>{name}</dt>
              <dd className='break-words'>{value}</dd>
            </Fragment>
          ))}
        </dl>
      </Card.Body>
    </Card.Root>
  );
};

/** What a grant lets its holder do, in a word; one of service calls alone gives no data. */
const verbOf = ({ definitions }: Holding): 'read' | 'write' | 'call' =>
  !definitions.every(isReadPermission) ? 'write' : definitions.some(isDataPermission) ? 'read' : 'call';

export type GrantPillProps = GrantCardProps & { onGoto: (goto: Goto) => void };

/** One grant as a pill, whose card opens on hover or focus and which leads to what it covers. */
export const GrantPill = ({ model, holding, onGoto }: GrantPillProps) => {
  const { scope, held } = holding;
  const verb = verbOf(holding);
  const goto = gotoOf(scope);
  return (
    <HoverCard.Root positioning={{ placement: 'bottom-start' }}>
      <HoverCard.Trigger asChild>
        <button
          // Not disabled where it leads nowhere, since a disabled button opens no card.
          aria-disabled={!goto}
          className='flex min-w-0 max-w-full'
          data-testid='company.access.scope'
          data-scope={scope.kind}
          data-held={held.kind}
          data-verb={verb}
          onClick={() => goto && onGoto(goto)}
        >
          <Tag.Tag hue='neutral' classNames='min-w-0 max-w-full gap-1'>
            <Icon.Icon icon={PERMISSION_ICON} size='xs' classNames='shrink-0' />
            <span className='truncate'>
              {verb} · {scopeLabel(model, scope)}
            </span>
          </Tag.Tag>
        </button>
      </HoverCard.Trigger>
      <HoverCard.Content arrow={false} classNames='w-80 p-0'>
        <GrantCard model={model} holding={holding} />
      </HoverCard.Content>
    </HoverCard.Root>
  );
};

export type VerdictProps = { allowed: boolean; title?: string };

/** The answer to a check as a plain mark, so that it is not taken for a permission. */
export const Verdict = ({ allowed, title = allowed ? 'Allowed' : 'Denied' }: VerdictProps) => (
  <span className='flex shrink-0' role='img' aria-label={title} title={title}>
    <Icon.Icon
      icon={allowed ? 'ph--check--regular' : 'ph--x--regular'}
      size='xs'
      classNames={allowed ? 'text-success-text' : 'text-error-text'}
    />
  </span>
);

/** The name of a service operation, whose card says what it does and what it requires of its caller. */
export const OperationName = ({ operation }: { operation: Gateway.ServiceOperation }) => (
  <HoverCard.Root positioning={{ placement: 'bottom-start' }}>
    <HoverCard.Trigger asChild>
      <button className='flex min-w-0 items-center gap-1 text-start' data-testid='company.operation.name'>
        <Icon.Icon
          icon={operation.effect === 'write' ? 'ph--pencil-simple--regular' : 'ph--eye--regular'}
          size='xs'
          classNames='shrink-0 text-fg-subtle'
        />
        <span className='truncate font-mono'>{operation.name}</span>
      </button>
    </HoverCard.Trigger>
    <HoverCard.Content arrow={false} classNames='w-96 p-0'>
      <Card.Root border={false}>
        <Card.Header>
          <Card.Title classNames='grow font-mono text-sm'>{operation.name}</Card.Title>
          <ServiceTag name={operation.mount} />
        </Card.Header>
        <Card.Body classNames='text-xs'>
          <p>{operation.description}</p>
          {operation.requires.map(({ command }) => (
            <p key={command} className='font-mono text-fg-subtle'>
              needs {command} on .args.{operation.argument}
            </p>
          ))}
        </Card.Body>
      </Card.Root>
    </HoverCard.Content>
  </HoverCard.Root>
);
